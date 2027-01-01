import { describe, expect, it } from "vitest";
import { buildProductModel, CATEGORY_PRESETS } from "./category-presets";
import { applyPriceEnding, mapRawRow, proposeFieldMap } from "./field-map";
import { parseJsonCatalog } from "./json-catalog";
import { suppliersForCategory } from "./supplier-presets";

describe("vertical presets", () => {
  it("builds a sports model with size, color, style and sports metafields", () => {
    const model = buildProductModel({
      category: "sports",
      enabledAxes: ["size", "color", "style"],
      customAxis: "",
      identifier: "sku",
    });
    expect(model.axes.map((axis) => axis.key)).toEqual(["size", "color", "style"]);
    expect(model.metafields.map((field) => field.key)).toContain("sport");
    expect(model.metafields.map((field) => field.key)).toContain("skill_level");
    expect(suppliersForCategory("sports")).toEqual(
      expect.arrayContaining(["BSN Sports", "Augusta Sportswear"]),
    );
  });

  it("auto-maps category alias columns to preset targets", () => {
    const model = buildProductModel({
      category: "medical",
      enabledAxes: ["size", "pack_quantity"],
      customAxis: "",
      identifier: "gtin",
    });
    const map = proposeFieldMap(
      ["title", "ndc_code", "sterile", "latex_free", "uom", "case_qty"],
      model,
    );
    expect(map.ndc_code).toBe("metafield:ndc");
    expect(map.sterile).toBe("metafield:sterile");
    expect(map.latex_free).toBe("metafield:latex_free");
    expect(map.uom).toBe("metafield:unit_of_measure");
    expect(map.case_qty).toBe("axis:pack_quantity");
  });

  it("has sample CSV templates for every vertical", () => {
    expect(CATEGORY_PRESETS.pet.sampleCsv.toLowerCase()).toContain("species");
    expect(CATEGORY_PRESETS.medical.sampleCsv.toLowerCase()).toContain("ndc");
    expect(CATEGORY_PRESETS.sports.sampleCsv.toLowerCase()).toContain("sport");
  });
});

describe("pricing and inventory rules", () => {
  it("rounds up to charm endings", () => {
    expect(applyPriceEnding(24.19, "99")).toBeCloseTo(24.99);
    expect(applyPriceEnding(24.99, "99")).toBeCloseTo(24.99);
    expect(applyPriceEnding(25.01, "99")).toBeCloseTo(25.99);
    expect(applyPriceEnding(24.19, "95")).toBeCloseTo(24.95);
    expect(applyPriceEnding(24.01, "whole")).toBe(25);
    expect(applyPriceEnding(24, "whole")).toBe(24);
    expect(applyPriceEnding(24.19, undefined)).toBeCloseTo(24.19);
  });

  it("subtracts the safety stock buffer from imported quantities", () => {
    const result = mapRawRow(
      { values: { title: "Gauze", price: "9.99", qty: "10" } },
      { title: "title", price: "retail", qty: "inventoryQuantity" },
      { priceSource: "retail", markupPercent: null, priceEnding: "99" },
      "import",
      3,
    );
    expect(result.row?.inventoryQuantity).toBe(7);
    expect(result.row?.price).toBe("9.99");

    const clamped = mapRawRow(
      { values: { title: "Gauze", price: "9.99", qty: "2" } },
      { title: "title", price: "retail", qty: "inventoryQuantity" },
      { priceSource: "retail", markupPercent: null },
      "import",
      5,
    );
    expect(clamped.row?.inventoryQuantity).toBe(0);
  });
});

describe("JSON catalog feeds", () => {
  it("parses root arrays and nested product objects", () => {
    const parsed = parseJsonCatalog(
      JSON.stringify({
        products: [
          {
            sku: "PET-1",
            name: "Salmon Pâté",
            price: 24.99,
            attributes: { species: "Cat", flavor: "Salmon" },
            variants: [{ size: "12 oz" }],
          },
        ],
      }),
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.values.sku).toBe("PET-1");
    expect(parsed.rows[0]?.values.species).toBe("Cat");
    expect(parsed.sourceKeys).toContain("species");
    expect(parsed.sourceKeys).toContain("name");
  });
});
