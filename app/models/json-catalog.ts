import type { RawCatalogRow } from "./catalog.types";

const COLLECTION_KEYS = [
  "products",
  "items",
  "data",
  "results",
  "records",
  "rows",
  "entries",
  "skus",
  "variants",
  "catalog",
  "offers",
];

const PRODUCT_META_KEYS = new Set(["variants", "options", "images", "image"]);
const PRODUCT_NOISE_KEYS = new Set([
  "id",
  "handle",
  "published_at",
  "created_at",
  "updated_at",
  "admin_graphql_api_id",
  "product_id",
]);
const VARIANT_HANDLED_KEYS = new Set([
  "id",
  "product_id",
  "created_at",
  "updated_at",
  "title",
  "sku",
  "barcode",
  "price",
  "compare_at_price",
  "compareatprice",
  "inventory_quantity",
  "inventoryquantity",
  "available",
  "requires_shipping",
  "taxable",
  "featured_image",
  "grams",
  "position",
  "option1",
  "option2",
  "option3",
  "weight",
  "weight_unit",
]);
const MAX_FEED_IMAGES = 10;

/**
 * Parses common JSON product feeds: root arrays, or objects wrapping an array
 * under products/items/data/results/etc. Nested objects are flattened into
 * "parent child" column names and arrays of primitives are joined.
 *
 * Product objects that carry a nested `variants` array (Shopify products.json,
 * most wholesale JSON feeds) are expanded into one row per variant so every
 * SKU, barcode, option value and price is imported. `images` arrays become
 * image_1..image_N columns.
 */
export function parseJsonCatalog(text: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return { rows: [], errors: ["Catalog file is empty."], sourceKeys: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    return {
      rows: [],
      errors: [
        error instanceof Error
          ? `JSON is not valid: ${error.message}.`
          : "JSON is not valid.",
      ],
      sourceKeys: [],
    };
  }

  const records = findRecords(parsed);
  if (!records || records.length === 0) {
    return {
      rows: [],
      errors: ["JSON did not contain any product or item records."],
      sourceKeys: [],
    };
  }

  const rows = rowsFromRecords(records);
  if (rows.length === 0) {
    return {
      rows: [],
      errors: ["JSON did not contain any product or item records."],
      sourceKeys: [],
    };
  }
  const sourceKeys = sourceKeysFrom(rows);
  return { rows, errors: [], sourceKeys };
}

/**
 * Parses JSON Lines / NDJSON feeds (one JSON product or record per line) as
 * well as streams of JSON arrays. Variant expansion matches parseJsonCatalog.
 */
export function parseJsonLinesCatalog(text: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return { rows: [], errors: ["Catalog file is empty."], sourceKeys: [] };
  }
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const records: unknown[] = [];
  const errors: string[] = [];
  lines.forEach((line, index) => {
    try {
      const parsed = JSON.parse(line) as unknown;
      if (Array.isArray(parsed)) {
        records.push(...parsed);
      } else if (isPlainObject(parsed)) {
        const wrapperKey = COLLECTION_KEYS.find(
          (key) =>
            !PRODUCT_META_KEYS.has(key) &&
            Array.isArray(parsed[key]) &&
            (parsed[key] as unknown[]).some((entry) => isPlainObject(entry)),
        );
        if (wrapperKey) {
          records.push(...(parsed[wrapperKey] as unknown[]));
        } else {
          records.push(parsed);
        }
      }
    } catch (error) {
      if (errors.length < 5) {
        errors.push(
          `JSON Lines line ${index + 1} is not valid: ${
            error instanceof Error ? error.message : "invalid JSON"
          }.`,
        );
      }
    }
  });
  if (records.length === 0) {
    return {
      rows: [],
      errors:
        errors.length > 0
          ? errors
          : ["JSON Lines did not contain any product or item records."],
      sourceKeys: [],
    };
  }
  const rows = rowsFromRecords(records);
  if (rows.length === 0) {
    return {
      rows: [],
      errors: ["JSON Lines did not contain any product or item records."],
      sourceKeys: [],
    };
  }
  return { rows, errors: [], sourceKeys: sourceKeysFrom(rows) };
}

function rowsFromRecords(records: unknown[]): RawCatalogRow[] {
  return records.flatMap((record) => {
    if (!isPlainObject(record)) return [];
    return expandRecord(record).map((values) => ({ values }));
  });
}

function expandRecord(record: Record<string, unknown>): Record<string, string>[] {
  const variants = Array.isArray(record.variants)
    ? record.variants.filter((entry): entry is Record<string, unknown> =>
        isPlainObject(entry),
      )
    : [];
  const images = extractImageUrls(record.images);

  if (variants.length === 0) {
    const values = flattenRecord(record, "");
    addImageColumns(values, images);
    return [values];
  }

  // Product-level columns shared by every variant row.
  const productFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (PRODUCT_META_KEYS.has(key)) continue;
    if (PRODUCT_NOISE_KEYS.has(key)) continue;
    productFields[key] = value;
  }
  const base = flattenRecord(productFields, "");
  addImageColumns(base, images);
  // Stable parent key so every variant row of this product is grouped into a
  // single product with multiple variants (Shopify-style feeds omit "style").
  if (!("parent" in base)) {
    const parentKey = firstText(record.handle, record.id, record.title);
    if (parentKey) base.parent = parentKey;
  }

  const options = Array.isArray(record.options)
    ? record.options.filter((entry): entry is Record<string, unknown> =>
        isPlainObject(entry),
      )
    : [];
  const optionNames = options.map((option, index) => {
    const name = typeof option.name === "string" ? option.name.trim() : "";
    return name || `option${index + 1}`;
  });

  return variants.map((variant) => {
    const values: Record<string, string> = { ...base };

    assignText(values, "sku", variant.sku);
    assignText(values, "barcode", variant.barcode);
    assignText(values, "price", variant.price);
    assignText(values, "compare at price", variant.compare_at_price ?? variant.compareAtPrice);
    assignText(
      values,
      "inventory quantity",
      variant.inventory_quantity ?? variant.inventoryQuantity,
    );

    const optionCount = Math.max(3, options.length);
    for (let index = 1; index <= optionCount; index += 1) {
      const raw = variant[`option${index}`];
      const text = raw == null ? "" : String(raw).trim();
      if (!text) continue;
      const name = optionNames[index - 1] || `option${index}`;
      values[name] = text;
    }

    // Preserve simple feed-specific variant columns (e.g. { variant: { size } }).
    for (const [key, raw] of Object.entries(variant)) {
      if (VARIANT_HANDLED_KEYS.has(key.toLowerCase())) continue;
      if (raw == null || typeof raw === "object") continue;
      if (key in values) continue;
      const text = String(raw).trim();
      if (text) values[key] = text;
    }

    return values;
  });
}

function extractImageUrls(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const entry of images) {
    let raw = "";
    if (typeof entry === "string") raw = entry;
    else if (isPlainObject(entry)) {
      const candidate =
        entry.src ?? entry.url ?? entry.image_url ?? entry.imageUrl ?? entry.image;
      if (typeof candidate === "string") raw = candidate;
    }
    const url = raw.trim();
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
    if (urls.length >= MAX_FEED_IMAGES) break;
  }
  return urls;
}

function addImageColumns(
  values: Record<string, string>,
  imageUrls: string[],
) {
  imageUrls.forEach((url, index) => {
    const key = `image_${index + 1}`;
    if (!(key in values)) values[key] = url;
  });
}

function assignText(
  values: Record<string, string>,
  key: string,
  raw: unknown,
) {
  if (raw == null || typeof raw === "object") return;
  const text = String(raw).trim();
  if (text) values[key] = text;
}

function firstText(...candidates: unknown[]) {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return String(candidate);
    }
  }
  return "";
}

function findRecords(value: unknown): unknown[] | null {
  if (Array.isArray(value)) {
    const objects = value.filter((entry) => isPlainObject(entry));
    return objects.length > 0 ? objects : null;
  }
  if (!isPlainObject(value)) return null;
  for (const key of COLLECTION_KEYS) {
    const candidate = value[key];
    if (Array.isArray(candidate)) {
      const objects = candidate.filter((entry) => isPlainObject(entry));
      if (objects.length > 0) return objects;
    }
  }
  // Fall back to the first array-of-objects property on the root object.
  for (const candidate of Object.values(value)) {
    if (Array.isArray(candidate)) {
      const objects = candidate.filter((entry) => isPlainObject(entry));
      if (objects.length > 0) return objects;
    }
  }
  return null;
}

function flattenRecord(
  record: Record<string, unknown>,
  prefix: string,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, raw] of Object.entries(record)) {
    const name = prefix ? `${prefix} ${key}` : key;
    if (raw == null) continue;
    if (Array.isArray(raw)) {
      let primitives = raw
        .filter((entry) => entry != null && typeof entry !== "object")
        .map((entry) => String(entry).trim())
        .filter(Boolean);
      // Shopify/most storefront feeds expose internal tags prefixed with "_"
      // for theme logic; those should not become merchant product tags.
      if (!prefix && /^tags?$/i.test(key)) {
        primitives = primitives.filter((tag) => !tag.startsWith("_"));
      }
      if (primitives.length > 0) {
        values[name] = primitives.join(",");
        continue;
      }
      if (raw.every((entry) => isPlainObject(entry)) && raw.length > 0) {
        // Use the first object in an array of objects as additional columns.
        Object.assign(values, flattenRecord(raw[0] as Record<string, unknown>, name));
      }
      continue;
    }
    if (isPlainObject(raw)) {
      const nested = flattenRecord(raw, name);
      Object.assign(values, nested);
      // Also expose leaf column names so auto-mapping matches feeds that nest
      // fields under "attributes", "specs", etc.
      for (const [nestedKey, nestedValue] of Object.entries(nested)) {
        const leaf = nestedKey.split(" ").pop() || nestedKey;
        if (leaf !== nestedKey && !(leaf in values)) values[leaf] = nestedValue;
      }
      continue;
    }
    const text = String(raw).trim();
    if (text) values[name] = text;
  }
  return values;
}

function sourceKeysFrom(rows: RawCatalogRow[]) {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row.values)) {
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
