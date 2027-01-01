import { describe, expect, it } from "vitest";
import type { CanonicalRow } from "./catalog.types";
import { groupCatalogRows } from "./group-products";

const axes = [
  { key: "size", label: "Size" },
  { key: "color", label: "Color" },
];

function row(overrides: Partial<CanonicalRow>): CanonicalRow {
  return {
    title: "Tee",
    vendor: "Northwind",
    sku: "TEE-1",
    barcode: "111",
    price: "20.00",
    compareAtPrice: null,
    inventoryQuantity: null,
    parentKey: "",
    options: {},
    metafields: {},
    ...overrides,
  };
}

describe("groupCatalogRows", () => {
  it("groups rows that share a parent into one product", () => {
    const grouped = groupCatalogRows(
      [
        row({
          sku: "TEE-S",
          barcode: "111",
          parentKey: "TEE",
          options: { size: "S", color: "Black" },
        }),
        row({
          sku: "TEE-M",
          barcode: "222",
          parentKey: "TEE",
          options: { size: "M", color: "Black" },
        }),
      ],
      "gtin",
      axes,
    );
    expect(grouped.errors).toEqual([]);
    expect(grouped.products).toHaveLength(1);
    expect(grouped.products[0]?.variants.map((variant) => variant.matchKey)).toEqual([
      "111",
      "222",
    ]);
  });

  it("keeps rows without a parent as separate products", () => {
    const grouped = groupCatalogRows(
      [
        row({ title: "Tee", barcode: "111", sku: "A" }),
        row({ title: "Hat", barcode: "222", sku: "B" }),
      ],
      "sku",
      [],
    );
    expect(grouped.products.map((product) => product.matchKey)).toEqual([
      "item:A",
      "item:B",
    ]);
  });

  it("reports a row that is missing the chosen identifier", () => {
    const grouped = groupCatalogRows(
      [row({ title: "Mystery", barcode: "", sku: "", parentKey: "" })],
      "gtin",
      axes,
    );
    expect(grouped.products).toEqual([]);
    expect(grouped.errors).toEqual(["No GTIN for Mystery."]);
  });
});
