import type { ProductDraft } from "../models/catalog.types";
import type { DiffAction, ProductDiff } from "../models/import-diff";

export function PreviewTable({
  products,
  diffs,
}: {
  products: ProductDraft[];
  diffs?: ProductDiff[];
}) {
  const rows = products.slice(0, 25);
  if (rows.length === 0) {
    return <s-paragraph>No products matched this map yet.</s-paragraph>;
  }

  return (
    <s-stack direction="block" gap="base">
      {rows.map((product, index) => {
        const diff = diffs?.[index];
        return (
          <s-box
            key={product.matchKey}
            padding="base"
            borderWidth="base"
            borderRadius="base"
            background="subdued"
          >
            <s-stack direction="inline" gap="base" alignItems="center">
              <s-heading>{product.title}</s-heading>
              {diff ? <ActionLabel action={diff.action} /> : null}
            </s-stack>
            <s-paragraph>
              {product.vendor ? `${product.vendor} · ` : ""}
              {product.variants.length} variant{product.variants.length === 1 ? "" : "s"}
              {product.imageUrls && product.imageUrls.length > 0
                ? ` · ${product.imageUrls.length} image${product.imageUrls.length === 1 ? "" : "s"}`
                : ""}
              {product.descriptionHtml ? " · description" : ""}
            </s-paragraph>
            {product.variants.map((variant) => (
              <s-paragraph key={variant.matchKey}>
                {[
                  variant.sku,
                  variant.barcode,
                  variant.price,
                  variant.inventoryQuantity != null
                    ? `stock ${variant.inventoryQuantity}`
                    : "",
                  Object.values(variant.optionValues).filter(Boolean).join(" / "),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </s-paragraph>
            ))}
            {diff && diff.changes.length > 0 ? (
              <s-paragraph color="subdued">
                {diff.changes.slice(0, 4).join(" · ")}
                {diff.changes.length > 4 ? ` · +${diff.changes.length - 4} more` : ""}
              </s-paragraph>
            ) : null}
            {diff && diff.flags.length > 0 ? (
              <s-text tone="critical">{diff.flags.join(" · ")}</s-text>
            ) : null}
            {diff && diff.warnings.length > 0 ? (
              <s-text tone="warning">{diff.warnings.join(" · ")}</s-text>
            ) : null}
          </s-box>
        );
      })}
      {products.length > rows.length ? (
        <s-paragraph>
          Showing first {rows.length} of {products.length} products. All products are processed on import.
        </s-paragraph>
      ) : null}
    </s-stack>
  );
}

export function ActionLabel({ action }: { action: DiffAction }) {
  if (action === "create") return <s-text tone="success">New</s-text>;
  if (action === "update") return <s-text tone="info">Update</s-text>;
  if (action === "skip") return <s-text tone="neutral">Skipped</s-text>;
  return <s-text tone="neutral">Unchanged</s-text>;
}
