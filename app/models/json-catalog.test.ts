import { describe, expect, it } from "vitest";
import { mapRawRow, proposeFieldMap } from "./field-map";
import { parseJsonCatalog } from "./json-catalog";
import { buildProductModel } from "./category-presets";
import { groupCatalogRows } from "./group-products";

const shopifyStyleFeed = {
  products: [
    {
      id: 7837022453873,
      title: "Farmstead Duck Ancient Grains Dog Kibble",
      handle: "farmstead-duck-dog-kibble",
      body_html: "<p>Complete & balanced dog food.</p>",
      vendor: "Open Farm",
      product_type: "Dog Food",
      tags: [
        "_badge::new",
        "category::Dry Dog Food",
        "store_category::Dog Food",
        "_lifestage::adult",
      ],
      options: [{ name: "Size", position: 1, values: ["4 lb", "22 lb"] }],
      images: [
        { id: 1, src: "https://cdn.example.com/duck-1.jpg", position: 1 },
        { id: 2, src: "https://cdn.example.com/duck-2.jpg", position: 2 },
      ],
      variants: [
        {
          id: 101,
          title: "4 lb",
          option1: "4 lb",
          option2: null,
          option3: null,
          sku: "12110",
          price: "29.99",
          compare_at_price: null,
          available: true,
          grams: 1814,
        },
        {
          id: 102,
          title: "22 lb",
          option1: "22 lb",
          option2: null,
          option3: null,
          sku: "12111",
          price: "89.99",
          compare_at_price: "99.99",
          available: true,
          grams: 9979,
        },
      ],
    },
  ],
};

describe("JSON supplier feeds with nested variants", () => {
  it("expands one row per variant and keeps product columns and images", () => {
    const parsed = parseJsonCatalog(JSON.stringify(shopifyStyleFeed));
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);

    const [first, second] = parsed.rows.map((row) => row.values);
    expect(first?.title).toBe("Farmstead Duck Ancient Grains Dog Kibble");
    expect(first?.vendor).toBe("Open Farm");
    expect(first?.sku).toBe("12110");
    expect(first?.Size).toBe("4 lb");
    expect(first?.price).toBe("29.99");
    expect(first?.image_1).toBe("https://cdn.example.com/duck-1.jpg");
    expect(first?.image_2).toBe("https://cdn.example.com/duck-2.jpg");
    expect(second?.sku).toBe("12111");
    expect(second?.Size).toBe("22 lb");
    expect(second?.["compare at price"]).toBe("99.99");

    // Internal "_"-prefixed tags are stripped, public tags are kept.
    expect(first?.tags).toBe("category::Dry Dog Food,store_category::Dog Food");
    // Internal Shopify ids are not exposed as importable columns.
    expect(parsed.sourceKeys).not.toContain("id");
    expect(parsed.sourceKeys).not.toContain("handle");
  });

  it("auto-maps a real storefront JSON feed into the pet model", () => {
    const parsed = parseJsonCatalog(JSON.stringify(shopifyStyleFeed));
    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "both",
    });
    const map = proposeFieldMap(parsed.sourceKeys, model);
    expect(map.title).toBe("title");
    expect(map.sku).toBe("sku");
    expect(map.price).toBe("retail");
    expect(map.Size).toBe("axis:size");
    expect(map["compare at price"]).toBe("map");
    expect(map.body_html).toBe("descriptionHtml");
    expect(map.vendor).toBe("vendor");
    expect(map.product_type).toBe("productType");
    expect(map.tags).toBe("tags");
    expect(map.image_1).toBe("imageUrl");
    expect(map.image_2).toBe("imageUrl");
    expect(map.parent).toBe("parentKey");
  });

  it("groups variant rows of one product into a single product with its variants", () => {
    const parsed = parseJsonCatalog(JSON.stringify(shopifyStyleFeed));
    const model = buildProductModel({
      category: "pet",
      enabledAxes: ["size", "flavor"],
      customAxis: "",
      identifier: "both",
    });
    const map = proposeFieldMap(parsed.sourceKeys, model);
    const rows = parsed.rows
      .map((row) =>
        mapRawRow(
          row,
          map,
          { priceSource: "retail", markupPercent: null, priceEnding: "none" },
          "import",
          0,
        ),
      )
      .flatMap((result) => (result.row ? [result.row] : []));
    const grouped = groupCatalogRows(rows, "both", model.axes);
    expect(grouped.errors).toEqual([]);
    expect(grouped.products).toHaveLength(1);
    expect(grouped.products[0]?.variants.map((variant) => variant.sku)).toEqual([
      "12110",
      "12111",
    ]);
    expect(
      grouped.products[0]?.variants.map((variant) => variant.optionValues.size),
    ).toEqual(["4 lb", "22 lb"]);
    expect(grouped.products[0]?.vendor).toBe("Open Farm");
    expect(grouped.products[0]?.imageUrls).toHaveLength(2);
  });

  it("still parses flat nested product objects without a variants array", () => {
    const parsed = parseJsonCatalog(
      JSON.stringify({
        products: [
          {
            sku: "PET-9",
            name: "Salmon Pâté",
            price: 24.99,
            attributes: { species: "Cat" },
            images: [{ src: "https://cdn.example.com/pate.jpg" }],
          },
        ],
      }),
    );
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.values.species).toBe("Cat");
    expect(parsed.rows[0]?.values.image_1).toBe("https://cdn.example.com/pate.jpg");
  });
});
