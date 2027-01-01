export const METAFIELD_NAMESPACE = "supplierstack";

export type MetafieldInput = {
  namespace: string;
  key: string;
  type: "single_line_text_field";
  value: string;
};

export type ProductSetVariantInput = {
  id?: string;
  sku?: string;
  barcode?: string;
  price: string;
  compareAtPrice?: string;
  optionValues: { optionName: string; name: string }[];
  metafields?: MetafieldInput[];
  inventoryItem?: { tracked: boolean };
  inventoryQuantities?: {
    locationId: string;
    name: "available";
    quantity: number;
  }[];
};

export type FileSetInput = {
  id?: string;
  originalSource?: string;
  contentType?: "IMAGE";
  alt?: string;
};

export type ProductSetInput = {
  id?: string;
  title: string;
  vendor?: string;
  descriptionHtml?: string;
  productType?: string;
  tags?: string[];
  status?: "DRAFT" | "ACTIVE";
  productOptions: { name: string; values: { name: string }[] }[];
  variants: ProductSetVariantInput[];
  metafields?: MetafieldInput[];
  files?: FileSetInput[];
};

export type ShopifySyncDraft = {
  shopifyProductId: string | null;
  title: string;
  vendor: string;
  descriptionHtml?: string;
  productType?: string;
  tags?: string[] | string;
  imageUrls?: string[];
  status?: "DRAFT" | "ACTIVE";
  axes: { key: string; label: string }[];
  trackInventory: boolean;
  locationId: string | null;
  variants: {
    shopifyVariantId: string | null;
    sku: string;
    barcode: string;
    price: string;
    compareAtPrice: string | null;
    inventoryQuantity: number | null;
    optionValues: Record<string, string>;
    metafields: Record<string, string>;
  }[];
};

export function buildProductSetInput(draft: ShopifySyncDraft): ProductSetInput {
  const shared = sharedMetafields(draft.variants);
  const optionDefs =
    draft.axes.length > 0 ? draft.axes : [{ key: "title", label: "Title" }];

  const variants = draft.variants.map((variant, index) => {
    const optionValues = optionDefs.map((axis) => ({
      optionName: axis.label,
      name:
        axis.key === "title"
          ? draft.variants.length === 1
            ? "Default Title"
            : variant.sku || variant.barcode || `Variant ${index + 1}`
          : variant.optionValues[axis.key] || "Default",
    }));

    const metafields = Object.entries(variant.metafields)
      .filter(([key, value]) => value && !shared[key])
      .map(([key, value]) => toMetafield(key, value));

    const input: ProductSetVariantInput = {
      optionValues,
      price: variant.price,
    };
    if (variant.shopifyVariantId) input.id = variant.shopifyVariantId;
    if (variant.sku) input.sku = variant.sku;
    if (variant.barcode) input.barcode = variant.barcode;
    if (variant.compareAtPrice) input.compareAtPrice = variant.compareAtPrice;
    if (metafields.length > 0) input.metafields = metafields;
    if (
      draft.trackInventory &&
      draft.locationId &&
      variant.inventoryQuantity != null
    ) {
      input.inventoryItem = { tracked: true };
      input.inventoryQuantities = [
        {
          locationId: draft.locationId,
          name: "available",
          quantity: variant.inventoryQuantity,
        },
      ];
    }
    return input;
  });

  const productOptions = optionDefs.map((axis) => ({
    name: axis.label,
    values: uniqueOptionValues(
      variants.flatMap((variant) =>
        variant.optionValues.filter((option) => option.optionName === axis.label),
      ),
    ),
  }));

  const metafields = Object.entries(shared).map(([key, value]) =>
    toMetafield(key, value),
  );

  const tags = normalizeTags(draft.tags);
  const files = normalizeImageFiles(draft.imageUrls);
  const description = sanitizeDescription(draft.descriptionHtml);

  return {
    ...(draft.shopifyProductId ? { id: draft.shopifyProductId } : {}),
    title: draft.title,
    ...(draft.vendor ? { vendor: draft.vendor } : {}),
    ...(description ? { descriptionHtml: description } : {}),
    ...(draft.productType?.trim() ? { productType: draft.productType.trim() } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(draft.status ? { status: draft.status } : {}),
    productOptions,
    variants,
    ...(metafields.length > 0 ? { metafields } : {}),
    ...(files.length > 0 ? { files } : {}),
  };
}

function sharedMetafields(
  variants: ShopifySyncDraft["variants"],
): Record<string, string> {
  const keys = new Set(variants.flatMap((variant) => Object.keys(variant.metafields)));
  const shared: Record<string, string> = {};
  for (const key of keys) {
    const values = new Set(variants.map((variant) => variant.metafields[key] || ""));
    const only = [...values];
    if (only.length === 1 && only[0]) shared[key] = only[0];
  }
  return shared;
}

function toMetafield(key: string, value: string): MetafieldInput {
  return {
    namespace: METAFIELD_NAMESPACE,
    key,
    type: "single_line_text_field",
    value,
  };
}

const MAX_PRODUCT_IMAGES = 20;

export function normalizeImageFiles(urls: string[] | undefined): FileSetInput[] {
  const files: FileSetInput[] = [];
  const seen = new Set<string>();
  for (const candidate of urls ?? []) {
    const url = candidate.trim();
    if (!url || seen.has(url)) continue;
    if (!/^https?:\/\//i.test(url)) continue;
    seen.add(url);
    files.push({ originalSource: url, contentType: "IMAGE" });
    if (files.length >= MAX_PRODUCT_IMAGES) break;
  }
  return files;
}

export function normalizeTags(tags: string[] | string | undefined): string[] {
  const list = Array.isArray(tags) ? tags : (tags ?? "").split(",");
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of list) {
    const clean = tag.trim();
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    result.push(clean);
  }
  return result;
}

export function sanitizeDescription(html: string | undefined): string {
  const trimmed = (html ?? "").trim();
  if (!trimmed) return "";
  // Suppliers often send plain text or unsafe markup; keep it simple and safe.
  if (/<\/?[a-z][\s\S]*>/i.test(trimmed)) {
    return trimmed
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/javascript:/gi, "");
  }
  return `<p>${escapeHtml(trimmed).replace(/\n/g, "<br>")}</p>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function uniqueOptionValues(options: { name: string }[]) {
  const seen = new Set<string>();
  const values: { name: string }[] = [];
  for (const option of options) {
    if (seen.has(option.name)) continue;
    seen.add(option.name);
    values.push({ name: option.name });
  }
  return values;
}
