import type { ProductDraft, ProductDraftVariant, SyncMode } from "./catalog.types";

export type ExistingVariantSnapshot = {
  matchKey: string;
  sku: string;
  barcode: string;
  price: string;
  compareAtPrice: string | null;
  inventoryQuantity: number | null;
  optionValues?: Record<string, string>;
  metafields?: Record<string, string>;
};

export type ExistingProductSnapshot = {
  matchKey: string;
  title: string;
  vendor: string;
  descriptionHtml?: string;
  productType?: string;
  tags?: string;
  imageUrls?: string[];
  shopifyProductId: string | null;
  variants: ExistingVariantSnapshot[];
};

export type SafetySettings = {
  minRatio: number;
  maxChange: number;
  maxZeroStock: number;
};

export type DiffAction = "create" | "update" | "unchanged" | "skip";

export type ProductDiff = {
  matchKey: string;
  title: string;
  action: DiffAction;
  linked: boolean;
  isNew: boolean;
  changes: string[];
  flags: string[];
  warnings: string[];
  variants: ProductDraftVariant[];
  imageCount: number;
};

export type ImportDiff = {
  diffs: ProductDiff[];
  flags: string[];
  warnings: string[];
  counts: Record<DiffAction | "total", number>;
};

export const DEFAULT_SAFETY: SafetySettings = {
  minRatio: 0.5,
  maxChange: 0.8,
  maxZeroStock: 0.5,
};

export function computeImportDiff(
  drafts: ProductDraft[],
  existingProducts: ExistingProductSnapshot[],
  options: { syncMode: SyncMode; safety?: SafetySettings },
): ImportDiff {
  const safety = options.safety ?? DEFAULT_SAFETY;
  const existingByKey = new Map(
    existingProducts.map((product) => [product.matchKey, product]),
  );
  const counts = { create: 0, update: 0, unchanged: 0, skip: 0, total: drafts.length };
  const diffs: ProductDiff[] = [];

  for (const draft of drafts) {
    const existing = existingByKey.get(draft.matchKey);
    const result = diffProduct(draft, existing ?? null, options.syncMode, safety);
    counts[result.action] += 1;
    diffs.push(result);
  }

  return {
    diffs,
    flags: unique(diffs.flatMap((diff) => diff.flags)),
    warnings: unique([
      ...diffs.flatMap((diff) => diff.warnings),
      ...duplicateIdentifierWarnings(drafts),
    ]),
    counts,
  };
}

function diffProduct(
  draft: ProductDraft,
  existing: ExistingProductSnapshot | null,
  syncMode: SyncMode,
  safety: SafetySettings,
): ProductDiff {
  const flags: string[] = [];
  const warnings: string[] = [];
  const changes: string[] = [];
  const linked = Boolean(existing?.shopifyProductId);
  const imageCount = draft.imageUrls?.length ?? 0;

  if (!existing) {
    return {
      matchKey: draft.matchKey,
      title: draft.title,
      action: "create",
      linked: false,
      isNew: true,
      changes: ["New product"],
      flags,
      warnings,
      variants: draft.variants,
      imageCount,
    };
  }

  if (syncMode === "create_only" && linked) {
    return {
      matchKey: draft.matchKey,
      title: draft.title,
      action: "skip",
      linked,
      isNew: false,
      changes: ["Already in Shopify · locked by Create-only policy"],
      flags,
      warnings,
      variants: draft.variants,
      imageCount,
    };
  }

  const fullCompare = syncMode !== "price_inventory";
  const existingVariants = new Map(
    existing.variants.map((variant) => [variant.matchKey, variant]),
  );
  const incomingKeys = new Set(draft.variants.map((variant) => variant.matchKey));

  if (fullCompare) {
    compareText(changes, "Title", existing.title, draft.title);
    compareText(changes, "Vendor", existing.vendor, draft.vendor);
    compareText(
      changes,
      "Description",
      existing.descriptionHtml ?? "",
      draft.descriptionHtml ?? "",
      () => "Description changed",
    );
    compareText(changes, "Product type", existing.productType ?? "", draft.productType ?? "");
    compareText(changes, "Tags", existing.tags ?? "", draft.tags ?? "");
    const oldImages = existing.imageUrls ?? [];
    const newImages = draft.imageUrls ?? [];
    if (!sameList(oldImages, newImages)) {
      changes.push(`Images: ${oldImages.length} → ${newImages.length}`);
    }

    const removed = existing.variants.filter((variant) => !incomingKeys.has(variant.matchKey));
    if (removed.length > 0) {
      changes.push(`Remove ${removed.length} variant${removed.length === 1 ? "" : "s"}`);
    }
  } else {
    const newVariants = draft.variants.filter(
      (variant) => !existingVariants.has(variant.matchKey),
    );
    if (newVariants.length > 0) {
      warnings.push(
        `${draft.title}: ${newVariants.length} new variant(s) were not added because the supplier is set to "Prices & stock only".`,
      );
    }
  }

  for (const variant of draft.variants) {
    const old = existingVariants.get(variant.matchKey);
    const label = variant.sku || variant.barcode || variant.matchKey;
    if (!old) {
      if (fullCompare) changes.push(`Add variant ${label}`);
      continue;
    }
    if (!sameMoney(old.price, variant.price)) {
      changes.push(`Price ${label}: ${old.price} → ${variant.price}${percentChange(old.price, variant.price)}`);
      flags.push(...priceFlags(draft.title, label, old.price, variant.price, safety));
    }
    if (!sameMoney(old.compareAtPrice ?? "", variant.compareAtPrice ?? "")) {
      changes.push(
        `Compare-at ${label}: ${old.compareAtPrice ?? "—"} → ${variant.compareAtPrice ?? "—"}`,
      );
    }
    if (old.inventoryQuantity !== variant.inventoryQuantity) {
      changes.push(
        `Stock ${label}: ${old.inventoryQuantity ?? "—"} → ${variant.inventoryQuantity ?? "—"}`,
      );
    }
    if (fullCompare) {
      if (old.sku !== variant.sku) changes.push(`SKU ${label}: ${old.sku || "—"} → ${variant.sku || "—"}`);
      if (old.barcode !== variant.barcode) {
        changes.push(`Barcode ${label}: ${old.barcode || "—"} → ${variant.barcode || "—"}`);
      }
      if (!sameRecord(old.optionValues, variant.optionValues)) {
        changes.push(`Options changed for ${label}`);
      }
      if (!sameRecord(old.metafields, variant.metafields)) {
        changes.push(`Metafields changed for ${label}`);
      }
    }
  }

  flags.push(...zeroStockFlags(draft, existing, safety));

  let action: DiffAction;
  if (!linked) {
    action = "create";
    changes.unshift("New to Shopify");
  } else if (changes.length > 0) {
    action = "update";
  } else {
    action = "unchanged";
  }

  if (!fullCompare) {
    // Report meaningful data changes that the current policy will not push.
    const suppressed = ignoredPriceModeChanges(existing, draft);
    if (suppressed.length > 0) {
      warnings.push(
        `${draft.title}: ${suppressed.join(", ")} not pushed under "Prices & stock only".`,
      );
    }
  }
  if (action === "unchanged") {
    flags.length = 0;
  }

  return {
    matchKey: draft.matchKey,
    title: draft.title,
    action,
    linked,
    isNew: false,
    changes,
    flags: unique(flags),
    warnings: unique(warnings),
    variants: draft.variants,
    imageCount,
  };
}

function ignoredPriceModeChanges(
  existing: ExistingProductSnapshot,
  draft: ProductDraft,
) {
  const fields: string[] = [];
  if (existing.title !== draft.title) fields.push("title");
  if (existing.vendor !== draft.vendor) fields.push("vendor");
  if ((existing.descriptionHtml ?? "") !== (draft.descriptionHtml ?? "")) {
    fields.push("description");
  }
  if ((existing.productType ?? "") !== (draft.productType ?? "")) fields.push("type");
  if ((existing.tags ?? "") !== (draft.tags ?? "")) fields.push("tags");
  if (!sameList(existing.imageUrls ?? [], draft.imageUrls ?? [])) fields.push("images");
  return fields;
}

function priceFlags(
  title: string,
  label: string,
  oldPrice: string,
  newPrice: string,
  safety: SafetySettings,
) {
  const flags: string[] = [];
  const oldAmount = money(oldPrice);
  const newAmount = money(newPrice);
  if (newAmount == null) return flags;
  if (newAmount <= 0) {
    flags.push(`${title} (${label}): new price is ${newPrice} — check the feed before syncing.`);
    return flags;
  }
  if (oldAmount == null || oldAmount <= 0) return flags;
  const ratio = newAmount / oldAmount;
  if (ratio < safety.minRatio) {
    flags.push(
      `${title} (${label}): price drops ${oldPrice} → ${newPrice} (below the ${Math.round(safety.minRatio * 100)}% floor).`,
    );
  }
  if (ratio - 1 > safety.maxChange) {
    flags.push(
      `${title} (${label}): price jumps ${oldPrice} → ${newPrice} (more than +${Math.round(safety.maxChange * 100)}%).`,
    );
  }
  return flags;
}

function zeroStockFlags(
  draft: ProductDraft,
  existing: ExistingProductSnapshot,
  safety: SafetySettings,
) {
  const flags: string[] = [];
  if (safety.maxZeroStock >= 1) return flags;
  let inStockBefore = 0;
  let zeroed = 0;
  for (const variant of existing.variants) {
    if ((variant.inventoryQuantity ?? 0) <= 0) continue;
    const incoming = draft.variants.find((entry) => entry.matchKey === variant.matchKey);
    if (!incoming) continue;
    inStockBefore += 1;
    if ((incoming.inventoryQuantity ?? 0) <= 0) zeroed += 1;
  }
  if (inStockBefore === 0 || zeroed === 0) return flags;
  if (zeroed / inStockBefore > safety.maxZeroStock) {
    flags.push(
      `${draft.title}: ${zeroed} of ${inStockBefore} in-stock variant(s) would be set to zero stock.`,
    );
  }
  return flags;
}

type OwnerEntry = { owners: Set<string>; label: string };

function duplicateIdentifierWarnings(drafts: ProductDraft[]) {
  const warnings: string[] = [];
  const skuOwners = new Map<string, OwnerEntry>();
  const barcodeOwners = new Map<string, OwnerEntry>();
  for (const draft of drafts) {
    for (const variant of draft.variants) {
      if (variant.sku) addOwner(skuOwners, clean(variant.sku), variant.sku.trim(), draft.matchKey);
      if (variant.barcode) {
        addOwner(barcodeOwners, clean(variant.barcode), variant.barcode.trim(), draft.matchKey);
      }
    }
  }
  const duplicateSkus = [...skuOwners.entries()].filter(([, entry]) => entry.owners.size > 1);
  if (duplicateSkus.length > 0) {
    warnings.push(
      `${duplicateSkus.length} duplicate SKU(s): ${duplicateSkus[0][1].label} is shared by more than one product. Clean the supplier file or adjust the field map to avoid Shopify variant conflicts.`,
    );
  }
  const duplicateBarcodes = [...barcodeOwners.entries()].filter(([, entry]) => entry.owners.size > 1);
  if (duplicateBarcodes.length > 0) {
    warnings.push(
      `${duplicateBarcodes.length} duplicate barcode(s): ${duplicateBarcodes[0][1].label} is shared by more than one product.`,
    );
  }
  return warnings;
}

function addOwner(
  map: Map<string, OwnerEntry>,
  key: string,
  label: string,
  owner: string,
) {
  const entry = map.get(key) ?? { owners: new Set<string>(), label };
  entry.owners.add(owner);
  map.set(key, entry);
}

function compareText(
  changes: string[],
  label: string,
  before: string,
  after: string,
  formatter?: () => string,
) {
  if (before.trim() === after.trim()) return;
  if (formatter) {
    changes.push(formatter());
    return;
  }
  const oldValue = before.trim();
  const newValue = after.trim();
  if (oldValue && newValue) {
    changes.push(`${label}: ${truncate(oldValue)} → ${truncate(newValue)}`);
  } else if (newValue) {
    changes.push(`${label}: added`);
  } else {
    changes.push(`${label}: cleared`);
  }
}

function truncate(value: string) {
  return value.length > 40 ? `${value.slice(0, 37)}…` : value;
}

function percentChange(oldPrice: string, newPrice: string) {
  const oldAmount = money(oldPrice);
  const newAmount = money(newPrice);
  if (oldAmount == null || newAmount == null || oldAmount <= 0) return "";
  const percent = Math.round(((newAmount - oldAmount) / oldAmount) * 100);
  if (percent === 0) return "";
  return ` (${percent > 0 ? "+" : ""}${percent}%)`;
}

export function money(value: string) {
  const match = value.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const amount = Number(match[0]);
  return Number.isFinite(amount) ? amount : null;
}

function sameMoney(a: string, b: string) {
  const left = money(a);
  const right = money(b);
  if (left == null && right == null) return a.trim() === b.trim();
  if (left == null || right == null) return false;
  return Math.abs(left - right) < 0.005;
}

function sameRecord(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined,
) {
  const left = sortedEntries(a);
  const right = sortedEntries(b);
  return left.length === right.length && left.every(([key, value], index) => {
    const pair = right[index];
    return pair?.[0] === key && pair[1] === value;
  });
}

function sortedEntries(record: Record<string, string> | undefined) {
  return Object.entries(record ?? {})
    .filter(([, value]) => value)
    .sort(([a], [b]) => a.localeCompare(b));
}

function sameList(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

function unique(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function clean(value: string) {
  return value.trim().toLowerCase();
}
