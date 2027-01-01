import { randomUUID } from "node:crypto";
import type {
  ShopProfile,
  Supplier,
  SupplierProduct,
  SupplierVariant,
} from "@prisma/client";
import prisma from "../db.server";
import {
  asRecord,
  isInventoryMode,
  isShopifyStatus,
  isSyncMode,
  type MissingAction,
  type ProductModelDefinition,
  type SyncMode,
} from "./catalog.types";
import { buildProductSetInput, type FileSetInput, type ProductSetInput, type ShopifySyncDraft } from "./product-set";

export type AdminGraphql = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};

type ProductWithVariants = SupplierProduct & { variants: SupplierVariant[] };

const BATCH_SIZE = 8;
const MAX_ATTEMPTS = 4;
const BASE_DELAY_MS = 600;

export type SyncBatchResult = {
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  remaining: number;
  createdProductIds: string[];
  updatedProductIds: string[];
  errors: string[];
  warnings: string[];
};

export async function syncPendingProducts(
  admin: AdminGraphql,
  input: {
    shop: string;
    supplierId: string;
    profile: ShopProfile;
    model: ProductModelDefinition;
    syncMode: SyncMode;
    limit?: number;
  },
): Promise<SyncBatchResult> {
  const products = await prisma.supplierProduct.findMany({
    where: {
      shop: input.shop,
      supplierId: input.supplierId,
      syncPending: true,
    },
    include: { variants: true },
    orderBy: [{ updatedAt: "asc" }, { title: "asc" }],
    take: input.limit ?? BATCH_SIZE,
  });
  const remainingAfterBatch = await prisma.supplierProduct.count({
    where: {
      shop: input.shop,
      supplierId: input.supplierId,
      syncPending: true,
      id: { notIn: products.map((product) => product.id) },
    },
  });

  const result: SyncBatchResult = {
    processed: 0,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    remaining: remainingAfterBatch,
    createdProductIds: [],
    updatedProductIds: [],
    errors: [],
    warnings: [],
  };

  const trackInventory = isInventoryMode(input.profile.inventoryMode)
    ? input.profile.inventoryMode === "import"
    : false;
  const configuredStatus: "DRAFT" | "ACTIVE" = isShopifyStatus(input.profile.shopifyStatus)
    ? input.profile.shopifyStatus === "active"
      ? "ACTIVE"
      : "DRAFT"
    : "DRAFT";
  const locationId = trackInventory ? await primaryLocationId(admin) : null;
  if (trackInventory && !locationId) {
    result.warnings.push("No Shopify location was found, so inventory quantities were skipped.");
  }

  for (const product of products) {
    result.processed += 1;
    if (input.syncMode === "create_only" && product.shopifyProductId) {
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: { syncPending: false, syncError: null },
      });
      result.skipped += 1;
      continue;
    }

    const outcome = await syncOneProduct(admin, product, {
      syncMode: input.syncMode,
      profile: input.profile,
      model: input.model,
      trackInventory,
      locationId,
      configuredStatus,
    });
    result.warnings.push(...outcome.warnings);

    if (outcome.action === "skipped") {
      result.skipped += 1;
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: { syncPending: false, syncError: null },
      });
      continue;
    }

    if (outcome.action === "failed") {
      result.failed += 1;
      result.errors.push(outcome.error || `Shopify did not save ${product.title}.`);
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: {
          syncPending: false,
          syncError: (outcome.error || "Shopify rejected the product.").slice(0, 900),
        },
      });
      continue;
    }

    result.succeeded += 1;
    if (outcome.shopifyProductId) {
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: {
          shopifyProductId: outcome.shopifyProductId,
          syncPending: false,
          syncError: null,
          lastSyncedAt: new Date(),
          autoHidden: outcome.wasAutoHidden ? false : product.autoHidden,
          feedStatus: "active",
          missingRuns: 0,
        },
      });
      for (const variant of product.variants) {
        const shopifyVariantId = outcome.variantIds?.get(variant.matchKey);
        if (!shopifyVariantId || shopifyVariantId === variant.shopifyVariantId) continue;
        await prisma.supplierVariant.update({
          where: { id: variant.id },
          data: { shopifyVariantId },
        });
      }
      if (outcome.action === "created") {
        result.createdProductIds.push(outcome.shopifyProductId);
      } else {
        result.updatedProductIds.push(outcome.shopifyProductId);
      }
    }
  }

  return result;
}

async function syncOneProduct(
  admin: AdminGraphql,
  product: ProductWithVariants,
  context: {
    syncMode: SyncMode;
    profile: ShopProfile;
    model: ProductModelDefinition;
    trackInventory: boolean;
    locationId: string | null;
    configuredStatus: "DRAFT" | "ACTIVE";
  },
): Promise<{
  action: "created" | "updated" | "skipped" | "failed";
  shopifyProductId?: string;
  variantIds?: Map<string, string>;
  error?: string;
  warnings: string[];
  wasAutoHidden?: boolean;
}> {
  const warnings: string[] = [];
  const wasAutoHidden = product.autoHidden;
  let shopifyProductId = product.shopifyProductId;
  const variantIds = new Map<string, string>();
  for (const variant of product.variants) {
    if (variant.shopifyVariantId) variantIds.set(variant.matchKey, variant.shopifyVariantId);
  }

  if (context.syncMode === "price_inventory" && shopifyProductId) {
    let details = await fetchProductDetails(admin, shopifyProductId);
    if (details === null) {
      return {
        action: "failed",
        error: `Could not read ${product.title} from Shopify, so prices and stock were not updated.`,
        warnings,
      };
    }
    if (!details.found) {
      // The product disappeared in Shopify; forget the link and recreate it.
      shopifyProductId = null;
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: { shopifyProductId: null },
      });
    } else {
      mergeVariantIds(variantIds, product.variants, details.variants);
      if (wasAutoHidden) {
        const statusResult = await updateProductStatus(
          admin,
          shopifyProductId,
          context.configuredStatus,
        );
        if (statusResult.error) {
          return { action: "failed", error: statusResult.error, warnings };
        }
      }
      const update = await updateVariantPricesAndStock(admin, shopifyProductId, product, {
        variantIds,
        trackInventory: context.trackInventory,
        locationId: context.locationId,
      });
      warnings.push(...update.warnings);
      if (update.error) {
        return { action: "failed", error: update.error, warnings };
      }
      return {
        action: "updated",
        shopifyProductId,
        variantIds,
        warnings,
        wasAutoHidden,
      };
    }
  }

  let existingDetails: ProductDetails | null = null;
  if (shopifyProductId) {
    existingDetails = await fetchProductDetails(admin, shopifyProductId);
    if (existingDetails === null) {
      return {
        action: "failed",
        error: `Could not read ${product.title} from Shopify. Try again later.`,
        warnings,
      };
    }
    if (!existingDetails.found) {
      shopifyProductId = null;
      existingDetails = null;
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: { shopifyProductId: null },
      });
    } else if (existingDetails) {
      mergeVariantIds(variantIds, product.variants, existingDetails.variants);
    }
  }

  if (!shopifyProductId && context.profile.adoptExisting) {
    // Never adopt a Shopify product that is already linked to another tracked
    // supplier product: duplicate SKUs across feed products must stay separate.
    const alreadyLinked = await prisma.supplierProduct.findMany({
      where: {
        shop: product.shop,
        shopifyProductId: { not: null },
        id: { not: product.id },
      },
      select: { shopifyProductId: true },
    });
    const excludeProductIds = new Set(
      alreadyLinked
        .map((entry) => entry.shopifyProductId)
        .filter((id): id is string => Boolean(id)),
    );
    const adopted = await findExistingProduct(admin, product, excludeProductIds);
    if (adopted) {
      shopifyProductId = adopted.productId;
      for (const [matchKey, id] of adopted.variantIds) variantIds.set(matchKey, id);
      existingDetails = await fetchProductDetails(admin, shopifyProductId);
      if (existingDetails?.found) mergeVariantIds(variantIds, product.variants, existingDetails.variants);
      warnings.push(`${product.title}: matched an existing Shopify product instead of creating a duplicate.`);
    }
  }

  const isNewInShopify = !shopifyProductId;
  const existingMediaIds = existingDetails?.found ? existingDetails.mediaIds : [];
  const hasExistingMedia = existingMediaIds.length > 0;
  const imageUrls = productImageUrls(product);

  const draft: ShopifySyncDraft = {
    shopifyProductId,
    title: product.title,
    vendor: product.vendor,
    descriptionHtml: product.descriptionHtml,
    productType: product.productType,
    tags: product.tags,
    // Preserve existing merchant media. Supplier images attach when creating
    // or when a linked product still has no media.
    imageUrls: isNewInShopify || !hasExistingMedia ? imageUrls : [],
    status: isNewInShopify || wasAutoHidden ? context.configuredStatus : undefined,
    axes: context.model.axes,
    trackInventory: context.trackInventory,
    locationId: context.locationId,
    variants: product.variants.map((variant) => ({
      shopifyVariantId: variantIds.get(variant.matchKey) ?? null,
      sku: variant.sku,
      barcode: variant.barcode,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice,
      inventoryQuantity: variant.inventoryQuantity,
      optionValues: asRecord(variant.optionValues),
      metafields: asRecord(variant.metafields),
    })),
  };

  const input = buildProductSetInput(draft);
  if (!isNewInShopify && hasExistingMedia) {
    input.files = existingMediaIds.map((id) => ({ id }));
  }

  const result = await writeProductSet(admin, input);
  warnings.push(...result.warnings);
  if (result.error || !result.productId) {
    return {
      action: "failed",
      error: result.error || `Shopify did not save ${product.title}.`,
      warnings,
    };
  }

  for (const variant of product.variants) {
    const returned = result.variants.find(
      (candidate) =>
        (variant.sku && candidate.sku === variant.sku) ||
        (variant.barcode && candidate.barcode === variant.barcode),
    );
    if (returned) variantIds.set(variant.matchKey, returned.id);
  }

  return {
    action: isNewInShopify ? "created" : "updated",
    shopifyProductId: result.productId,
    variantIds,
    warnings,
    wasAutoHidden,
  };
}

async function updateVariantPricesAndStock(
  admin: AdminGraphql,
  productId: string,
  product: ProductWithVariants,
  context: {
    variantIds: Map<string, string>;
    trackInventory: boolean;
    locationId: string | null;
    inventoryOverride?: number | null;
  },
): Promise<{ error?: string; warnings: string[] }> {
  const warnings: string[] = [];
  const variants: Record<string, unknown>[] = [];
  const quantityByVariantId = new Map<string, number>();
  for (const variant of product.variants) {
    const id = context.variantIds.get(variant.matchKey);
    if (!id) {
      warnings.push(
        `${product.title}: variant ${variant.sku || variant.barcode || variant.matchKey} is not in Shopify yet and was skipped under "Prices & stock only".`,
      );
      continue;
    }
    const input: Record<string, unknown> = {
      id,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice ?? null,
    };
    const inventoryQuantity =
      context.inventoryOverride != null
        ? context.inventoryOverride
        : variant.inventoryQuantity;
    if (context.trackInventory && context.locationId && inventoryQuantity != null) {
      input.inventoryItem = { tracked: true };
      quantityByVariantId.set(id, inventoryQuantity);
    }
    variants.push(input);
  }
  if (variants.length === 0) return { warnings };

  const { json, error: requestError } = await adminGraphql(
    admin,
    `#graphql
      mutation SupplierstackUpdateVariants(
        $productId: ID!
        $variants: [ProductVariantsBulkInput!]!
      ) {
        productVariantsBulkUpdate(productId: $productId, variants: $variants) {
          productVariants {
            id
            price
            compareAtPrice
            inventoryItem {
              id
            }
          }
          userErrors {
            field
            message
          }
        }
      }`,
    { productId, variants },
  );
  const messages = [
    ...(requestError ? [requestError] : []),
    ...readGraphqlErrors(json),
    ...readMutationUserErrors(json, "productVariantsBulkUpdate"),
  ];
  if (messages.length > 0) {
    return { error: messages[0], warnings };
  }

  if (context.trackInventory && context.locationId && quantityByVariantId.size > 0) {
    const updatedVariants = readNested(json, ["data", "productVariantsBulkUpdate", "productVariants"]);
    const quantities: Record<string, unknown>[] = [];
    if (Array.isArray(updatedVariants)) {
      for (const updated of updatedVariants) {
        if (!updated || typeof updated !== "object") continue;
        const variantId = (updated as { id?: unknown }).id;
        if (typeof variantId !== "string" || !quantityByVariantId.has(variantId)) continue;
        const inventoryItemId = readNested(updated, ["inventoryItem", "id"]);
        if (typeof inventoryItemId !== "string") continue;
        quantities.push({
          inventoryItemId,
          locationId: context.locationId,
          quantity: quantityByVariantId.get(variantId),
          changeFromQuantity: null,
        });
      }
    }
    if (quantities.length > 0) {
      const stock = await adminGraphql(
        admin,
        `#graphql
          mutation SupplierstackSetQuantities(
            $input: InventorySetQuantitiesInput!
            $idempotencyKey: String!
          ) {
            inventorySetQuantities(input: $input) @idempotent(key: $idempotencyKey) {
              userErrors {
                field
                message
              }
            }
          }`,
        {
          input: {
            name: "available",
            reason: "correction",
            quantities,
          },
          idempotencyKey: randomUUID(),
        },
      );
      const stockMessages = [
        ...(stock.error ? [stock.error] : []),
        ...readGraphqlErrors(stock.json),
        ...readMutationUserErrors(stock.json, "inventorySetQuantities"),
      ];
      if (stockMessages.length > 0) {
        return { error: stockMessages[0], warnings };
      }
    }
  }
  return { warnings };
}

async function writeProductSet(
  admin: AdminGraphql,
  input: ProductSetInput,
): Promise<{
  error: string | null;
  productId: string | null;
  variants: { id: string; sku: string | null; barcode: string | null }[];
  warnings: string[];
}> {
  const attempt = async (payload: ProductSetInput) =>
    adminGraphql(
      admin,
      `#graphql
        mutation SupplierstackProductSet($input: ProductSetInput!, $synchronous: Boolean!) {
          productSet(input: $input, synchronous: $synchronous) {
            product {
              id
              variants(first: 250) {
                nodes {
                  id
                  sku
                  barcode
                }
              }
            }
            userErrors {
              field
              message
            }
          }
        }`,
      { input: payload, synchronous: true },
    );

  let { json, error: requestError } = await attempt(input);
  let productSet = readProductSet(json);
  let messages = [
    ...(requestError ? [requestError] : []),
    ...readGraphqlErrors(json),
    ...(productSet?.userErrors.map((error) => error.message) ?? []),
  ];

  const warnings: string[] = [];
  const hasNewFiles = Boolean(input.files?.some((file) => file.originalSource));
  if (messages.length > 0 && hasNewFiles) {
    // A bad image URL shouldn't block the whole catalog sync.
    const withoutFiles: ProductSetInput = { ...input };
    delete withoutFiles.files;
    const retry = await attempt(withoutFiles);
    const retryProductSet = readProductSet(retry.json);
    const retryMessages = [
      ...(retry.error ? [retry.error] : []),
      ...readGraphqlErrors(retry.json),
      ...(retryProductSet?.userErrors.map((error) => error.message) ?? []),
    ];
    if (retryMessages.length === 0 && retryProductSet?.product?.id) {
      warnings.push(
        `Images were skipped for this product because Shopify rejected the image link(s): ${messages[0]}`,
      );
      json = retry.json;
      productSet = retryProductSet;
      messages = [];
    } else {
      messages = retryMessages.length > 0 ? retryMessages : messages;
    }
  }

  if (messages.length > 0 || !productSet?.product?.id) {
    return {
      error: messages[0] || "Shopify rejected the product.",
      productId: productSet?.product?.id ?? null,
      variants: productSet?.product?.variants ?? [],
      warnings,
    };
  }
  return {
    error: null,
    productId: productSet.product.id,
    variants: productSet.product.variants,
    warnings,
  };
}

async function findExistingProduct(
  admin: AdminGraphql,
  product: ProductWithVariants,
  excludeProductIds: Set<string> = new Set(),
): Promise<{ productId: string; variantIds: Map<string, string> } | null> {
  const terms: string[] = [];
  for (const variant of product.variants) {
    if (variant.sku) terms.push(`sku:${escapeSearchValue(variant.sku)}`);
    if (variant.barcode) terms.push(`barcode:${escapeSearchValue(variant.barcode)}`);
    if (terms.length >= 10) break;
  }
  if (terms.length === 0) return null;

  const lookup = async (query: string) =>
    adminGraphql(
      admin,
      `#graphql
        query SupplierstackFindVariants($query: String!) {
          productVariants(first: 50, query: $query) {
            nodes {
              id
              sku
              barcode
              product {
                id
              }
            }
          }
        }`,
      { query },
    );

  let found = await lookup(terms.join(" OR "));
  if (readGraphqlErrors(found.json).length > 0) {
    const skuTerms = terms.filter((term) => term.startsWith("sku:"));
    if (skuTerms.length === 0 || skuTerms.length === terms.length) return null;
    found = await lookup(skuTerms.join(" OR "));
  }
  if (readGraphqlErrors(found.json).length > 0) return null;

  const nodes = readVariantSearchNodes(found.json);
  if (nodes.length === 0) return null;

  const byProduct = new Map<string, { count: number; variantIds: Map<string, string> }>();
  for (const node of nodes) {
    if (excludeProductIds.has(node.productId)) continue;
    const matched = product.variants.find(
      (variant) =>
        (variant.sku && normalizeIdentifier(variant.sku) === normalizeIdentifier(node.sku ?? "")) ||
        (variant.barcode &&
          normalizeIdentifier(variant.barcode) === normalizeIdentifier(node.barcode ?? "")),
    );
    if (!matched) continue;
    const entry = byProduct.get(node.productId) ?? {
      count: 0,
      variantIds: new Map<string, string>(),
    };
    if (!entry.variantIds.has(matched.matchKey)) entry.count += 1;
    entry.variantIds.set(matched.matchKey, node.variantId);
    byProduct.set(node.productId, entry);
  }

  let best: { productId: string; count: number; variantIds: Map<string, string> } | null = null;
  for (const [productId, entry] of byProduct) {
    if (!best || entry.count > best.count) {
      best = { productId, ...entry };
    }
  }
  if (!best) return null;
  return { productId: best.productId, variantIds: best.variantIds };
}

async function fetchProductDetails(
  admin: AdminGraphql,
  productId: string,
): Promise<ProductDetails | null> {
  const { json, error } = await adminGraphql(
    admin,
    `#graphql
      query SupplierstackProductDetails($id: ID!) {
        product(id: $id) {
          id
          variants(first: 250) {
            nodes {
              id
              sku
              barcode
            }
          }
          media(first: 50) {
            nodes {
              id
            }
          }
        }
      }`,
    { id: productId },
  );
  if (error || readGraphqlErrors(json).length > 0) return null;
  const product = readProductNode(json);
  if (!product) return { found: false, variants: [], mediaIds: [] };
  return {
    found: true,
    variants: product.variants,
    mediaIds: product.mediaIds,
  };
}

async function primaryLocationId(admin: AdminGraphql) {
  const { json } = await adminGraphql(
    admin,
    `#graphql
      query SupplierstackPrimaryLocation {
        locations(first: 10) {
          nodes {
            id
            isPrimary
            isActive
          }
        }
      }`,
  );
  const nodes = readNested(json, ["data", "locations", "nodes"]);
  if (!Array.isArray(nodes)) return null;
  const locations = nodes.filter(
    (node): node is { id: string; isPrimary?: boolean; isActive?: boolean } =>
      Boolean(node) &&
      typeof node === "object" &&
      typeof (node as { id?: unknown }).id === "string",
  );
  const primary = locations.find((node) => node.isPrimary && node.isActive !== false);
  const active = locations.find((node) => node.isActive !== false);
  return (primary ?? active)?.id ?? null;
}

export async function updateProductStatus(
  admin: AdminGraphql,
  productId: string,
  status: "DRAFT" | "ACTIVE" | "ARCHIVED",
): Promise<{ error?: string }> {
  const { json, error } = await adminGraphql(
    admin,
    `#graphql
      mutation SupplierstackProductStatus($product: ProductUpdateInput!) {
        productUpdate(product: $product) {
          product {
            id
            status
          }
          userErrors {
            field
            message
          }
        }
      }`,
    { product: { id: productId, status } },
  );
  const messages = [
    ...(error ? [error] : []),
    ...readGraphqlErrors(json),
    ...readMutationUserErrors(json, "productUpdate"),
  ];
  return messages.length > 0 ? { error: messages[0] } : {};
}

export async function deleteShopifyProduct(
  admin: AdminGraphql,
  productId: string,
): Promise<{ error?: string }> {
  const { json, error } = await adminGraphql(
    admin,
    `#graphql
      mutation SupplierstackProductDelete($input: ProductDeleteInput!) {
        productDelete(input: $input) {
          deletedProductId
          userErrors {
            field
            message
          }
        }
      }`,
    { input: { id: productId } },
  );
  const messages = [
    ...(error ? [error] : []),
    ...readGraphqlErrors(json),
    ...readMutationUserErrors(json, "productDelete"),
  ];
  return messages.length > 0 ? { error: messages[0] } : {};
}

export async function applyMissingFromFeed(
  admin: AdminGraphql,
  input: {
    shop: string;
    supplierId: string;
    importId: string;
    action: MissingAction;
    afterRuns: number;
    profile: ShopProfile;
  },
): Promise<{ hidden: number; errors: string[] }> {
  if (input.action === "ignore") return { hidden: 0, errors: [] };
  const threshold = Math.max(1, input.afterRuns);
  const candidates = await prisma.supplierProduct.findMany({
    where: {
      shop: input.shop,
      supplierId: input.supplierId,
      feedStatus: "active",
      OR: [
        { lastSeenImportId: { not: input.importId } },
        { lastSeenImportId: null },
      ],
    },
    include: { variants: true },
  });

  const errors: string[] = [];
  let hidden = 0;
  let locationId: string | null | undefined;
  for (const product of candidates) {
    const missingRuns = product.missingRuns + 1;
    if (missingRuns < threshold) {
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: { missingRuns },
      });
      continue;
    }

    if (product.shopifyProductId) {
      if (input.action === "draft" || input.action === "archive") {
        const status = input.action === "archive" ? "ARCHIVED" : "DRAFT";
        const result = await updateProductStatus(admin, product.shopifyProductId, status);
        if (result.error) {
          errors.push(`${product.title}: ${result.error}`);
          continue;
        }
      } else if (input.action === "zero") {
        if (locationId === undefined) locationId = await primaryLocationId(admin);
        if (!locationId) {
          errors.push("No Shopify location was found, so missing products could not be zeroed out.");
          break;
        }
        const variantIds = new Map<string, string>();
        for (const variant of product.variants) {
          if (variant.shopifyVariantId) variantIds.set(variant.matchKey, variant.shopifyVariantId);
        }
        const details = await fetchProductDetails(admin, product.shopifyProductId);
        if (details?.found) {
          mergeVariantIds(variantIds, product.variants, details.variants);
        }
        const result = await updateVariantPricesAndStock(
          admin,
          product.shopifyProductId,
          product,
          { variantIds, trackInventory: true, locationId, inventoryOverride: 0 },
        );
        if (result.error) {
          errors.push(`${product.title}: ${result.error}`);
          continue;
        }
      }
    }

    await prisma.supplierProduct.update({
      where: { id: product.id },
      data: {
        autoHidden: true,
        feedStatus: "missing",
        missingRuns,
        syncPending: false,
      },
    });
    hidden += 1;
  }
  return { hidden, errors };
}

export async function undoImport(
  admin: AdminGraphql,
  input: { shop: string; importId: string },
): Promise<{ deleted: number; errors: string[] }> {
  const catalogImport = await prisma.catalogImport.findFirst({
    where: { id: input.importId, shop: input.shop },
  });
  if (!catalogImport) return { deleted: 0, errors: ["That import no longer exists."] };
  const created = await prisma.supplierProduct.findMany({
    where: { shop: input.shop, supplierId: catalogImport.supplierId, createdByImportId: catalogImport.id },
  });
  const createdInShopify = new Set(readJsonStrings(catalogImport.createdProductIds));
  const errors: string[] = [];
  let deleted = 0;
  for (const product of created) {
    const isNewInShopify = Boolean(
      product.shopifyProductId && createdInShopify.has(product.shopifyProductId),
    );
    if (product.shopifyProductId && !isNewInShopify) {
      // This record matched an existing Shopify product (adopted). Never delete
      // a merchant-owned product or lose its feed tracking on undo.
      await prisma.supplierProduct.update({
        where: { id: product.id },
        data: { createdByImportId: null },
      });
      continue;
    }
    if (product.shopifyProductId) {
      const result = await deleteShopifyProduct(admin, product.shopifyProductId);
      if (result.error) {
        errors.push(`${product.title}: ${result.error}`);
        continue;
      }
    }
    await prisma.supplierProduct.delete({ where: { id: product.id } });
    deleted += 1;
  }
  await prisma.catalogImport.update({
    where: { id: catalogImport.id },
    data: {
      undoneAt: new Date(),
      errors: [...readJsonStrings(catalogImport.errors), ...errors].slice(0, 120),
    },
  });
  return { deleted, errors };
}

export type ProductDetails = {
  found: boolean;
  variants: { id: string; sku: string | null; barcode: string | null }[];
  mediaIds: string[];
};

function mergeVariantIds(
  target: Map<string, string>,
  variants: SupplierVariant[],
  shopifyVariants: { id: string; sku: string | null; barcode: string | null }[],
) {
  for (const variant of variants) {
    if (target.has(variant.matchKey)) continue;
    const match = shopifyVariants.find(
      (candidate) =>
        (variant.sku && normalizeIdentifier(candidate.sku ?? "") === normalizeIdentifier(variant.sku)) ||
        (variant.barcode &&
          normalizeIdentifier(candidate.barcode ?? "") === normalizeIdentifier(variant.barcode)),
    );
    if (match) target.set(variant.matchKey, match.id);
  }
}

function productImageUrls(product: SupplierProduct) {
  const value = product.imageUrls;
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

function readJsonStrings(value: unknown) {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function normalizeIdentifier(value: string) {
  return value.trim().toLowerCase();
}

function escapeSearchValue(value: string) {
  const cleaned = value.trim().replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  if (/^[A-Za-z0-9._:-]+$/.test(cleaned)) return cleaned;
  return `"${cleaned}"`;
}

async function adminGraphql(
  admin: AdminGraphql,
  query: string,
  variables?: Record<string, unknown>,
  options?: { maxAttempts?: number; baseDelayMs?: number },
): Promise<{ json: unknown; error: string | null }> {
  const maxAttempts = options?.maxAttempts ?? MAX_ATTEMPTS;
  const baseDelayMs = options?.baseDelayMs ?? BASE_DELAY_MS;
  let lastJson: unknown = null;
  let lastError: string | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let response: Response;
    try {
      response = await admin.graphql(query, variables ? { variables } : undefined);
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Shopify request failed.";
      if (attempt < maxAttempts - 1) {
        await sleep(baseDelayMs * 2 ** attempt);
        continue;
      }
      return { json: null, error: lastError };
    }

    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    lastJson = json;

    const status = response.status;
    const retryAfter = readRetryAfter(response);
    const messages = readGraphqlErrors(json);
    const throttled =
      status === 429 ||
      status === 430 ||
      messages.some((message) => /throttl|rate limit|too many requests/i.test(message)) ||
      hasThrottledExtension(json);
    const serverError = status >= 500;

    if (status >= 200 && status < 300 && messages.length === 0) {
      return { json, error: null };
    }

    lastError =
      messages[0] ||
      (status >= 400 ? `Shopify returned HTTP ${status}.` : null) ||
      (serverError ? "Shopify is temporarily unavailable." : null);

    if ((throttled || serverError) && attempt < maxAttempts - 1) {
      const delay = retryAfter != null ? retryAfter : baseDelayMs * 2 ** attempt;
      await sleep(delay);
      continue;
    }
    return { json, error: lastError };
  }
  return { json: lastJson, error: lastError };
}

function readRetryAfter(response: Response) {
  try {
    const header = response.headers?.get?.("retry-after");
    if (!header) return null;
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 15_000);
  } catch {
    // ignore missing headers in mocks
  }
  return null;
}

function hasThrottledExtension(json: unknown) {
  if (!json || typeof json !== "object") return false;
  const errors = (json as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return false;
  return errors.some((error) => {
    if (!error || typeof error !== "object") return false;
    const extensions = (error as { extensions?: unknown }).extensions;
    if (!extensions || typeof extensions !== "object") return false;
    const code = (extensions as { code?: unknown }).code;
    return code === "THROTTLED";
  });
}

function readGraphqlErrors(json: unknown): string[] {
  if (!json || typeof json !== "object") return [];
  const errors = (json as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return [];
  return errors.flatMap((error) => {
    if (!error || typeof error !== "object") return [];
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? [message] : [];
  });
}

function readMutationUserErrors(json: unknown, field: string): string[] {
  const errors = readNested(json, ["data", field, "userErrors"]);
  if (!Array.isArray(errors)) return [];
  return errors.flatMap((error) => {
    if (!error || typeof error !== "object") return [];
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? [message] : [];
  });
}

function readProductSet(json: unknown) {
  const productSet = readNested(json, ["data", "productSet"]);
  if (!productSet || typeof productSet !== "object") return null;
  const product = (productSet as { product?: unknown }).product;
  const userErrors = (productSet as { userErrors?: unknown }).userErrors;
  const errors = Array.isArray(userErrors)
    ? userErrors.flatMap((error) => {
        if (!error || typeof error !== "object") return [];
        const message = (error as { message?: unknown }).message;
        return typeof message === "string" ? [{ message }] : [];
      })
    : [];
  if (!product || typeof product !== "object") {
    return { product: null, userErrors: errors };
  }
  const id = (product as { id?: unknown }).id;
  const variants = readVariantConnection((product as { variants?: unknown }).variants);
  return {
    product: typeof id === "string" ? { id, variants } : null,
    userErrors: errors,
  };
}

function readProductNode(json: unknown): {
  id: string;
  variants: { id: string; sku: string | null; barcode: string | null }[];
  mediaIds: string[];
} | null {
  const product = readNested(json, ["data", "product"]);
  if (!product || typeof product !== "object") return null;
  const id = (product as { id?: unknown }).id;
  if (typeof id !== "string") return null;
  const variants = readVariantConnection((product as { variants?: unknown }).variants);
  const mediaNodes = readNested(product, ["media", "nodes"]);
  const mediaIds = Array.isArray(mediaNodes)
    ? mediaNodes.flatMap((node) => {
        if (!node || typeof node !== "object") return [];
        const mediaId = (node as { id?: unknown }).id;
        return typeof mediaId === "string" ? [mediaId] : [];
      })
    : [];
  return { id, variants, mediaIds };
}

function readVariantConnection(connection: unknown) {
  const nodes = connection && typeof connection === "object"
    ? (connection as { nodes?: unknown }).nodes
    : [];
  if (!Array.isArray(nodes)) return [];
  return nodes.flatMap((node) => {
    if (!node || typeof node !== "object") return [];
    const id = (node as { id?: unknown }).id;
    if (typeof id !== "string") return [];
    const sku = (node as { sku?: unknown }).sku;
    const barcode = (node as { barcode?: unknown }).barcode;
    return [
      {
        id,
        sku: typeof sku === "string" ? sku : null,
        barcode: typeof barcode === "string" ? barcode : null,
      },
    ];
  });
}

function readVariantSearchNodes(json: unknown) {
  const nodes = readNested(json, ["data", "productVariants", "nodes"]);
  if (!Array.isArray(nodes)) return [];
  return nodes.flatMap((node) => {
    if (!node || typeof node !== "object") return [];
    const variantId = (node as { id?: unknown }).id;
    const sku = (node as { sku?: unknown }).sku;
    const barcode = (node as { barcode?: unknown }).barcode;
    const product = (node as { product?: unknown }).product;
    const productId =
      product && typeof product === "object"
        ? (product as { id?: unknown }).id
        : null;
    if (typeof variantId !== "string" || typeof productId !== "string") return [];
    return [
      {
        variantId,
        productId,
        sku: typeof sku === "string" ? sku : null,
        barcode: typeof barcode === "string" ? barcode : null,
      },
    ];
  });
}

function readNested(value: unknown, path: (string | number)[]): unknown {
  let current: unknown = value;
  for (const key of path) {
    if (current == null || typeof current !== "object") return undefined;
    if (Array.isArray(current)) {
      if (typeof key !== "number") return undefined;
      current = current[key];
    } else {
      current = (current as Record<string, unknown>)[String(key)];
    }
  }
  return current;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function processImportBatch(
  admin: AdminGraphql,
  input: {
    shop: string;
    importId: string;
    profile: ShopProfile;
    model: ProductModelDefinition;
    supplier: Supplier;
  },
): Promise<{
  done: boolean;
  error?: string;
  result?: SyncBatchResult;
}> {
  const catalogImport = await prisma.catalogImport.findFirst({
    where: { id: input.importId, shop: input.shop },
  });
  if (!catalogImport) return { done: true, error: "That import no longer exists." };
  if (catalogImport.status !== "processing") return { done: true };

  const result = await syncPendingProducts(admin, {
    shop: input.shop,
    supplierId: catalogImport.supplierId,
    profile: input.profile,
    model: input.model,
    syncMode: isSyncMode(input.supplier.syncMode) ? input.supplier.syncMode : "full",
  });

  const previousCreated = asJsonStringArray(catalogImport.createdProductIds);
  const previousUpdated = asJsonStringArray(catalogImport.updatedProductIds);
  const createdProductIds = [...new Set([...previousCreated, ...result.createdProductIds])];
  const updatedProductIds = [...new Set([...previousUpdated, ...result.updatedProductIds])];
  const errors = [...asJsonStringArray(catalogImport.errors), ...result.errors].slice(0, 120);
  const warnings = [...asJsonStringArray(catalogImport.warnings), ...result.warnings].slice(0, 120);

  const done = result.remaining === 0;
  const failedCount = await prisma.supplierProduct.count({
    where: {
      shop: input.shop,
      supplierId: catalogImport.supplierId,
      lastSeenImportId: catalogImport.id,
      syncError: { not: null },
    },
  });

  const anySucceeded = createdProductIds.length + updatedProductIds.length > 0;
  await prisma.catalogImport.update({
    where: { id: catalogImport.id },
    data: {
      status: done ? (failedCount > 0 && !anySucceeded ? "failed" : "imported") : "processing",
      createdProductIds,
      updatedProductIds,
      errors,
      warnings,
      errorCount: errors.length,
      finishedAt: done ? new Date() : null,
      updatedAt: new Date(),
    },
  });

  return { done, result };
}

function asJsonStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}