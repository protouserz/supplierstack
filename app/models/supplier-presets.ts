import type { Category } from "./catalog.types";

export const DEFAULT_MARKUP_PERCENT = 25;
export const OTHER_SUPPLIER = "other";

const COMMON_SUPPLIERS: Record<Category, readonly string[]> = {
  pet: [
    "Phillips Pet Food & Supplies",
    "Animal Supply Company",
    "Pet Food Experts",
    "PetEdge",
    "Central Garden & Pet",
  ],
  medical: [
    "McKesson",
    "Cardinal Health",
    "Medline",
    "Henry Schein",
    "Owens & Minor",
  ],
  sports: [
    "BSN Sports",
    "Augusta Sportswear",
    "Champro",
    "SanMar",
    "Franklin Sports",
  ],
  clothing: [
    "FashionGo",
    "LA Showroom",
    "JOOR",
    "CC Wholesale Clothing",
    "Faire",
  ],
  general: ["Faire", "Uline", "Grainger", "Ingram Micro", "Essendant"],
};

export function suppliersForCategory(category: Category | null) {
  return COMMON_SUPPLIERS[category ?? "general"];
}

export function defaultSupplierName(category: Category | null) {
  return suppliersForCategory(category)[0];
}

export function resolveSupplierChoice(category: Category | null, savedName: string) {
  const options = suppliersForCategory(category);
  if (options.includes(savedName)) {
    return { choice: savedName, customName: "" };
  }
  if (savedName && !knownSupplierName(savedName)) {
    return { choice: OTHER_SUPPLIER, customName: savedName };
  }
  return { choice: defaultSupplierName(category), customName: "" };
}

export function supplierNameFromChoice(
  category: Category | null,
  choice: string,
  customName: string,
) {
  if (choice === OTHER_SUPPLIER) return customName.trim();
  if (suppliersForCategory(category).includes(choice)) return choice;
  return "";
}

function knownSupplierName(name: string) {
  return Object.values(COMMON_SUPPLIERS).some((names) => names.includes(name));
}
