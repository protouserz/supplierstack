import {
  type AxisDefinition,
  type Category,
  type Identifier,
  type MetafieldDefinition,
  type ProductModelDefinition,
  slugifyAxis,
} from "./catalog.types";

export type CategoryPreset = {
  label: string;
  description: string;
  axes: AxisDefinition[];
  metafields: MetafieldDefinition[];
};

export const CATEGORY_PRESETS: Record<Category, CategoryPreset> = {
  pet: {
    label: "Pet products",
    description: "Food, treats, toys, and supplies sold by size and flavor.",
    axes: [
      { key: "size", label: "Size" },
      { key: "flavor", label: "Flavor" },
    ],
    metafields: [
      { key: "species", name: "Species" },
      { key: "life_stage", name: "Life stage" },
    ],
  },
  medical: {
    label: "Medical supplies",
    description: "Supplies sold by size and pack quantity.",
    axes: [
      { key: "size", label: "Size" },
      { key: "pack_quantity", label: "Pack quantity" },
    ],
    metafields: [
      { key: "unit_of_measure", name: "Unit of measure" },
      { key: "sterile", name: "Sterile" },
    ],
  },
  clothing: {
    label: "Women's clothing",
    description: "Apparel sold by size and color.",
    axes: [
      { key: "size", label: "Size" },
      { key: "color", label: "Color" },
    ],
    metafields: [
      { key: "material", name: "Material" },
      { key: "care", name: "Care" },
    ],
  },
  general: {
    label: "General merchandise",
    description: "A single SKU per product, or one custom variant axis.",
    axes: [],
    metafields: [],
  },
};

const IDENTIFIER_FIELDS: Record<Identifier, string[]> = {
  gtin: ["GTIN / UPC"],
  sku: ["Supplier SKU"],
  both: ["GTIN / UPC", "Supplier SKU"],
};

export function buildProductModel(input: {
  category: Category;
  enabledAxes: string[];
  customAxis: string;
  identifier: Identifier;
}): ProductModelDefinition {
  const preset = CATEGORY_PRESETS[input.category];
  const axes =
    input.category === "general"
      ? customAxisAxes(input.customAxis)
      : preset.axes.filter((axis) => input.enabledAxes.includes(axis.key));

  return {
    category: input.category,
    axes,
    requiredFields: [
      "Title",
      "Price",
      ...IDENTIFIER_FIELDS[input.identifier],
      ...axes.map((axis) => axis.label),
    ],
    metafields: preset.metafields,
  };
}

function customAxisAxes(customAxis: string): AxisDefinition[] {
  const label = customAxis.trim();
  if (!label) return [];
  return [{ key: slugifyAxis(label), label }];
}

export function mapTargetOptions(model: ProductModelDefinition) {
  return [
    { value: "title", label: "Title" },
    { value: "vendor", label: "Vendor" },
    { value: "sku", label: "Supplier SKU" },
    { value: "barcode", label: "GTIN / UPC" },
    { value: "retail", label: "Retail price" },
    { value: "cost", label: "Cost" },
    { value: "map", label: "MAP / MSRP" },
    { value: "inventoryQuantity", label: "Inventory quantity" },
    { value: "parentKey", label: "Parent / style" },
    { value: "descriptionHtml", label: "Description (HTML or text)" },
    { value: "productType", label: "Product type / category" },
    { value: "tags", label: "Tags (comma separated)" },
    { value: "imageUrl", label: "Image URL (map multiple columns)" },
    ...model.axes.map((axis) => ({
      value: `axis:${axis.key}`,
      label: `Variant: ${axis.label}`,
    })),
    ...model.metafields.map((metafield) => ({
      value: `metafield:${metafield.key}`,
      label: metafield.name,
    })),
  ];
}
