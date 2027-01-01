import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildProductModel } from "./category-presets";
import { parseCatalog } from "./catalog-parser";
import { mapRawRow, proposeFieldMap } from "./field-map";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("parseCatalog formats", () => {
  it("parses an XLSX workbook uploaded as bytes", () => {
    const bytes = new Uint8Array(readFileSync(join(fixtures, "pet-catalog.xlsx")));
    const parsed = parseCatalog(bytes, "either");
    expect(parsed.errors).toEqual([]);
    expect(parsed.format).toBe("xlsx");
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]?.values).toMatchObject({
      Title: "Chicken Dog Food",
      "Supplier SKU": "PET-1001-5",
      "GTIN / UPC": "012345678905",
      Price: "24.99",
      Inventory: "15",
      "Image URL": "https://example.com/images/dog-food-5lb.jpg",
    });
    // Inline string cells work as well as shared strings.
    expect(parsed.rows[1]?.values.Flavor).toBe("Chicken");
    expect(parsed.rows[2]?.values.Title).toBe("Salmon Cat Pate");

    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "gtin",
    });
    const fieldMap = proposeFieldMap(parsed.sourceKeys, model);
    const mapped = parsed.rows.flatMap((row) => {
      const result = mapRawRow(
        row,
        fieldMap,
        { priceSource: "retail", markupPercent: null },
        "import",
      );
      return result.row ? [result.row] : [];
    });
    expect(mapped).toHaveLength(3);
    expect(mapped[0]?.title).toBe("Chicken Dog Food");
  });

  it("auto-detects EDIFACT PRICAT, X12 888, and JSON Lines", () => {
    const edifact = [
      "UNA:+.? '",
      "UNB+UNOA:3+S+R+240101:1200+1'",
      "UNH+1+PRICAT:D:96A:UN'",
      "LIN+1++SKU-1:SA'",
      "IMD+F++:::Widget'",
      "PRI+AAA:9.99'",
    ].join("\n");
    const edifactParsed = parseCatalog(edifact, "either");
    expect(edifactParsed.format).toBe("edifact");
    expect(edifactParsed.rows).toHaveLength(1);

    const edi888 = "ISA*00*~ST*888*0001~LIN*1*VN*SKU-2~PID*F****Gadget~CTP**RES*4.50~SE*4*0001~";
    const edi888Parsed = parseCatalog(edi888, "either");
    expect(edi888Parsed.format).toBe("edi888");
    expect(edi888Parsed.rows[0]?.values.PID).toBe("Gadget");

    const jsonl = [
      JSON.stringify({ sku: "A-1", title: "Alpha", price: "10.00" }),
      JSON.stringify({ sku: "A-2", title: "Beta", price: "12.50" }),
    ].join("\n");
    const jsonlParsed = parseCatalog(jsonl, "either");
    expect(jsonlParsed.format).toBe("jsonl");
    expect(jsonlParsed.rows).toHaveLength(2);
    expect(jsonlParsed.rows[1]?.values.title).toBe("Beta");
  });

  it("prefers the supplier file type and rejects legacy binary Excel files clearly", () => {
    const csv = "Title,SKU,Price\nHat,HAT-1,15";
    expect(parseCatalog(csv, "csv").format).toBe("csv");
    expect(parseCatalog(csv, "edi832").errors[0]).toMatch(/832/);

    const legacy = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00, 0x00]);
    const parsed = parseCatalog(legacy, "either");
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]).toMatch(/legacy Excel|XLSX/i);
  });
});
