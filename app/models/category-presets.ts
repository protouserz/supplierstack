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
  /** Extra source-column aliases (beyond the key/label) for automatic mapping. */
  aliases: Record<string, string[]>;
  /** Starter CSV that maps cleanly onto this preset's product model. */
  sampleCsv: string;
  templateFileName: string;
};

const PET_CSV = `Style,Title,Supplier SKU,GTIN / UPC,Brand,Price,Cost,MAP,Inventory,Size,Flavor,Species,Life stage,Breed size,Food form,Image URL 1
PET-1001,Chicken & Rice Dry Dog Food,PET-1001-5LB,850000100010,NorthPaw,29.99,18.50,34.99,42,5 lb,Chicken,Dog,Adult,Large,Kibble,https://example.com/images/dog-food-5lb.jpg
PET-1001,Chicken & Rice Dry Dog Food,PET-1001-12LB,850000100011,NorthPaw,54.99,33.00,59.99,27,12 lb,Chicken,Dog,Adult,Large,Kibble,https://example.com/images/dog-food-12lb.jpg
PET-2002,Salmon Pâté Wet Cat Food,PET-2002-CASE,850000200020,NorthPaw,34.99,21.00,39.99,15,12 pack,Salmon,Cat,All ages,Medium,Pâté,https://example.com/images/cat-food-case.jpg
PET-2003,Peanut Butter Chew Treats,PET-2003-6CT,850000300030,NorthPaw,12.99,7.25,15.99,80,6 count,Peanut Butter,Dog,Adult,All sizes,Treat,https://example.com/images/dog-treats.jpg`;

const MEDICAL_CSV = `Style,Title,Supplier SKU,GTIN / UPC,Brand,Price,Cost,MAP,Inventory,Size,Pack quantity,Unit of measure,Sterile,NDC,Latex-free,Image URL 1
MED-1001,Sterile Gauze Sponges,MED-1001-2X2,850001000010,MediCore,14.99,8.40,17.99,120,2 x 2 in,100 per box,Box,Yes,50999-100-01,Yes,https://example.com/images/gauze-2x2.jpg
MED-1001,Sterile Gauze Sponges,MED-1001-4X4,850001000011,MediCore,21.99,12.75,24.99,64,4 x 4 in,100 per box,Box,Yes,50999-100-04,Yes,https://example.com/images/gauze-4x4.jpg
MED-2002,Nitrile Exam Gloves,MED-2002-M,850002000020,MediCore,18.99,10.50,22.99,210,Medium,200 per case,Case,No,50999-200-01,Yes,https://example.com/images/gloves-medium.jpg
MED-2002,Nitrile Exam Gloves,MED-2002-L,850002000021,MediCore,18.99,10.50,22.99,185,Large,200 per case,Case,No,50999-200-02,Yes,https://example.com/images/gloves-large.jpg`;

const SPORTS_CSV = `Style,Title,Supplier SKU,GTIN / UPC,Brand,Price,Cost,MAP,Inventory,Size,Color,Style,Sport,Skill level,Material,Weight,Image URL 1
SPT-1001,Pro Match Soccer Ball,SPT-1001-4,850003000010,PeakSport,39.99,24.00,44.99,75,Size 4,White,Match,Football,Intermediate,Synthetic leather,430 g,https://example.com/images/soccer-ball-4.jpg
SPT-1001,Pro Match Soccer Ball,SPT-1001-5,850003000011,PeakSport,42.99,26.00,47.99,90,Size 5,White,Match,Football,Advanced,Synthetic leather,450 g,https://example.com/images/soccer-ball-5.jpg
SPT-2002,Performance Training Gloves,SPT-2002-M,850004000020,PeakSport,27.99,15.00,32.99,48,Medium,Black,Training,Boxing,Beginner,Neoprene,180 g,https://example.com/images/training-gloves-m.jpg
SPT-2002,Performance Training Gloves,SPT-2002-L,850004000021,PeakSport,27.99,15.00,32.99,39,Large,Black,Training,Boxing,Beginner,Neoprene,195 g,https://example.com/images/training-gloves-l.jpg`;

const CLOTHING_CSV = `Style,Title,Supplier SKU,GTIN / UPC,Brand,Price,Cost,MAP,Inventory,Size,Color,Material,Care,Image URL 1
APP-1001,Relaxed Linen Shirt,APP-1001-S,850005000010,Studio Loom,54.00,27.00,59.00,20,Small,Sand,100% linen,Machine wash cold,https://example.com/images/linen-shirt-s.jpg
APP-1001,Relaxed Linen Shirt,APP-1001-M,850005000011,Studio Loom,54.00,27.00,59.00,25,Medium,Sand,100% linen,Machine wash cold,https://example.com/images/linen-shirt-m.jpg`;

const GENERAL_CSV = `Title,Supplier SKU,GTIN / UPC,Brand,Price,Cost,MAP,Inventory,Product type,Tags,Description,Image URL 1
Everyday Storage Tote,GEN-1001,850006000010,Home Basics,24.99,13.00,29.99,60,Home,storage tote,Reinforced cotton storage tote with handles.,https://example.com/images/storage-tote.jpg`;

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
      { key: "breed_size", name: "Breed size" },
      { key: "food_form", name: "Food form" },
    ],
    aliases: {
      "axis:size": [
        "size",
        "bag size",
        "package size",
        "net weight",
        "unit size",
        "size name",
        "weight",
      ],
      "axis:flavor": [
        "flavor",
        "flavour",
        "variety",
        "recipe",
        "protein",
        "flavor name",
        "flavour name",
      ],
      "metafield:species": ["species", "animal", "pet type", "animal type", "for pets"],
      "metafield:life_stage": [
        "life stage",
        "life-stage",
        "age group",
        "age range",
        "life stage name",
      ],
      "metafield:breed_size": ["breed size", "dog size", "cat size", "breed", "size category"],
      "metafield:food_form": ["food form", "form", "texture", "kibble", "food type"],
    },
    sampleCsv: PET_CSV,
    templateFileName: "supplierstack-pet-products-template.csv",
  },
  medical: {
    label: "Medical supplies",
    description: "Clinical supplies sold by size, pack quantity, and compliance attributes.",
    axes: [
      { key: "size", label: "Size" },
      { key: "pack_quantity", label: "Pack quantity" },
    ],
    metafields: [
      { key: "unit_of_measure", name: "Unit of measure" },
      { key: "sterile", name: "Sterile" },
      { key: "ndc", name: "NDC" },
      { key: "latex_free", name: "Latex-free" },
    ],
    aliases: {
      "axis:size": ["size", "dimensions", "size dimensions", "size name"],
      "axis:pack_quantity": [
        "pack quantity",
        "pack",
        "pack size",
        "pack qty",
        "case quantity",
        "case qty",
        "count per pack",
        "units per pack",
      ],
      "metafield:unit_of_measure": [
        "unit of measure",
        "uom",
        "unit",
        "unit type",
        "measure",
        "selling unit",
      ],
      "metafield:sterile": ["sterile", "sterility", "sterile non sterile", "sterile yes no"],
      "metafield:ndc": [
        "ndc",
        "ndc code",
        "ndc number",
        "national drug code",
        "product ndc",
      ],
      "metafield:latex_free": ["latex free", "latex-free", "latex", "latex free latex"],
    },
    sampleCsv: MEDICAL_CSV,
    templateFileName: "supplierstack-medical-supplies-template.csv",
  },
  sports: {
    label: "Sports equipment",
    description: "Team gear, fitness, and outdoor equipment sold by size, color, and style.",
    axes: [
      { key: "size", label: "Size" },
      { key: "color", label: "Color" },
      { key: "style", label: "Style" },
    ],
    metafields: [
      { key: "sport", name: "Sport" },
      { key: "skill_level", name: "Skill level" },
      { key: "material", name: "Material" },
      { key: "weight", name: "Weight" },
    ],
    aliases: {
      "axis:size": ["size", "size name", "age size", "fit"],
      "axis:color": ["color", "colour", "color name", "colour name", "team color"],
      "axis:style": ["style", "model", "style name", "variant", "series"],
      "metafield:sport": ["sport", "sport discipline", "discipline", "activity", "league"],
      "metafield:skill_level": ["skill level", "level", "ability", "experience", "player level"],
      "metafield:material": ["material", "construction", "fabric", "cover material"],
      "metafield:weight": ["weight", "weight kg", "item weight", "product weight", "shipping weight"],
    },
    sampleCsv: SPORTS_CSV,
    templateFileName: "supplierstack-sports-equipment-template.csv",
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
    aliases: {
      "axis:size": ["size", "size name", "fit"],
      "axis:color": ["color", "colour", "color name", "colour name"],
      "metafield:material": ["material", "fabric", "composition"],
      "metafield:care": ["care", "care instructions", "wash care", "washing"],
    },
    sampleCsv: CLOTHING_CSV,
    templateFileName: "supplierstack-clothing-template.csv",
  },
  general: {
    label: "General merchandise",
    description: "A single SKU per product, or one custom variant axis.",
    axes: [],
    metafields: [],
    aliases: {},
    sampleCsv: GENERAL_CSV,
    templateFileName: "supplierstack-general-template.csv",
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

/** Extra column aliases configured for a category preset. */
export function categoryAliases(category: Category): Record<string, string[]> {
  return CATEGORY_PRESETS[category]?.aliases ?? {};
}

/** Sample CSV content for a category, or null for an unknown category. */
export function sampleCsvForCategory(category: string): string | null {
  return isCategoryKey(category) ? CATEGORY_PRESETS[category].sampleCsv : null;
}

function isCategoryKey(value: string): value is Category {
  return Object.prototype.hasOwnProperty.call(CATEGORY_PRESETS, value);
}
