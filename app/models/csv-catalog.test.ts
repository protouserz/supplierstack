import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildProductModel } from "./category-presets";
import { detectCsvDelimiter, parseCsvCatalog } from "./csv-catalog";
import { mapRawRow, proposeFieldMap } from "./field-map";
import { groupCatalogRows } from "./group-products";

const csv = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "fixtures/pet-catalog.csv"),
  "utf8",
);

describe("parseCsvCatalog", () => {
  it("maps spreadsheet columns onto the pet model", () => {
    const parsed = parseCsvCatalog(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(3);

    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "both",
    });
    const fieldMap = proposeFieldMap(parsed.sourceKeys, model);
    expect(fieldMap).toMatchObject({
      title: "title",
      supplier_sku: "sku",
      upc: "barcode",
      retail: "retail",
      cost: "cost",
      msrp: "map",
      style: "parentKey",
      size: "axis:size",
      flavor: "axis:flavor",
      quantity: "inventoryQuantity",
      species: "metafield:species",
      life_stage: "metafield:life_stage",
    });

    const retail = mapRawRow(
      parsed.rows[0],
      fieldMap,
      { priceSource: "retail", markupPercent: null },
      "import",
    );
    expect(retail.row).toMatchObject({
      price: "24.99",
      compareAtPrice: "29.99",
      inventoryQuantity: 40,
      parentKey: "Chicken Dog Food",
      metafields: { species: "Dog", life_stage: "Adult" },
    });

    const markedUp = mapRawRow(
      parsed.rows[0],
      fieldMap,
      { priceSource: "cost_plus", markupPercent: 100 },
      "catalog_only",
    );
    expect(markedUp.row?.price).toBe("25.00");
    // Compare-at below the selling price is cleared so Shopify never shows a false discount.
    expect(markedUp.row?.compareAtPrice).toBeNull();
    expect(markedUp.row?.inventoryQuantity).toBeNull();

    const rows = parsed.rows.flatMap((row) => {
      const mapped = mapRawRow(
        row,
        fieldMap,
        { priceSource: "map", markupPercent: null },
        "import",
      );
      return mapped.row ? [mapped.row] : [];
    });
    const grouped = groupCatalogRows(rows, "both", model.axes);
    expect(grouped.products).toHaveLength(2);
    expect(grouped.products[0]?.variants[0]?.price).toBe("29.99");
    expect(grouped.products[1]?.title).toBe("Nail Trim Scissors");
    expect(grouped.products[1]?.variants).toHaveLength(1);
  });
});


describe("parseCsvCatalog formats", () => {
  it("auto-detects semicolon, tab, and pipe delimiters", () => {
    expect(detectCsvDelimiter("sku;title;price\nA;Hat;10")).toBe(";");
    expect(detectCsvDelimiter("sku\ttitle\tprice\nA\tHat\t10")).toBe("\t");
    expect(detectCsvDelimiter("sku|title|price\nA|Hat|10")).toBe("|");

    const parsed = parseCsvCatalog("sku;title;price\nA;Hat;10\nB;Cap;12");
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[1]?.values).toEqual({ sku: "B", title: "Cap", price: "12" });
  });

  it("handles BOM, quoted multiline descriptions, and multiple image columns", () => {
    const csv = [
      '\uFEFFsku,title,price,image_1,image_2,description',
      'A-1,Pan,$24.99,https://cdn.example.com/1.jpg,https://cdn.example.com/2.jpg,"Line one',
      'line two"',
    ].join("\n");
    const parsed = parseCsvCatalog(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0]?.values.description).toBe("Line one\nline two");
    expect(parsed.sourceKeys).toContain("image_2");

    const model = buildProductModel({
      category: "general",
      enabledAxes: [],
      customAxis: "",
      identifier: "sku",
    });
    const map = proposeFieldMap(parsed.sourceKeys, model);
    expect(map.image_1).toBe("imageUrl");
    expect(map.image_2).toBe("imageUrl");
    expect(map.description).toBe("descriptionHtml");

    const mapped = mapRawRow(
      parsed.rows[0],
      map,
      { priceSource: "retail", markupPercent: null },
      "import",
    );
    expect(mapped.row?.price).toBe("24.99");
    expect(mapped.row?.imageUrls).toEqual([
      "https://cdn.example.com/1.jpg",
      "https://cdn.example.com/2.jpg",
    ]);
    expect(mapped.row?.descriptionHtml).toContain("Line one");
  });
});
