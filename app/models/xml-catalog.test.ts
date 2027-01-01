import { describe, expect, it } from "vitest";
import { buildProductModel } from "./category-presets";
import { mapRawRow, proposeFieldMap } from "./field-map";
import { groupCatalogRows } from "./group-products";
import { parseXmlCatalog } from "./xml-catalog";

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<catalog xmlns:sup="urn:supplier">
  <sup:product id="SKU-1">
    <sup:title>Ribbed Tank</sup:title>
    <sup:vendor>Northwind</sup:vendor>
    <sup:price currency="USD">28.00</sup:price>
    <sup:msrp>32.00</sup:msrp>
    <sup:size>S</sup:size>
    <sup:color>Black</sup:color>
    <sup:style>TANK</sup:style>
    <sup:gtin>111111111111</sup:gtin>
    <sup:longDescription>Soft cotton tank.</sup:longDescription>
    <sup:category>Apparel</sup:category>
    <sup:tags>summer, cotton</sup:tags>
    <sup:imageUrl>https://cdn.example.com/tank-1.jpg</sup:imageUrl>
    <sup:imageUrl>https://cdn.example.com/tank-2.jpg</sup:imageUrl>
  </sup:product>
  <sup:product id="SKU-2">
    <sup:title>Ribbed Tank</sup:title>
    <sup:vendor>Northwind</sup:vendor>
    <sup:price currency="USD">28.00</sup:price>
    <sup:size>M</sup:size>
    <sup:color>Black</sup:color>
    <sup:style>TANK</sup:style>
    <sup:gtin>222222222222</sup:gtin>
  </sup:product>
</catalog>`;

describe("parseXmlCatalog", () => {
  it("flattens repeated XML product nodes and attributes into rows", () => {
    const parsed = parseXmlCatalog(xml);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.values).toMatchObject({
      id: "SKU-1",
      title: "Ribbed Tank",
      price: "28.00",
      currency: "USD",
      msrp: "32.00",
      size: "S",
      color: "Black",
      style: "TANK",
      gtin: "111111111111",
      category: "Apparel",
      tags: "summer, cotton",
    });
    expect(parsed.rows[0]?.values.imageUrl).toBe(
      "https://cdn.example.com/tank-1.jpg|https://cdn.example.com/tank-2.jpg",
    );
  });

  it("maps and groups XML rows with images, description, and options", () => {
    const parsed = parseXmlCatalog(xml);
    const model = buildProductModel({
      category: "clothing",
      enabledAxes: ["size", "color"],
      customAxis: "",
      identifier: "gtin",
    });
    const fieldMap = proposeFieldMap(parsed.sourceKeys, model);
    expect(fieldMap).toMatchObject({
      id: "sku",
      title: "title",
      gtin: "barcode",
      price: "retail",
      msrp: "map",
      style: "parentKey",
      size: "axis:size",
      color: "axis:color",
      longDescription: "descriptionHtml",
      category: "productType",
      tags: "tags",
      imageUrl: "imageUrl",
    });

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
    expect(grouped.products).toHaveLength(1);
    expect(grouped.products[0]?.variants).toHaveLength(2);
    expect(grouped.products[0]?.imageUrls).toEqual([
      "https://cdn.example.com/tank-1.jpg",
      "https://cdn.example.com/tank-2.jpg",
    ]);
    expect(grouped.products[0]?.descriptionHtml).toBe("Soft cotton tank.");
    expect(grouped.products[0]?.productType).toBe("Apparel");
    expect(grouped.products[0]?.tags).toBe("summer, cotton");
  });

  it("reports invalid XML with a readable error", () => {
    const parsed = parseXmlCatalog("<catalog><product></catalog>");
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]).toMatch(/XML is not well formed/i);
  });
});
