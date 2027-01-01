import { describe, expect, it } from "vitest";
import { buildProductModel, CATEGORY_PRESETS } from "./category-presets";

describe("category presets", () => {
  it("builds a pet model with size, flavor, and species fields", () => {
    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "gtin",
    });
    expect(model.axes.map((axis) => axis.key)).toEqual(["size", "flavor"]);
    expect(model.metafields.map((field) => field.key)).toEqual([
      "species",
      "life_stage",
      "breed_size",
      "food_form",
    ]);
    expect(model.requiredFields).toEqual([
      "Title",
      "Price",
      "GTIN / UPC",
      "Size",
      "Flavor",
    ]);
  });

  it("lets a merchant turn off a preset axis", () => {
    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size"],
      customAxis: "",
      identifier: "sku",
    });
    expect(model.axes).toEqual([{ key: "size", label: "Size" }]);
    expect(model.requiredFields).toContain("Supplier SKU");
    expect(model.requiredFields).not.toContain("Flavor");
  });

  it("uses pack quantity for medical supplies", () => {
    const model = buildProductModel({
      category: "medical",
      enabledAxes: CATEGORY_PRESETS.medical.axes.map((axis) => axis.key),
      customAxis: "",
      identifier: "both",
    });
    expect(model.axes.map((axis) => axis.label)).toEqual([
      "Size",
      "Pack quantity",
    ]);
    expect(model.metafields.map((field) => field.name)).toEqual([
      "Unit of measure",
      "Sterile",
      "NDC",
      "Latex-free",
    ]);
    expect(model.requiredFields).toEqual([
      "Title",
      "Price",
      "GTIN / UPC",
      "Supplier SKU",
      "Size",
      "Pack quantity",
    ]);
  });

  it("uses size and color for clothing", () => {
    const model = buildProductModel({
      category: "clothing",
      enabledAxes: ["size", "color"],
      customAxis: "",
      identifier: "gtin",
    });
    expect(model.axes.map((axis) => axis.key)).toEqual(["size", "color"]);
    expect(model.metafields.map((field) => field.key)).toEqual([
      "material",
      "care",
    ]);
  });

  it("adds one custom axis for general merchandise", () => {
    const withAxis = buildProductModel({
      category: "general",
      enabledAxes: [],
      customAxis: "Pack Size",
      identifier: "sku",
    });
    expect(withAxis.axes).toEqual([{ key: "pack_size", label: "Pack Size" }]);
    expect(withAxis.metafields).toEqual([]);

    const plain = buildProductModel({
      category: "general",
      enabledAxes: [],
      customAxis: "  ",
      identifier: "sku",
    });
    expect(plain.axes).toEqual([]);
  });
});
