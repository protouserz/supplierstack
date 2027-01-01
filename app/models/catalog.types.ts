export const CATEGORIES = ["pet", "medical", "sports", "clothing", "general"] as const;
export type Category = (typeof CATEGORIES)[number];

export const IDENTIFIERS = ["gtin", "sku", "both"] as const;
export type Identifier = (typeof IDENTIFIERS)[number];

export const PRICE_SOURCES = ["retail", "cost_plus", "map"] as const;
export type PriceSource = (typeof PRICE_SOURCES)[number];

export const PRICE_ENDINGS = ["none", "99", "95", "whole"] as const;
export type PriceEnding = (typeof PRICE_ENDINGS)[number];

export const FILE_TYPES = [
  "edi832",
  "edi846",
  "edi888",
  "edifact",
  "csv",
  "xlsx",
  "xml",
  "json",
  "jsonl",
  "either",
] as const;
export type FileType = (typeof FILE_TYPES)[number];

export const SYNC_MODES = ["full", "price_inventory", "create_only"] as const;
export type SyncMode = (typeof SYNC_MODES)[number];

export const MISSING_ACTIONS = ["ignore", "draft", "archive", "zero"] as const;
export type MissingAction = (typeof MISSING_ACTIONS)[number];

export const INVENTORY_MODES = ["import", "catalog_only"] as const;
export type InventoryMode = (typeof INVENTORY_MODES)[number];

export const SHOPIFY_STATUSES = ["draft", "active"] as const;
export type ShopifyStatus = (typeof SHOPIFY_STATUSES)[number];

export const WIZARD_STEPS = [
  "category",
  "variants",
  "identifier",
  "price",
  "supplier",
  "file",
  "inventory",
  "status",
  "review",
] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export type AxisDefinition = {
  key: string;
  label: string;
};

export type MetafieldDefinition = {
  key: string;
  name: string;
};

export type ProductModelDefinition = {
  category: Category;
  axes: AxisDefinition[];
  requiredFields: string[];
  metafields: MetafieldDefinition[];
};

export type RawCatalogRow = {
  values: Record<string, string>;
};

export type Pricing = {
  priceSource: PriceSource;
  markupPercent: number | null;
  priceEnding?: PriceEnding;
};

export type CanonicalRow = {
  title: string;
  vendor: string;
  sku: string;
  barcode: string;
  price: string;
  compareAtPrice: string | null;
  inventoryQuantity: number | null;
  parentKey: string;
  options: Record<string, string>;
  metafields: Record<string, string>;
  descriptionHtml?: string;
  productType?: string;
  tags?: string;
  imageUrls?: string[];
};

export type ProductDraftVariant = {
  matchKey: string;
  sku: string;
  barcode: string;
  price: string;
  compareAtPrice: string | null;
  inventoryQuantity: number | null;
  optionValues: Record<string, string>;
  metafields: Record<string, string>;
};

export type ProductDraft = {
  matchKey: string;
  title: string;
  vendor: string;
  descriptionHtml?: string;
  productType?: string;
  tags?: string;
  imageUrls?: string[];
  variants: ProductDraftVariant[];
};

export type FieldMap = Record<string, string>;

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function isIdentifier(value: string): value is Identifier {
  return (IDENTIFIERS as readonly string[]).includes(value);
}

export function isPriceSource(value: string): value is PriceSource {
  return (PRICE_SOURCES as readonly string[]).includes(value);
}

export function isFileType(value: string): value is FileType {
  return (FILE_TYPES as readonly string[]).includes(value);
}

export function isPriceEnding(value: string): value is PriceEnding {
  return (PRICE_ENDINGS as readonly string[]).includes(value);
}

export function isInventoryMode(value: string): value is InventoryMode {
  return (INVENTORY_MODES as readonly string[]).includes(value);
}

export function isSyncMode(value: string): value is SyncMode {
  return (SYNC_MODES as readonly string[]).includes(value);
}

export function isMissingAction(value: string): value is MissingAction {
  return (MISSING_ACTIONS as readonly string[]).includes(value);
}

export function isShopifyStatus(value: string): value is ShopifyStatus {
  return (SHOPIFY_STATUSES as readonly string[]).includes(value);
}

export function isWizardStep(value: string): value is WizardStep {
  return (WIZARD_STEPS as readonly string[]).includes(value);
}

export function stepIndex(step: WizardStep) {
  return WIZARD_STEPS.indexOf(step);
}

export function canVisitStep(
  savedStep: string,
  requested: WizardStep,
  onboardingDone: boolean,
) {
  if (onboardingDone) return true;
  const saved = isWizardStep(savedStep) ? savedStep : "category";
  return stepIndex(requested) <= stepIndex(saved);
}

export function advanceStep(current: string, next: WizardStep) {
  if (!isWizardStep(current)) return next;
  return stepIndex(next) > stepIndex(current) ? next : current;
}

export function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") record[key] = entry;
    else if (typeof entry === "number" && Number.isFinite(entry)) {
      record[key] = String(entry);
    }
  }
  return record;
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

export function asRawRows(value: unknown): RawCatalogRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    return [{ values: asRecord((item as { values?: unknown }).values) }];
  });
}

export function asAxes(value: unknown): AxisDefinition[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const key = (item as { key?: unknown }).key;
    const label = (item as { label?: unknown }).label;
    if (typeof key !== "string" || typeof label !== "string") return [];
    return [{ key, label }];
  });
}

export function asMetafields(value: unknown): MetafieldDefinition[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const key = (item as { key?: unknown }).key;
    const name = (item as { name?: unknown }).name;
    if (typeof key !== "string" || typeof name !== "string") return [];
    return [{ key, name }];
  });
}

export function slugifyAxis(label: string) {
  const key = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return key || "option";
}
