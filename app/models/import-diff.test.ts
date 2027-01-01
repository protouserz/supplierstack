import { describe, expect, it } from "vitest";
import type { ProductDraft } from "./catalog.types";
import { computeImportDiff, type ExistingProductSnapshot } from "./import-diff";

function draft(overrides: Partial<ProductDraft> = {}): ProductDraft {
  return {
    matchKey: "parent:TANK",
    title: "Ribbed Tank",
    vendor: "Northwind",
    descriptionHtml: "<p>Soft cotton</p>",
    productType: "Apparel",
    tags: "cotton, summer",
    imageUrls: ["https://cdn.example.com/a.jpg"],
    variants: [
      {
        matchKey: "111",
        sku: "TANK-S",
        barcode: "111",
        price: "28.00",
        compareAtPrice: "32.00",
        inventoryQuantity: 10,
        optionValues: { size: "S" },
        metafields: {},
      },
    ],
    ...overrides,
  };
}

function existing(
  overrides: Partial<ExistingProductSnapshot> = {},
): ExistingProductSnapshot {
  return {
    matchKey: "parent:TANK",
    title: "Ribbed Tank",
    vendor: "Northwind",
    descriptionHtml: "<p>Soft cotton</p>",
    productType: "Apparel",
    tags: "cotton, summer",
    imageUrls: ["https://cdn.example.com/a.jpg"],
    shopifyProductId: "gid://shopify/Product/1",
    variants: [
      {
        matchKey: "111",
        sku: "TANK-S",
        barcode: "111",
        price: "28.00",
        compareAtPrice: "32.00",
        inventoryQuantity: 10,
        optionValues: { size: "S" },
        metafields: {},
      },
    ],
    ...overrides,
  };
}

describe("computeImportDiff", () => {
  it("classifies new, unchanged, and updated products", () => {
    const untouched = computeImportDiff([draft()], [existing()], { syncMode: "full" });
    expect(untouched.diffs[0]?.action).toBe("unchanged");
    expect(untouched.counts.unchanged).toBe(1);

    const created = computeImportDiff([draft()], [], { syncMode: "full" });
    expect(created.diffs[0]?.action).toBe("create");
    expect(created.counts.create).toBe(1);

    const changed = draft({
      variants: [
        {
          ...draft().variants[0],
          price: "26.00",
          inventoryQuantity: 4,
        },
      ],
    });
    const updated = computeImportDiff([changed], [existing()], { syncMode: "full" });
    expect(updated.diffs[0]?.action).toBe("update");
    expect(updated.diffs[0]?.changes.join(" ")).toMatch(/Price TANK-S/i);
    expect(updated.diffs[0]?.changes.join(" ")).toMatch(/Stock TANK-S/i);
  });

  it("keeps merchant content untouched in prices & stock mode", () => {
    const feed = draft({
      title: "Supplier title",
      descriptionHtml: "<p>Supplier copy</p>",
      imageUrls: ["https://cdn.example.com/new.jpg"],
      variants: [{ ...draft().variants[0], price: "27.00" }],
    });
    const diff = computeImportDiff([feed], [existing()], {
      syncMode: "price_inventory",
    });
    expect(diff.diffs[0]?.action).toBe("update");
    expect(diff.diffs[0]?.changes).toEqual([
      "Price TANK-S: 28.00 → 27.00 (-4%)",
    ]);
    expect(diff.diffs[0]?.warnings.join(" ")).toMatch(/title, description, images/i);
  });

  it("skips linked products in create-only mode", () => {
    const diff = computeImportDiff(
      [draft({ variants: [{ ...draft().variants[0], price: "99.00" }] })],
      [existing()],
      { syncMode: "create_only" },
    );
    expect(diff.diffs[0]?.action).toBe("skip");
    expect(diff.counts.skip).toBe(1);
  });

  it("flags dangerous price drops, jumps, and zeroed stock", () => {
    const risky = draft({
      variants: [
        {
          ...draft().variants[0],
          price: "5.00",
          compareAtPrice: null,
          inventoryQuantity: 0,
        },
      ],
    });
    const diff = computeImportDiff([risky], [existing()], {
      syncMode: "full",
      safety: { minRatio: 0.5, maxChange: 0.8, maxZeroStock: 0.5 },
    });
    expect(diff.flags.join(" ")).toMatch(/price drops/i);
    expect(diff.flags.join(" ")).toMatch(/zero stock/i);
  });

  it("warns about duplicate SKUs across products", () => {
    const second = draft({
      matchKey: "parent:OTHER",
      title: "Other product",
      variants: [{ ...draft().variants[0], barcode: "999" }],
    });
    const diff = computeImportDiff([draft(), second], [], { syncMode: "full" });
    expect(diff.warnings.join(" ")).toMatch(/TANK-S.*shared by more than one product/i);
  });
});
