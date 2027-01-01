import { describe, expect, it } from "vitest";
import { buildProductModel } from "./category-presets";
import { parseEdifactPricat } from "./edifact";
import { mapRawRow, proposeFieldMap } from "./field-map";

const pricat = [
  "UNA:+.? '",
  "UNB+UNOA:3+SUPPLIER:14+STORE:14+240101:1200+1'",
  "UNH+1+PRICAT:D:96A:UN'",
  "BGM+9+CAT001+9'",
  "NAD+SU+++Acme Pet Supply'",
  "LIN+1++PET-CHK-5:SA'",
  "PIA+1+012345678905:EN'",
  "IMD+F++:::Chicken Dog Food'",
  "FTX+AAA+++Tasty dog food for adult dogs'",
  "PRI+AAA:24.99'",
  "QTY+12:50'",
  "PAC+12'",
  "LIN+2++PET-TRT-3:SA'",
  "PIA+1+012345678912:EN'",
  "IMD+F+08+:::Liver Treats'",
  "PRI+AAA:12.50'",
  "QTY+12:20'",
  "UNT+17+1'",
  "UNZ+1+1'",
].join("\n");

describe("parseEdifactPricat", () => {
  it("reads PRICAT line items, identifiers, descriptions, prices, and quantities", () => {
    const parsed = parseEdifactPricat(pricat);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.values).toMatchObject({
      "LIN.SA": "PET-CHK-5",
      "PIA.EN": "012345678905",
      "IMD.name": "Chicken Dog Food",
      "FTX.description": "Tasty dog food for adult dogs",
      "PRI.net": "24.99",
      "PRI.price": "24.99",
      "QTY.12": "50",
      "PAC.pack": "12",
      "NAD.supplier": "Acme Pet Supply",
    });
    expect(parsed.rows[1]?.values).toMatchObject({
      "LIN.SA": "PET-TRT-3",
      "IMD.name": "Liver Treats",
      "PRI.net": "12.50",
      "QTY.12": "20",
    });
  });

  it("auto-maps PRICAT columns into a pet product model", () => {
    const parsed = parseEdifactPricat(pricat);
    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "gtin",
    });
    const fieldMap = proposeFieldMap(parsed.sourceKeys, model);
    expect(fieldMap["IMD.name"]).toBe("title");
    expect(fieldMap["LIN.SA"]).toBe("sku");
    expect(fieldMap["PIA.EN"]).toBe("barcode");
    expect(fieldMap["PRI.price"]).toBe("retail");
    expect(fieldMap["QTY.12"]).toBe("inventoryQuantity");
    expect(fieldMap["NAD.supplier"]).toBe("vendor");

    const mapped = parsed.rows.flatMap((row) => {
      const result = mapRawRow(
        row,
        fieldMap,
        { priceSource: "retail", markupPercent: null },
        "import",
      );
      return result.row ? [result.row] : [];
    });
    expect(mapped).toHaveLength(2);
    expect(mapped[0]).toMatchObject({
      title: "Chicken Dog Food",
      sku: "PET-CHK-5",
      barcode: "012345678905",
      vendor: "Acme Pet Supply",
      price: "24.99",
      inventoryQuantity: 50,
    });
  });

  it("supports EDIFACT without a UNA service string and decimal commas", () => {
    const parsed = parseEdifactPricat(
      [
        "UNB+UNOA:3+S+R+240101:1200+1'",
        "UNH+1+PRICAT:D:96A:UN'",
        "LIN+1++SKU-1:SA'",
        "IMD+F++:::Product One'",
        "PRI+AAA:12,50'",
        "QTY+21:7'",
      ].join(""),
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0]?.values).toMatchObject({
      "PRI.price": "12.50",
      "QTY.21": "7",
      "IMD.name": "Product One",
    });
  });

  it("reads EDIFACT INVRPT inventory reports", () => {
    const invrpt = [
      "UNA:+.? '",
      "UNB+UNOA:3+SUPPLIER:14+STORE:14+240101:1200+1'",
      "UNH+1+INVRPT:D:96A:UN'",
      "BGM+18+INV001'",
      "NAD+SU+++Acme Supply'",
      "LIN+1++PET-CHK-5:SA'",
      "PIA+1+012345678905:EN'",
      "IMD+F++:::Chicken Dog Food'",
      "QTY+47:120'",
      "QTY+48:5'",
      "PRI+AAA:24.99'",
    ].join("\n");
    const parsed = parseEdifactPricat(invrpt);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.values).toMatchObject({
      "LIN.SA": "PET-CHK-5",
      "PIA.EN": "012345678905",
      "IMD.name": "Chicken Dog Food",
      "QTY.47": "120",
      "QTY.48": "5",
      "PRI.price": "24.99",
    });
  });

  it("rejects non-catalog EDIFACT messages", () => {
    const parsed = parseEdifactPricat(
      "UNB+UNOA:3+S+R+240101:1200+1'UNH+1+INVOIC:D:96A:UN'LIN+1++A:SA'",
    );
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]).toMatch(/PRICAT|INVRPT/);
  });
});
