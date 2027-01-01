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

  it("reads ZIP-wrapped CSV and XLSX feeds and Excel 2003 XML", () => {
    const zipCsv = new Uint8Array(readFileSync(join(fixtures, "pet-catalog.zip")));
    const csvParsed = parseCatalog(zipCsv, "either");
    expect(csvParsed.errors).toEqual([]);
    expect(csvParsed.format).toBe("csv");
    expect(csvParsed.rows).toHaveLength(3);
    expect(csvParsed.rows[0]?.values.title).toBe("Chicken Dog Food");

    const zipXlsx = new Uint8Array(
      readFileSync(join(fixtures, "pet-catalog-workbook.zip")),
    );
    const xlsxParsed = parseCatalog(zipXlsx, "either");
    expect(xlsxParsed.errors).toEqual([]);
    expect(xlsxParsed.format).toBe("xlsx");
    expect(xlsxParsed.rows).toHaveLength(3);

    const spreadsheetMl = readFileSync(
      join(fixtures, "pet-catalog-spreadsheetml.xml"),
      "utf8",
    );
    const xmlParsed = parseCatalog(spreadsheetMl, "either");
    expect(xmlParsed.errors).toEqual([]);
    expect(xmlParsed.format).toBe("xlsx");
    expect(xmlParsed.rows).toHaveLength(3);
    expect(xmlParsed.rows[1]?.values).toMatchObject({
      Title: "Chicken Dog Food",
      "Supplier SKU": "PET-1001-15",
      Inventory: "8",
      Flavor: "Chicken",
    });
  });

  it("reads UBL Catalogue and GS1-style XML product records", () => {
    const ubl = `<?xml version="1.0"?>
      <Catalogue xmlns="urn:oasis:names:specification:ubl:schema:xsd:Catalogue-2">
        <CatalogueLine>
          <ID>LINE-1</ID>
          <Item><Name>UBL Test Product</Name><SellerItemIdentification><ID>UBL-SKU-1</ID></SellerItemIdentification></Item>
          <Price><PriceAmount currencyID="USD">19.99</PriceAmount></Price>
        </CatalogueLine>
      </Catalogue>`;
    const ublParsed = parseCatalog(ubl, "either");
    expect(ublParsed.errors).toEqual([]);
    expect(ublParsed.format).toBe("xml");
    expect(ublParsed.rows).toHaveLength(1);
    expect(ublParsed.rows[0]?.values.Name).toBe("UBL Test Product");

    const gs1 = `<?xml version="1.0"?>
      <gdsn:CatalogueItem xmlns:gdsn="urn:gs1:gdsn:catalogue_item:xsd:3">
        <gdsn:TradeItem><gdsn:TradeItemIdentification><gdsn:GTIN>00123456789012</gdsn:GTIN></gdsn:TradeItemIdentification>
        <gdsn:TradeItemDescriptionInformation><gdsn:Description>GS1 Test Item</gdsn:Description></gdsn:TradeItemDescriptionInformation></gdsn:TradeItem>
      </gdsn:CatalogueItem>`;
    const gs1Parsed = parseCatalog(gs1, "either");
    expect(gs1Parsed.errors).toEqual([]);
    expect(gs1Parsed.rows).toHaveLength(1);
    expect(gs1Parsed.rows[0]?.values.Description).toBe("GS1 Test Item");
  });

  it("auto-maps common Shopify CSV export headers", () => {
    const shopifyCsv = [
      "Handle,Title,Body (HTML),Vendor,Type,Tags,Option1 Value,Variant SKU,Variant Barcode,Variant Price,Variant Compare At Price,Cost per item,Variant Inventory Qty,Image Src",
      "dog-food,Chicken Dog Food,<p>Tasty</p>,NorthPaw,Dog Food,\"food,dog\",5 LB,PET-1001-5,012345678905,24.99,29.99,12.50,15,https://example.com/dog.jpg",
      "dog-food,Chicken Dog Food,<p>Tasty</p>,NorthPaw,Dog Food,\"food,dog\",15 LB,PET-1001-15,012345678912,54.99,62.99,28.00,8,https://example.com/dog2.jpg",
    ].join("\n");
    const parsed = parseCatalog(shopifyCsv, "either");
    expect(parsed.format).toBe("csv");
    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "gtin",
    });
    const fieldMap = proposeFieldMap(parsed.sourceKeys, model);
    expect(fieldMap.Handle).toBe("parentKey");
    expect(fieldMap["Variant SKU"]).toBe("sku");
    expect(fieldMap["Variant Barcode"]).toBe("barcode");
    expect(fieldMap["Variant Price"]).toBe("retail");
    expect(fieldMap["Variant Compare At Price"]).toBe("map");
    expect(fieldMap["Cost per item"]).toBe("cost");
    expect(fieldMap["Variant Inventory Qty"]).toBe("inventoryQuantity");
    expect(fieldMap["Image Src"]).toBe("imageUrl");
    expect(fieldMap["Body (HTML)"]).toBe("descriptionHtml");
  });

  it("reads HTML table exports saved as .xls or .html", () => {
    const html = `<html><body><table>
      <tr><th>Product Name</th><th>Item Code</th><th>Retail Price</th><th>Qty Available</th></tr>
      <tr><td>Organic Catnip &amp; Toy</td><td>CAT-301</td><td>$12.99</td><td>42</td></tr>
      <tr><td>Rope Tug Toy</td><td>DOG-402</td><td>$8.50</td><td>17</td></tr>
    </table></body></html>`;
    const parsed = parseCatalog(html, "either");
    expect(parsed.errors).toEqual([]);
    expect(parsed.format).toBe("html");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.values["Product Name"]).toBe("Organic Catnip & Toy");
    expect(parsed.rows[1]?.values["Item Code"]).toBe("DOG-402");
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
