import { categoryAliases } from "./category-presets";
import type {
  CanonicalRow,
  FieldMap,
  InventoryMode,
  PriceEnding,
  Pricing,
  ProductModelDefinition,
  RawCatalogRow,
} from "./catalog.types";

const BASE_ALIASES: Record<string, string[]> = {
  title: [
    "pid",
    "title",
    "name",
    "product name",
    "item name",
    "product title",
    "item title",
    "item description",
    "imd name",
    "description",
    "short description",
  ],
  vendor: [
    "n1 supplier",
    "nad supplier",
    "vendor",
    "vendor name",
    "supplier",
    "supplier name",
    "brand",
    "brand name",
    "manufacturer",
    "manufacturer name",
    "mfr",
  ],
  sku: [
    "lin vn",
    "lin sa",
    "lin vp",
    "lin item",
    "pia sa",
    "pia vp",
    "pia item",
    "sku",
    "variant sku",
    "item sku",
    "product sku",
    "supplier sku",
    "vendor sku",
    "seller sku",
    "item code",
    "product code",
    "supplier code",
    "item number",
    "item no",
    "item",
    "part number",
    "part no",
    "mpn",
    "mfr part number",
    "manufacturer part number",
    "manufacturer sku",
    "catalog number",
    "catalog no",
    "style id",
    "id",
    "product id",
    "item id",
    "supplier id",
  ],
  barcode: [
    "lin up",
    "lin en",
    "lin uk",
    "pia en",
    "pia up",
    "barcode",
    "variant barcode",
    "barcode number",
    "scan code",
    "upc",
    "gtin",
    "ean",
    "ean 8",
    "ean 13",
    "ean13",
    "upc a",
    "upc e",
    "upc ean",
    "gtin 12",
    "gtin12",
    "gtin 13",
    "gtin 14",
    "gtin14",
    "gtin upc",
    "upc code",
    "ean code",
  ],
  retail: [
    "ctp res",
    "pri price",
    "pri net",
    "pri aaa",
    "pri ntp",
    "price",
    "variant price",
    "retail",
    "retail price",
    "res",
    "rrp",
    "list price",
    "sell price",
    "selling price",
    "sale price",
    "regular price",
    "unit price",
  ],
  cost: [
    "ctp inv",
    "pri cost",
    "pri inv",
    "cost",
    "cost per item",
    "variant cost",
    "wholesale",
    "wholesale cost",
    "invoice",
    "unit cost",
    "dealer cost",
    "dealer price",
    "trade price",
    "purchase price",
    "buy price",
    "net price",
    "wholesale price",
  ],
  map: [
    "ctp msr",
    "pri list",
    "pri grp",
    "pri srp",
    "pri msr",
    "map",
    "msrp",
    "msrp price",
    "msr",
    "compare at",
    "compare at price",
    "variant compare at price",
    "suggested retail",
    "manufacturer suggested retail price",
  ],
  inventoryQuantity: [
    "qty",
    "quantity",
    "inventory",
    "inventory qty",
    "inventory quantity",
    "inventory available",
    "available inventory",
    "on hand",
    "stock on hand",
    "on hand stock",
    "available",
    "stock",
    "in stock",
    "stock qty",
    "stock level",
    "stock quantity",
    "current stock",
    "qty available",
    "quantity available",
    "available quantity",
    "available qty",
    "on hand qty",
    "qty on hand",
    "variant inventory qty",
    "onhand",
    "atp",
    "qty 33",
    "qty 17",
    "qty 12",
    "qty 21",
    "qty 47",
    "qty 48",
    "qty 101",
    "qty 100",
    "qty 02",
    "qty stk",
    "qty stock",
  ],
  parentKey: [
    "ref pg",
    "parent",
    "parent sku",
    "parent id",
    "parent product",
    "base sku",
    "handle",
    "product handle",
    "style",
    "style code",
    "style number",
    "group",
    "group id",
    "group code",
    "product group",
    "item group id",
    "item group",
    "model",
    "model number",
  ],
  descriptionHtml: [
    "imd description",
    "ftx description",
    "description",
    "desc",
    "long description",
    "product description",
    "description html",
    "body html",
    "body",
    "full description",
    "extended description",
  ],
  productType: [
    "product type",
    "type",
    "category",
    "category name",
    "product category",
    "department",
  ],
  tags: ["tags", "tag", "keywords", "search terms"],
  imageUrl: [
    "image url",
    "imageurl",
    "image",
    "image link",
    "image src",
    "product image",
    "product image url",
    "variant image",
    "variant image src",
    "images",
    "image urls",
    "img",
    "img url",
    "photo",
    "photo url",
    "picture",
    "picture url",
    "thumbnail",
    "thumbnail url",
    "main image",
    "primary image",
    "image 1",
    "image url 1",
    "alternate image",
    "additional images",
  ],
};

export function fieldMapFromForm(form: FormData): FieldMap {
  const map: FieldMap = {};
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("map.")) continue;
    map[key.slice(4)] = String(value);
  }
  return map;
}

export function proposeFieldMap(
  sourceKeys: string[],
  model: ProductModelDefinition,
): FieldMap {
  const hasVendorNumber = sourceKeys.some((key) => normalize(key) === "lin vn");
  const aliases = new Map<string, Set<string>>();
  for (const [target, names] of Object.entries(BASE_ALIASES)) {
    aliases.set(target, new Set(names));
  }
  const skuAliases = aliases.get("sku") ?? new Set<string>();
  const parentAliases = aliases.get("parentKey") ?? new Set<string>();
  if (hasVendorNumber) parentAliases.add("lin sk");
  else skuAliases.add("lin sk");
  aliases.set("sku", skuAliases);
  aliases.set("parentKey", parentAliases);

  // Map every image-like column (image_1, image_2, image 3...) to imageUrl.
  for (const key of sourceKeys) {
    const normalized = normalize(key);
    if (/^(image|img|photo|picture)( url)? ?\d+$/.test(normalized)) {
      aliases.get("imageUrl")?.add(normalized);
    }
  }

  const presetAliases = categoryAliases(model.category);
  for (const axis of model.axes) {
    const names = [
      normalize(axis.key),
      normalize(axis.label),
      `ref ${normalize(axis.key)}`,
      `ref ${normalize(axis.label)}`,
      ...(presetAliases[`axis:${axis.key}`] ?? []).map(normalize),
    ];
    if (axis.key === "size") names.push("po4 size");
    if (axis.key === "pack_quantity") {
      names.push("po4 pack", "pac pack", "pack quantity", "pack qty");
    }
    aliases.set(`axis:${axis.key}`, new Set(names));
  }
  for (const metafield of model.metafields) {
    aliases.set(
      `metafield:${metafield.key}`,
      new Set([
        normalize(metafield.key),
        normalize(metafield.name),
        `ref ${normalize(metafield.key)}`,
        `ref ${normalize(metafield.name)}`,
        ...(presetAliases[`metafield:${metafield.key}`] ?? []).map(normalize),
      ]),
    );
  }

  const used = new Set<string>();
  const proposed: FieldMap = {};
  const targets = [
    "title",
    "sku",
    "barcode",
    "retail",
    "cost",
    "map",
    "parentKey",
    "inventoryQuantity",
    "vendor",
    "descriptionHtml",
    "productType",
    "tags",
    ...model.axes.map((axis) => `axis:${axis.key}`),
    ...model.metafields.map((metafield) => `metafield:${metafield.key}`),
  ];

  for (const target of targets) {
    const names = aliases.get(target);
    if (!names) continue;
    let match: string | undefined;
    for (const name of names) {
      match = sourceKeys.find(
        (key) => !used.has(key) && normalize(key) === name,
      );
      if (match) break;
    }
    if (!match) continue;
    proposed[match] = target;
    used.add(match);
  }

  // imageUrl is multi-valued: map every matching column.
  const imageNames = aliases.get("imageUrl") ?? new Set<string>();
  for (const key of sourceKeys) {
    if (used.has(key)) continue;
    if (imageNames.has(normalize(key))) {
      proposed[key] = "imageUrl";
      used.add(key);
    }
  }

  for (const key of sourceKeys) {
    if (!proposed[key]) proposed[key] = "";
  }
  return proposed;
}

export function mergeFieldMap(
  saved: FieldMap,
  proposed: FieldMap,
  sourceKeys: string[],
): FieldMap {
  const merged: FieldMap = {};
  for (const key of sourceKeys) {
    merged[key] = saved[key] || proposed[key] || "";
  }
  return merged;
}

export function mapRawRow(
  raw: RawCatalogRow,
  fieldMap: FieldMap,
  pricing: Pricing,
  inventoryMode: InventoryMode,
  inventoryBuffer = 0,
): { row?: CanonicalRow; error?: string; warnings?: string[] } {
  const buckets: Record<string, string> = {};
  const imageCells: string[] = [];
  for (const [source, target] of Object.entries(fieldMap)) {
    if (!target) continue;
    const value = raw.values[source]?.trim();
    if (!value) continue;
    if (target === "imageUrl") {
      imageCells.push(value);
      continue;
    }
    if (buckets[target]) continue;
    buckets[target] = value;
  }

  const title = buckets.title || "";
  if (!title) return { error: "A row is missing a title." };

  const priced = resolvePrice({
    ...pricing,
    retail: buckets.retail || "",
    cost: buckets.cost || "",
    map: buckets.map || "",
  });
  if (!priced.price) return { error: `No price for ${title}.` };

  const options: Record<string, string> = {};
  const metafields: Record<string, string> = {};
  for (const [target, value] of Object.entries(buckets)) {
    if (target.startsWith("axis:")) options[target.slice(5)] = value;
    if (target.startsWith("metafield:")) metafields[target.slice(10)] = value;
  }

  const warnings: string[] = [];
  const imageUrls = parseImageUrls(imageCells);
  const invalidImages = imageCells
    .flatMap((cell) => cell.split(/[\s,;|]+/))
    .map((value) => value.trim())
    .filter((value) => value && !/^https?:\/\//i.test(value));
  if (invalidImages.length > 0) {
    warnings.push(`${title}: ignored ${invalidImages.length} image link(s) that are not http(s) URLs.`);
  }

  return {
    row: {
      title,
      vendor: buckets.vendor || "",
      sku: buckets.sku || "",
      barcode: buckets.barcode || "",
      price: priced.price,
      compareAtPrice: priced.compareAtPrice,
      inventoryQuantity: readQuantity(
        buckets.inventoryQuantity,
        inventoryMode,
        inventoryBuffer,
      ),
      parentKey: buckets.parentKey || "",
      options,
      metafields,
      descriptionHtml: buckets.descriptionHtml || "",
      productType: buckets.productType || "",
      tags: buckets.tags || "",
      imageUrls,
    },
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

export function parseImageUrls(cells: string[]): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const cell of cells) {
    for (const raw of cell.split(/[\s,;|]+/)) {
      const url = raw.trim();
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
    }
  }
  return urls;
}

export function resolvePrice(
  input: Pricing & { retail: string; cost: string; map: string },
): { price: string | null; compareAtPrice: string | null } {
  const retail = parseMoney(input.retail);
  const cost = parseMoney(input.cost);
  const map = parseMoney(input.map);

  let price: number | null = null;
  let compareAt: number | null = null;

  if (input.priceSource === "cost_plus") {
    if (cost == null) return { price: null, compareAtPrice: null };
    price = cost * (1 + (input.markupPercent ?? 0) / 100);
    if (retail != null && Math.abs(retail - price) >= 0.005) compareAt = retail;
  } else if (input.priceSource === "map") {
    price = map ?? retail;
    if (price == null) return { price: null, compareAtPrice: null };
    if (retail != null && map != null && Math.abs(retail - map) >= 0.005) {
      compareAt = retail;
    }
  } else {
    if (retail == null) return { price: null, compareAtPrice: null };
    price = retail;
    if (map != null && map > retail) compareAt = map;
  }

  const rounded = applyPriceEnding(price, input.priceEnding);
  if (compareAt != null && compareAt <= rounded + 0.005) compareAt = null;

  return {
    price: rounded.toFixed(2),
    compareAtPrice: compareAt == null ? null : compareAt.toFixed(2),
  };
}

export function applyPriceEnding(amount: number, ending: PriceEnding | undefined) {
  if (!Number.isFinite(amount) || amount <= 0) return amount;
  if (ending === "99") return charmPrice(amount, 0.99);
  if (ending === "95") return charmPrice(amount, 0.95);
  if (ending === "whole") {
    const whole = Math.ceil(amount - 1e-9);
    return whole < amount ? whole + 1 : whole;
  }
  return amount;
}

function charmPrice(amount: number, fraction: number) {
  const epsilon = 1e-9;
  const floor = Math.floor(amount + epsilon);
  const candidate = floor + fraction;
  if (candidate + epsilon < amount) return floor + 1 + fraction;
  return candidate;
}

function readQuantity(
  value: string | undefined,
  inventoryMode: InventoryMode,
  inventoryBuffer: number,
) {
  if (inventoryMode !== "import" || !value) return null;
  const quantity = parseMoney(value);
  if (quantity == null) return null;
  const buffer = Number.isFinite(inventoryBuffer) && inventoryBuffer > 0
    ? Math.floor(inventoryBuffer)
    : 0;
  return Math.max(0, Math.trunc(quantity) - buffer);
}

export function parseMoney(value: string) {
  const cleaned = value.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const amount = Number(match[0]);
  return Number.isFinite(amount) ? amount : null;
}

function normalize(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[._/()-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
