import type { ProductDraft } from "../models/catalog.types";
import type { DiffAction, ProductDiff } from "../models/import-diff";
import { useI18n } from "../i18n/I18nProvider";

export function PreviewTable({
  products,
  diffs,
}: {
  products: ProductDraft[];
  diffs?: ProductDiff[];
}) {
  const { t } = useI18n();
  const rows = products.slice(0, 25);
  if (rows.length === 0) {
    return <s-paragraph>{t("preview.noProducts")}</s-paragraph>;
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
              {t("review.variantsCount", { count: product.variants.length })}
              {product.imageUrls && product.imageUrls.length > 0
                ? ` · ${t("review.imagesCount", { count: product.imageUrls.length })}`
                : ""}
              {product.descriptionHtml ? ` · ${t("review.descriptionLabel")}` : ""}
            </s-paragraph>
            {product.variants.map((variant) => (
              <s-paragraph key={variant.matchKey}>
                {[
                  variant.sku,
                  variant.barcode,
                  variant.price,
                  variant.inventoryQuantity != null
                    ? t("review.stockLabel", { count: variant.inventoryQuantity })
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
                {diff.changes.length > 4
                  ? ` · ${t("review.moreChanges", { count: diff.changes.length - 4 })}`
                  : ""}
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
          {t("preview.more", { shown: rows.length, total: products.length })}
        </s-paragraph>
      ) : null}
    </s-stack>
  );
}

export function ActionLabel({ action }: { action: DiffAction }) {
  const { t } = useI18n();
  if (action === "create") return <s-text tone="success">{t("preview.new")}</s-text>;
  if (action === "update") return <s-text tone="info">{t("preview.update")}</s-text>;
  if (action === "skip") return <s-text tone="neutral">{t("preview.skip")}</s-text>;
  return <s-text tone="neutral">{t("preview.unchanged")}</s-text>;
}
