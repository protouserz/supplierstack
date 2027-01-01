import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildProductModel } from "./category-presets";
import { parseEdi832 } from "./edi832";
import { mapRawRow, proposeFieldMap } from "./field-map";
import { groupCatalogRows } from "./group-products";

const edi = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "fixtures/pet-catalog.edi"),
  "utf8",
);

describe("parseEdi832", () => {
  it("reads line items, prices, and the supplier from an 832 catalog", () => {
    const parsed = parseEdi832(edi);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]?.values).toMatchObject({
      "LIN.UP": "012345678905",
      "LIN.VN": "PET-CHK-5",
      "N1.supplier": "Acme Pet Supply",
      PID: "Chicken Dog Food",
      "CTP.RES": "24.99",
      "CTP.INV": "12.50",
      "CTP.MSR": "29.99",
      "PO4.size": "5 LB",
      "REF.PG": "Chicken Dog Food",
      "REF.FLAVOR": "Chicken",
    });
    expect(parsed.rows[2]?.values.PID).toBe("Nail Trim Scissors");
  });

  it("proposes a pet product map and groups styles into products", () => {
    const parsed = parseEdi832(edi);
    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "gtin",
    });
    const fieldMap = proposeFieldMap(parsed.sourceKeys, model);
    expect(fieldMap["PID"]).toBe("title");
    expect(fieldMap["LIN.UP"]).toBe("barcode");
    expect(fieldMap["LIN.VN"]).toBe("sku");
    expect(fieldMap["REF.PG"]).toBe("parentKey");
    expect(fieldMap["PO4.size"]).toBe("axis:size");
    expect(fieldMap["REF.FLAVOR"]).toBe("axis:flavor");
    expect(fieldMap["N1.supplier"]).toBe("vendor");

    const rows = parsed.rows.flatMap((row) => {
      const mapped = mapRawRow(
        row,
        fieldMap,
        { priceSource: "retail", markupPercent: null },
        "catalog_only",
      );
      return mapped.row ? [mapped.row] : [];
    });
    const grouped = groupCatalogRows(rows, "gtin", model.axes);
    expect(grouped.errors).toEqual([]);
    expect(grouped.products).toHaveLength(2);
    const food = grouped.products.find((product) => product.title === "Chicken Dog Food");
    expect(food?.variants).toHaveLength(2);
    expect(food?.variants.map((variant) => variant.optionValues.size).sort()).toEqual([
      "15 LB",
      "5 LB",
    ]);
    expect(food?.vendor).toBe("Acme Pet Supply");
  });
});
