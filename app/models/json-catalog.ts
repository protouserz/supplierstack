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

/**
 * Parses common JSON product feeds: root arrays, or objects wrapping an array
 * under products/items/data/results/etc. Nested objects are flattened into
 * "parent child" column names and arrays of primitives are joined.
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

  const rows: RawCatalogRow[] = records.flatMap((record) => {
    if (!isPlainObject(record)) return [];
    return [{ values: flattenRecord(record, "") }];
  });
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
      const primitives = raw
        .filter((entry) => entry != null && typeof entry !== "object")
        .map((entry) => String(entry).trim())
        .filter(Boolean);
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
