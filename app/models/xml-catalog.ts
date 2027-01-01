import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { RawCatalogRow } from "./catalog.types";

const RECORD_TAG = /^(item|items|product|products|sku|skus|variant|variants|record|records|row|rows|offer|offers|entry|entries|part|parts|line|lines|catalog[_-]?(?:item|line)|catalogue[_-]?(?:item|line)|catalogueline|catalogueitem|trade[_-]?item|product[_-]?(?:data|information)|item[_-]?(?:data|details)|article|articles|listing|listings|price|prices)$/i;

export function parseXmlCatalog(text: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return { rows: [], errors: ["Catalog file is empty."], sourceKeys: [] };
  }
  if (!trimmed.startsWith("<")) {
    return { rows: [], errors: ["File is not valid XML."], sourceKeys: [] };
  }
  const valid = XMLValidator.validate(trimmed);
  if (valid !== true) {
    return {
      rows: [],
      errors: [`XML is not well formed: ${valid.err.msg}.`],
      sourceKeys: [],
    };
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    textNodeName: "#text",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    removeNSPrefix: true,
  });

  let document: unknown;
  try {
    document = parser.parse(trimmed);
  } catch (error) {
    return {
      rows: [],
      errors: [error instanceof Error ? error.message : "Could not parse XML."],
      sourceKeys: [],
    };
  }

  const records = findRecords(document);
  if (records.length === 0) {
    return {
      rows: [],
      errors: ["XML did not contain any repeating product or item records."],
      sourceKeys: [],
    };
  }

  const rows: RawCatalogRow[] = records.map((record) => ({
    values: flattenRecord(record),
  }));
  const sourceKeys = sourceKeysFrom(rows);
  return { rows, errors: [], sourceKeys };
}

type XmlMap = Record<string, unknown>;

function findRecords(document: unknown): XmlMap[] {
  const candidates: { tag: string; items: XmlMap[]; score: number }[] = [];

  const visit = (node: unknown, tag: string, depth: number) => {
    if (Array.isArray(node)) {
      const objects = node.filter(isPlainObject);
      if (objects.length > 0) {
        const tagBonus = RECORD_TAG.test(tag) ? 1000 : 0;
        candidates.push({
          tag,
          items: objects,
          score: objects.length * 10 + tagBonus + depth,
        });
      }
      for (const child of node) visit(child, tag, depth);
      return;
    }
    if (!isPlainObject(node)) return;
    for (const [key, value] of Object.entries(node)) {
      visit(value, key, depth + 1);
    }
  };

  visit(document, "root", 0);
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score || b.items.length - a.items.length);
    return candidates[0].items;
  }

  // Single-product XML: locate a record-like object under the root.
  const single: XmlMap[] = [];
  const search = (node: unknown, tag: string) => {
    if (!isPlainObject(node)) return;
    if (RECORD_TAG.test(tag) && hasScalarDescendant(node)) {
      single.push(node);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (Array.isArray(value)) {
        for (const child of value) search(child, key);
      } else {
        search(value, key);
      }
    }
  };
  search(document, "root");
  return single;
}

function hasScalarChild(node: XmlMap) {
  return Object.entries(node).some(
    ([key, value]) =>
      !key.startsWith("@") && key !== "#text" && !isPlainObject(value) && !Array.isArray(value),
  );
}

function hasScalarDescendant(node: unknown): boolean {
  if (node == null) return false;
  if (Array.isArray(node)) return node.some((entry) => hasScalarDescendant(entry));
  if (!isPlainObject(node)) return String(node).trim().length > 0;
  return Object.entries(node).some(
    ([key, value]) =>
      key !== "#text" &&
      ((!key.startsWith("@") && hasScalarDescendant(value)) ||
        (key.startsWith("@") && String(value ?? "").trim().length > 0)),
  );
}

type LeafEntry = { path: string[]; value: string };

function flattenRecord(record: XmlMap): Record<string, string> {
  const entries: LeafEntry[] = [];
  collect(record, [], entries);

  // Use leaf tag names when unambiguous, otherwise use the full path.
  const pathsByLeaf = new Map<string, Set<string>>();
  for (const entry of entries) {
    const leaf = leafName(entry.path);
    if (!leaf) continue;
    const set = pathsByLeaf.get(leaf) ?? new Set<string>();
    set.add(entry.path.join("."));
    pathsByLeaf.set(leaf, set);
  }

  const values: Record<string, string> = {};
  for (const entry of entries) {
    const leaf = leafName(entry.path);
    const unambiguous = leaf && (pathsByLeaf.get(leaf)?.size ?? 0) <= 1;
    const key = unambiguous ? leaf : entry.path.join(".");
    if (!key) continue;
    if (!values[key]) values[key] = entry.value;
    else if (!values[key].split("|").includes(entry.value)) {
      values[key] = `${values[key]}|${entry.value}`;
    }
  }
  return values;
}

function collect(node: unknown, path: string[], out: LeafEntry[]) {
  if (node == null) return;
  if (Array.isArray(node)) {
    for (const child of node) collect(child, path, out);
    return;
  }
  if (!isPlainObject(node)) {
    const value = String(node).trim();
    if (value && path.length > 0) out.push({ path: [...path], value });
    return;
  }

  for (const [rawKey, value] of Object.entries(node)) {
    if (rawKey === "#text") {
      const text = String(value ?? "").trim();
      if (text && path.length > 0) out.push({ path: [...path], value: text });
      continue;
    }
    if (rawKey.startsWith("@")) {
      const attr = rawKey.slice(1);
      const text = String(value ?? "").trim();
      if (text) {
        out.push({ path: [...path, attr], value: text });
      }
      continue;
    }
    if (isPlainObject(value) || Array.isArray(value)) {
      collect(value, [...path, rawKey], out);
    } else {
      const text = String(value ?? "").trim();
      if (text) out.push({ path: [...path, rawKey], value: text });
    }
  }
}

function leafName(path: string[]) {
  return path[path.length - 1] ?? "";
}

function isPlainObject(value: unknown): value is XmlMap {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sourceKeysFrom(rows: RawCatalogRow[]) {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.values)) {
      if (value) keys.add(key);
    }
  }
  return [...keys];
}
