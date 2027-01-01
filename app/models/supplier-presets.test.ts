import { describe, expect, it } from "vitest";
import {
  DEFAULT_MARKUP_PERCENT,
  defaultSupplierName,
  resolveSupplierChoice,
  supplierNameFromChoice,
  suppliersForCategory,
} from "./supplier-presets";

describe("supplier presets", () => {
  it("defaults markup to 25 percent", () => {
    expect(DEFAULT_MARKUP_PERCENT).toBe(25);
  });

  it("picks the most common supplier for each category", () => {
    expect(defaultSupplierName("pet")).toBe("Phillips Pet Food & Supplies");
    expect(defaultSupplierName("medical")).toBe("McKesson");
    expect(defaultSupplierName("clothing")).toBe("FashionGo");
    expect(defaultSupplierName("general")).toBe("Faire");
    expect(defaultSupplierName(null)).toBe("Faire");
  });

  it("keeps a custom supplier and swaps category presets", () => {
    expect(resolveSupplierChoice("pet", "")).toEqual({
      choice: "Phillips Pet Food & Supplies",
      customName: "",
    });
    expect(resolveSupplierChoice("medical", "Phillips Pet Food & Supplies")).toEqual({
      choice: "McKesson",
      customName: "",
    });
    expect(resolveSupplierChoice("pet", "Neighborhood Feed")).toEqual({
      choice: "other",
      customName: "Neighborhood Feed",
    });
    expect(suppliersForCategory("medical")).toContain("Henry Schein");
  });

  it("reads the posted supplier choice", () => {
    expect(supplierNameFromChoice("pet", "PetEdge", "")).toBe("PetEdge");
    expect(supplierNameFromChoice("pet", "other", " Local Mill ")).toBe("Local Mill");
    expect(supplierNameFromChoice("pet", "McKesson", "")).toBe("");
  });
});
