import { describe, expect, it } from "vitest";
import { buildProductSetInput, METAFIELD_NAMESPACE } from "./product-set";

const clothing = {
  title: "Ribbed tank",
  vendor: "Northwind",
  status: "DRAFT" as const,
  axes: [
    { key: "size", label: "Size" },
    { key: "color", label: "Color" },
  ],
  trackInventory: false,
  locationId: null,
  shopifyProductId: null,
  variants: [
    {
      shopifyVariantId: null,
      sku: "TANK-S-BLK",
      barcode: "111",
      price: "28.00",
      compareAtPrice: "32.00",
      inventoryQuantity: 4,
      optionValues: { size: "S", color: "Black" },
      metafields: { material: "Cotton", care: "Wash cold" },
    },
    {
      shopifyVariantId: null,
      sku: "TANK-M-BLK",
      barcode: "222",
      price: "28.00",
      compareAtPrice: null,
      inventoryQuantity: 2,
      optionValues: { size: "M", color: "Black" },
      metafields: { material: "Cotton", care: "Wash cold" },
    },
  ],
};

describe("buildProductSetInput", () => {
  it("builds a draft product with variant options and shared metafields", () => {
    const input = buildProductSetInput(clothing);
    expect(input.status).toBe("DRAFT");
    expect(input.id).toBeUndefined();
    expect(input.productOptions).toEqual([
      { name: "Size", values: [{ name: "S" }, { name: "M" }] },
      { name: "Color", values: [{ name: "Black" }] },
    ]);
    expect(input.variants[0]).toMatchObject({
      sku: "TANK-S-BLK",
      barcode: "111",
      price: "28.00",
      compareAtPrice: "32.00",
      optionValues: [
        { optionName: "Size", name: "S" },
        { optionName: "Color", name: "Black" },
      ],
    });
    expect(input.variants[0]?.inventoryQuantities).toBeUndefined();
    expect(input.metafields).toEqual([
      {
        namespace: METAFIELD_NAMESPACE,
        key: "material",
        type: "single_line_text_field",
        value: "Cotton",
      },
      {
        namespace: METAFIELD_NAMESPACE,
        key: "care",
        type: "single_line_text_field",
        value: "Wash cold",
      },
    ]);
  });

  it("includes inventory when the shop imports quantities", () => {
    const input = buildProductSetInput({
      ...clothing,
      trackInventory: true,
      locationId: "gid://shopify/Location/1",
    });
    expect(input.variants[0]?.inventoryItem).toEqual({ tracked: true });
    expect(input.variants[0]?.inventoryQuantities).toEqual([
      {
        locationId: "gid://shopify/Location/1",
        name: "available",
        quantity: 4,
      },
    ]);
  });

  it("passes existing Shopify ids through for updates", () => {
    const input = buildProductSetInput({
      ...clothing,
      status: "ACTIVE",
      shopifyProductId: "gid://shopify/Product/9",
      variants: [
        {
          ...clothing.variants[0],
          shopifyVariantId: "gid://shopify/ProductVariant/4",
        },
      ],
    });
    expect(input.id).toBe("gid://shopify/Product/9");
    expect(input.status).toBe("ACTIVE");
    expect(input.variants[0]?.id).toBe("gid://shopify/ProductVariant/4");
  });

  it("uses Default Title when a product has a single variant and no axes", () => {
    const input = buildProductSetInput({
      ...clothing,
      axes: [],
      variants: [clothing.variants[0]],
    });
    expect(input.productOptions).toEqual([
      { name: "Title", values: [{ name: "Default Title" }] },
    ]);
    expect(input.variants[0]?.optionValues).toEqual([
      { optionName: "Title", name: "Default Title" },
    ]);
  });
});


describe("buildProductSetInput extras", () => {
  it("attaches multiple image URLs as files and normalizes tags/content", () => {
    const input = buildProductSetInput({
      ...clothing,
      descriptionHtml: "Soft <b>ribbed</b> tank",
      productType: "Tank tops",
      tags: "summer, Cotton, summer",
      imageUrls: [
        "https://cdn.example.com/a.jpg",
        "https://cdn.example.com/b.jpg",
        "https://cdn.example.com/a.jpg",
        "javascript:alert(1)",
      ],
    });
    expect(input.files).toEqual([
      { originalSource: "https://cdn.example.com/a.jpg", contentType: "IMAGE" },
      { originalSource: "https://cdn.example.com/b.jpg", contentType: "IMAGE" },
    ]);
    expect(input.tags).toEqual(["summer", "Cotton"]);
    expect(input.productType).toBe("Tank tops");
    expect(input.descriptionHtml).toBe("Soft <b>ribbed</b> tank");
  });

  it("escapes plain-text descriptions and strips scripts", () => {
    const plain = buildProductSetInput({
      ...clothing,
      descriptionHtml: "Line 1\nLine 2 < 3",
    });
    expect(plain.descriptionHtml).toBe("<p>Line 1<br>Line 2 &lt; 3</p>");

    const unsafe = buildProductSetInput({
      ...clothing,
      descriptionHtml: '<p onclick="steal()">Hi</p><script>alert(1)</script>',
    });
    expect(unsafe.descriptionHtml).toBe("<p>Hi</p>");
  });

  it("omits status on updates so published products keep their state", () => {
    const input = buildProductSetInput({ ...clothing, status: undefined });
    expect(input.status).toBeUndefined();
  });
});
