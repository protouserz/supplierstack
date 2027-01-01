import type {
  CanonicalRow,
  Identifier,
  ProductDraft,
  ProductModelDefinition,
} from "./catalog.types";

export function groupCatalogRows(
  rows: CanonicalRow[],
  identifier: Identifier,
  axes: ProductModelDefinition["axes"],
): { products: ProductDraft[]; errors: string[] } {
  const errors: string[] = [];
  const groups = new Map<string, CanonicalRow[]>();

  for (const row of rows) {
    const matchKey = productMatchKey(row, identifier);
    if (!matchKey) {
      errors.push(`No ${identifierLabel(identifier)} for ${row.title}.`);
      continue;
    }
    const group = groups.get(matchKey) ?? [];
    group.push(row);
    groups.set(matchKey, group);
  }

  const products: ProductDraft[] = [];
  for (const [matchKey, group] of groups) {
    const variants = buildVariants(group, identifier, axes, errors);
    if (variants.length === 0) continue;
    const titles = new Set(group.map((row) => row.title));
    const parentKey = group[0]?.parentKey ?? "";
    products.push({
      matchKey,
      title:
        titles.size === 1
          ? group[0].title
          : parentKey.includes(" ")
            ? parentKey
            : group[0].title,
      vendor: group.find((row) => row.vendor)?.vendor ?? "",
      descriptionHtml: group.find((row) => row.descriptionHtml)?.descriptionHtml ?? "",
      productType: group.find((row) => row.productType)?.productType ?? "",
      tags: group.find((row) => row.tags)?.tags ?? "",
      imageUrls: uniqueImages(group.flatMap((row) => row.imageUrls ?? [])),
      variants,
    });
  }

  return { products, errors };
}

export function variantMatchKey(
  row: { sku: string; barcode: string },
  identifier: Identifier,
) {
  if (identifier === "gtin") return row.barcode || null;
  if (identifier === "sku") return row.sku || null;
  return row.barcode || row.sku || null;
}

export function productMatchKey(
  row: { sku: string; barcode: string; parentKey: string },
  identifier: Identifier,
) {
  if (row.parentKey) return `parent:${row.parentKey}`;
  const variantKey = variantMatchKey(row, identifier);
  return variantKey ? `item:${variantKey}` : null;
}

function buildVariants(
  group: CanonicalRow[],
  identifier: Identifier,
  axes: ProductModelDefinition["axes"],
  errors: string[],
) {
  const variants: ProductDraft["variants"] = [];
  const seen = new Set<string>();
  const signatures = new Map<string, number>();

  for (const row of group) {
    const matchKey = variantMatchKey(row, identifier);
    if (!matchKey) {
      errors.push(`No ${identifierLabel(identifier)} for ${row.title}.`);
      continue;
    }
    if (seen.has(matchKey)) {
      errors.push(`Duplicate ${matchKey} on ${row.title}.`);
      continue;
    }
    seen.add(matchKey);

    const optionValues: Record<string, string> = {};
    for (const axis of axes) {
      if (row.options[axis.key]) optionValues[axis.key] = row.options[axis.key];
    }
    const signature = axes
      .map((axis) => optionValues[axis.key] || "Default")
      .join("|");
    const seenSignature = signatures.get(signature) ?? 0;
    signatures.set(signature, seenSignature + 1);
    if (seenSignature > 0 && axes.length > 0) {
      const last = axes[axes.length - 1]?.key;
      if (last) {
        optionValues[last] = `${optionValues[last] || "Default"} (${row.sku || row.barcode || seenSignature + 1})`;
      }
    }
    for (const axis of axes) {
      if (!optionValues[axis.key]) optionValues[axis.key] = "Default";
    }

    variants.push({
      matchKey,
      sku: row.sku,
      barcode: row.barcode,
      price: row.price,
      compareAtPrice: row.compareAtPrice,
      inventoryQuantity: row.inventoryQuantity,
      optionValues,
      metafields: row.metafields,
    });
  }

  return variants;
}

function uniqueImages(urls: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of urls) {
    const url = raw.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    result.push(url);
  }
  return result;
}

function identifierLabel(identifier: Identifier) {
  if (identifier === "gtin") return "GTIN";
  if (identifier === "sku") return "supplier SKU";
  return "GTIN or supplier SKU";
}
