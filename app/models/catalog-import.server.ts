import prisma from "../db.server";
import {
  asAxes,
  asMetafields,
  asRawRows,
  asRecord,
  asStringArray,
  isCategory,
  isFileType,
  isIdentifier,
  isInventoryMode,
  isMissingAction,
  isPriceEnding,
  isPriceSource,
  isSyncMode,
  type CanonicalRow,
  type FieldMap,
  type ProductDraft,
  type ProductModelDefinition,
} from "./catalog.types";
import { parseCsvCatalog } from "./csv-catalog";
import { parseEdi832 } from "./edi832";
import { parseEdi846 } from "./edi846";
import { mapRawRow, mergeFieldMap, proposeFieldMap } from "./field-map";
import { groupCatalogRows } from "./group-products";
import { parseJsonCatalog } from "./json-catalog";
import {
  computeImportDiff,
  type ExistingProductSnapshot,
  type ImportDiff,
  type SafetySettings,
} from "./import-diff";
import type { ProductModel, ShopProfile, Supplier } from "@prisma/client";
import { applyMissingFromFeed, type AdminGraphql } from "./shopify-sync.server";
import { parseXmlCatalog } from "./xml-catalog";

export const MAX_CATALOG_CHARS = 15_000_000;
export const MAX_CATALOG_ROWS = 25_000;

export async function createCatalogPreview(input: {
  shop: string;
  supplierId: string;
  fileName: string;
  text: string;
  profile: ShopProfile;
  model: ProductModel;
  source?: string;
}) {
  if (input.text.length > MAX_CATALOG_CHARS) {
    return {
      error:
        "That catalog is larger than 15 MB. Split the feed or use a scheduled URL feed that delivers smaller files.",
    };
  }
  if (!input.text.trim()) {
    return { error: "Catalog file is empty." };
  }
  const supplier = await prisma.supplier.findFirst({
    where: { id: input.supplierId, shop: input.shop },
  });
  if (!supplier) return { error: "Choose a supplier." };

  const definition = modelDefinition(input.profile, input.model);
  if (!definition) return { error: "Finish setup before importing a catalog." };

  const parsed = parseCatalog(input.text, supplier.fileType);
  if (parsed.errors.length > 0 && parsed.rows.length === 0) {
    return { error: parsed.errors[0] || "Could not read that catalog." };
  }
  if (parsed.rows.length > MAX_CATALOG_ROWS) {
    return {
      error: `That catalog has ${parsed.rows.length.toLocaleString()} rows. SupplierStack accepts up to ${MAX_CATALOG_ROWS.toLocaleString()} rows per import; split the feed to continue.`,
    };
  }

  const proposed = mergeFieldMap(
    asRecord(supplier.fieldMap),
    proposeFieldMap(parsed.sourceKeys, definition),
    parsed.sourceKeys,
  );
  const created = await prisma.catalogImport.create({
    data: {
      shop: input.shop,
      supplierId: supplier.id,
      fileName: input.fileName,
      format: parsed.format,
      source: input.source || "upload",
      status: "preview",
      rowCount: parsed.rows.length,
      sourceKeys: parsed.sourceKeys,
      proposedMap: proposed,
      previewRows: parsed.rows,
      errors: parsed.errors,
      errorCount: parsed.errors.length,
    },
  });
  return { error: null, importId: created.id };
}

export async function saveImportFieldMap(
  shop: string,
  importId: string,
  fieldMap: FieldMap,
) {
  const catalogImport = await prisma.catalogImport.findFirst({
    where: { id: importId, shop },
  });
  if (!catalogImport) return { error: "That import no longer exists." };
  const sourceKeys = asStringArray(catalogImport.sourceKeys);
  const nextMap: FieldMap = {};
  for (const key of sourceKeys) nextMap[key] = fieldMap[key] || "";
  await prisma.catalogImport.update({
    where: { id: catalogImport.id },
    data: { proposedMap: nextMap },
  });
  await prisma.supplier.update({
    where: { id: catalogImport.supplierId },
    data: { fieldMap: nextMap },
  });
  return { error: null };
}

export type MappedCatalog = {
  products: ProductDraft[];
  errors: string[];
  warnings: string[];
  rowCount: number;
};

export function mapCatalogRows(input: {
  previewRows: unknown;
  fieldMap: FieldMap;
  profile: ShopProfile;
  model: ProductModelDefinition;
  supplier?: Pick<Supplier, "markupPercent"> | null;
}): MappedCatalog {
  const { profile, model } = input;
  const priceSource = profile.priceSource;
  const inventoryMode = profile.inventoryMode;
  const identifier = profile.identifier;
  if (
    !isPriceSource(priceSource) ||
    !isInventoryMode(inventoryMode) ||
    !isIdentifier(identifier)
  ) {
    return { products: [], errors: ["Finish setup before importing a catalog."], warnings: [], rowCount: 0 };
  }
  const rawRows = asRawRows(input.previewRows);
  const markupPercent =
    input.supplier?.markupPercent != null
      ? input.supplier.markupPercent
      : profile.markupPercent;
  const priceEnding = isPriceEnding(profile.priceEnding) ? profile.priceEnding : "none";
  const inventoryBuffer =
    typeof profile.inventoryBuffer === "number" && profile.inventoryBuffer > 0
      ? profile.inventoryBuffer
      : 0;
  const mapped = rawRows.map((row) =>
    mapRawRow(
      row,
      input.fieldMap,
      { priceSource, markupPercent, priceEnding },
      inventoryMode,
      inventoryBuffer,
    ),
  );
  const grouped = groupCatalogRows(
    mapped.flatMap((result) => (result.row ? [result.row] : [])),
    identifier,
    model.axes,
  );
  return {
    products: grouped.products,
    errors: [
      ...mapped.flatMap((result) => (result.error ? [result.error] : [])),
      ...grouped.errors,
    ],
    warnings: mapped.flatMap((result) => result.warnings ?? []),
    rowCount: rawRows.length,
  };
}

export function profileSafety(profile: ShopProfile): SafetySettings {
  return {
    minRatio: profile.safetyMinRatio,
    maxChange: profile.safetyMaxChange,
    maxZeroStock: profile.safetyMaxZeroStock,
  };
}

export async function existingSnapshots(
  shop: string,
  supplierId: string,
): Promise<ExistingProductSnapshot[]> {
  const products = await prisma.supplierProduct.findMany({
    where: { shop, supplierId },
    include: { variants: true },
  });
  return products.map((product) => ({
    matchKey: product.matchKey,
    title: product.title,
    vendor: product.vendor,
    descriptionHtml: product.descriptionHtml,
    productType: product.productType,
    tags: product.tags,
    imageUrls: asStringArray(product.imageUrls),
    shopifyProductId: product.shopifyProductId,
    variants: product.variants.map((variant) => ({
      matchKey: variant.matchKey,
      sku: variant.sku,
      barcode: variant.barcode,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice,
      inventoryQuantity: variant.inventoryQuantity,
      optionValues: asRecord(variant.optionValues),
      metafields: asRecord(variant.metafields),
    })),
  }));
}

export async function previewImportDiff(input: {
  shop: string;
  supplierId: string;
  previewRows: unknown;
  fieldMap: FieldMap;
  profile: ShopProfile;
  model: ProductModelDefinition;
  supplier?: Pick<Supplier, "markupPercent" | "syncMode"> | null;
}): Promise<{ mapped: MappedCatalog; diff: ImportDiff }> {
  const mapped = mapCatalogRows(input);
  const existing = await existingSnapshots(input.shop, input.supplierId);
  const syncMode =
    input.supplier && isSyncMode(input.supplier.syncMode) ? input.supplier.syncMode : "full";
  const diff = computeImportDiff(mapped.products, existing, {
    syncMode,
    safety: profileSafety(input.profile),
  });
  return { mapped, diff };
}

export async function commitCatalogImport(
  shop: string,
  importId: string,
  fieldMap: FieldMap,
  admin: AdminGraphql,
  options?: { overrideSafety?: boolean; saveFieldMap?: boolean },
) {
  if (options?.saveFieldMap !== false) {
    const saved = await saveImportFieldMap(shop, importId, fieldMap);
    if (saved.error) return { error: saved.error, safetyFlags: [] as string[] };
  }

  const catalogImport = await prisma.catalogImport.findFirst({
    where: { id: importId, shop },
    include: { supplier: true },
  });
  const profile = await prisma.shopProfile.findUnique({ where: { shop } });
  const model = await prisma.productModel.findUnique({ where: { shop } });
  if (!catalogImport || !profile || !model) {
    return { error: "Finish setup before importing a catalog.", safetyFlags: [] as string[] };
  }
  if (catalogImport.status !== "preview" && catalogImport.status !== "failed") {
    return { error: "This import was already processed.", safetyFlags: [] as string[] };
  }
  const definition = modelDefinition(profile, model);
  if (
    !definition ||
    !isIdentifier(profile.identifier) ||
    !isPriceSource(profile.priceSource) ||
    !isInventoryMode(profile.inventoryMode)
  ) {
    return { error: "Finish setup before importing a catalog.", safetyFlags: [] as string[] };
  }

  const effectiveMap = options?.saveFieldMap === false
    ? asRecord(catalogImport.proposedMap)
    : fieldMap;
  const mapped = mapCatalogRows({
    previewRows: catalogImport.previewRows,
    fieldMap: effectiveMap,
    profile,
    model: definition,
    supplier: catalogImport.supplier,
  });
  if (mapped.products.length === 0) {
    const message =
      mapped.errors[0] ||
      "No products could be built from this file. Check the field map and try again.";
    await prisma.catalogImport.update({
      where: { id: catalogImport.id },
      data: {
        status: "failed",
        errors: mapped.errors.slice(0, 120),
        errorCount: mapped.errors.length,
        finishedAt: new Date(),
      },
    });
    return { error: message, safetyFlags: [] as string[] };
  }

  const existing = await existingSnapshots(shop, catalogImport.supplierId);
  const syncMode = isSyncMode(catalogImport.supplier.syncMode)
    ? catalogImport.supplier.syncMode
    : "full";
  const diff = computeImportDiff(mapped.products, existing, {
    syncMode,
    safety: profileSafety(profile),
  });
  const allWarnings = [...mapped.warnings, ...diff.warnings];

  if (diff.flags.length > 0 && !options?.overrideSafety) {
    await prisma.catalogImport.update({
      where: { id: catalogImport.id },
      data: {
        safetyFlags: diff.flags,
        warnings: allWarnings.slice(0, 120),
      },
    });
    return {
      error: `Safety checks flagged ${diff.flags.length} change${diff.flags.length === 1 ? "" : "s"}. Review them and confirm to continue.`,
      safetyFlags: diff.flags,
    };
  }

  const diffByKey = new Map(diff.diffs.map((entry) => [entry.matchKey, entry]));
  await upsertDrafts({
    shop,
    supplierId: catalogImport.supplierId,
    importId: catalogImport.id,
    products: mapped.products,
    diffByKey,
    syncMode,
  });

  let missingErrors: string[] = [];
  let hiddenCount = 0;
  const missingAction = isMissingAction(catalogImport.supplier.missingAction)
    ? catalogImport.supplier.missingAction
    : "ignore";
  if (missingAction !== "ignore") {
    const missing = await applyMissingFromFeed(admin, {
      shop,
      supplierId: catalogImport.supplierId,
      importId: catalogImport.id,
      action: missingAction,
      afterRuns: catalogImport.supplier.missingAfterRuns,
      profile,
    });
    missingErrors = missing.errors;
    hiddenCount = missing.hidden;
  }

  const pending = await prisma.supplierProduct.count({
    where: { shop, supplierId: catalogImport.supplierId, syncPending: true },
  });
  const errors = [...mapped.errors, ...missingErrors];
  const warnings = [
    ...allWarnings,
    ...(hiddenCount > 0
      ? [`${hiddenCount} missing product${hiddenCount === 1 ? "" : "s"} handled with the missing-from-feed policy (${missingAction}).`]
      : []),
  ];

  await prisma.catalogImport.update({
    where: { id: catalogImport.id },
    data: {
      status: pending > 0 ? "processing" : "imported",
      productCount: mapped.products.length,
      createdCount: diff.counts.create,
      updatedCount: diff.counts.update,
      unchangedCount: diff.counts.unchanged,
      skippedCount: diff.counts.skip,
      safetyFlags: diff.flags,
      overrideSafety: Boolean(options?.overrideSafety),
      warnings: warnings.slice(0, 120),
      errors: errors.slice(0, 120),
      errorCount: errors.length,
      createdProductIds: [],
      updatedProductIds: [],
      finishedAt: pending > 0 ? null : new Date(),
    },
  });

  return {
    error: null,
    productCount: mapped.products.length,
    errorCount: errors.length,
    pending,
    status: pending > 0 ? "processing" : "imported",
    safetyFlags: diff.flags,
  };
}

export function modelDefinition(
  profile: ShopProfile,
  model: ProductModel,
): ProductModelDefinition | null {
  if (!isCategory(profile.category)) return null;
  return {
    category: profile.category,
    axes: asAxes(model.axes),
    requiredFields: asStringArray(model.fields),
    metafields: asMetafields(model.metafields),
  };
}

export function detectCatalogFormat(
  text: string,
): "edi832" | "edi846" | "csv" | "xml" | "json" {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return "csv";
  if (trimmed.startsWith("<")) return "xml";
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return "json";
  if (/^ISA./.test(trimmed) || /\bST\*8(?:32|46)/.test(trimmed) || /\bLIN\*/.test(trimmed)) {
    if (/\bST\*846\b/.test(trimmed)) return "edi846";
    if (/\bST\*832\b/.test(trimmed)) return "edi832";
    if (/\bQTY\*/.test(trimmed) && !/\bCTP\*/.test(trimmed)) return "edi846";
    return "edi832";
  }
  return "csv";
}

export function parseCatalog(text: string, fileType: string) {
  const preferred = isFileType(fileType) ? fileType : "either";
  const detected = detectCatalogFormat(text);
  const formats = ["csv", "edi832", "edi846", "xml", "json"] as const;
  const order: (typeof formats)[number][] =
    preferred === "either"
      ? [detected, ...formats.filter((format) => format !== detected)]
      : [preferred, ...formats.filter((format) => format !== preferred)];

  const tried: string[] = [];
  for (const format of order) {
    const result =
      format === "xml"
        ? parseXmlCatalog(text)
        : format === "json"
          ? parseJsonCatalog(text)
          : format === "edi846"
            ? parseEdi846(text)
            : format === "edi832"
              ? parseEdi832(text)
              : parseCsvCatalog(text);
    if (result.rows.length > 0) {
      return { ...result, errors: [], format };
    }
    tried.push(result.errors[0] || `Could not read the file as ${format.toUpperCase()}.`);
    // Only fall back to other formats when the supplier is set to auto-detect.
    if (preferred !== "either") break;
  }
  return {
    rows: [] as { values: Record<string, string> }[],
    errors: [tried[0] || "Could not read that catalog."],
    sourceKeys: [] as string[],
    format: order[0] ?? detected,
  };
}

async function upsertDrafts(input: {
  shop: string;
  supplierId: string;
  importId: string;
  products: ProductDraft[];
  diffByKey: Map<string, ImportDiff["diffs"][number]>;
  syncMode: string;
}) {
  const { shop, supplierId, importId, products, diffByKey, syncMode } = input;
  await prisma.$transaction(
    async (tx) => {
      for (const draft of products) {
        const existing = await tx.supplierProduct.findUnique({
          where: {
            shop_supplierId_matchKey: { shop, supplierId, matchKey: draft.matchKey },
          },
        });
        const diff = diffByKey.get(draft.matchKey);
        const action = diff?.action ?? "update";
        const shouldSync =
          action === "create" ||
          action === "update" ||
          Boolean(existing?.syncError) ||
          Boolean(existing?.autoHidden) ||
          (Boolean(existing) && !existing?.shopifyProductId);
        const productData = {
          title: draft.title,
          vendor: draft.vendor,
          descriptionHtml: draft.descriptionHtml ?? "",
          productType: draft.productType ?? "",
          tags: draft.tags ?? "",
          imageUrls: draft.imageUrls ?? [],
          feedStatus: "active",
          missingRuns: 0,
          lastSeenImportId: importId,
          syncPending: shouldSync,
          syncError: shouldSync ? null : existing?.syncError ?? null,
        };
        const product = existing
          ? await tx.supplierProduct.update({
              where: { id: existing.id },
              data: productData,
            })
          : await tx.supplierProduct.create({
              data: {
                shop,
                supplierId,
                matchKey: draft.matchKey,
                createdByImportId: importId,
                ...productData,
              },
            });

        // "Prices & stock only" keeps store variants untouched; feed variants
        // still mirror locally. Create-only products are locked after linking.
        const incomingKeys = draft.variants.map((variant) => variant.matchKey);
        if (syncMode !== "price_inventory") {
          await tx.supplierVariant.deleteMany({
            where: { productId: product.id, matchKey: { notIn: incomingKeys } },
          });
        }

        for (const variant of draft.variants) {
          const existingVariant = await tx.supplierVariant.findUnique({
            where: {
              productId_matchKey: { productId: product.id, matchKey: variant.matchKey },
            },
          });
          if (existingVariant) {
            await tx.supplierVariant.update({
              where: { id: existingVariant.id },
              data: {
                sku: variant.sku,
                barcode: variant.barcode,
                price: variant.price,
                compareAtPrice: variant.compareAtPrice,
                inventoryQuantity: variant.inventoryQuantity,
                optionValues: variant.optionValues,
                metafields: variant.metafields,
              },
            });
          } else {
            await tx.supplierVariant.create({
              data: {
                productId: product.id,
                matchKey: variant.matchKey,
                sku: variant.sku,
                barcode: variant.barcode,
                price: variant.price,
                compareAtPrice: variant.compareAtPrice,
                inventoryQuantity: variant.inventoryQuantity,
                optionValues: variant.optionValues,
                metafields: variant.metafields,
              },
            });
          }
        }
      }
    },
    { timeout: 60_000 },
  );
}

export async function queueRetryFailed(shop: string, importId: string) {
  const catalogImport = await prisma.catalogImport.findFirst({
    where: { id: importId, shop },
  });
  if (!catalogImport) return { error: "That import no longer exists." };
  const failed = await prisma.supplierProduct.findMany({
    where: {
      shop,
      supplierId: catalogImport.supplierId,
      lastSeenImportId: importId,
      syncError: { not: null },
    },
    select: { id: true },
  });
  if (failed.length === 0) return { error: null, queued: 0 };
  await prisma.supplierProduct.updateMany({
    where: { id: { in: failed.map((product) => product.id) } },
    data: { syncPending: true, syncError: null },
  });
  await prisma.catalogImport.update({
    where: { id: importId },
    data: { status: "processing", finishedAt: null },
  });
  return { error: null, queued: failed.length };
}

export function formatLabel(format: string) {
  if (format === "edi832") return "X12 832";
  if (format === "edi846") return "X12 846";
  if (format === "xml") return "XML";
  if (format === "json") return "JSON";
  if (format === "csv") return "CSV";
  return format.toUpperCase();
}

export function supplierFileTypeLabel(supplier: Pick<Supplier, "fileType">) {
  if (supplier.fileType === "edi832") return "X12 832";
  if (supplier.fileType === "edi846") return "X12 846";
  if (supplier.fileType === "csv") return "CSV";
  if (supplier.fileType === "xml") return "XML";
  if (supplier.fileType === "json") return "JSON";
  return "Auto (CSV, XML, JSON, 832, 846)";
}

export type MappedRow = CanonicalRow;
