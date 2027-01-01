import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Link, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { formatLabel } from "../models/catalog-import.server";
import { asStringArray } from "../models/catalog.types";
import { useI18n } from "../i18n/I18nProvider";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const [imports, autoSuppliers] = await Promise.all([
    prisma.catalogImport.findMany({
      where: { shop: session.shop },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { supplier: { select: { name: true } } },
    }),
    prisma.supplier.findMany({
      where: { shop: session.shop, autoSync: true, feedUrl: { not: "" } },
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    imports: imports.map((entry) => ({
      id: entry.id,
      fileName: entry.fileName,
      supplierName: entry.supplier.name,
      format: formatLabel(entry.format),
      source: entry.source,
      status: entry.status,
      rowCount: entry.rowCount,
      productCount: entry.productCount,
      createdCount: asStringArray(entry.createdProductIds).length || entry.createdCount,
      updatedCount: asStringArray(entry.updatedProductIds).length || entry.updatedCount,
      unchangedCount: entry.unchangedCount,
      skippedCount: entry.skippedCount,
      errorCount: entry.errorCount,
      safetyFlagCount: asStringArray(entry.safetyFlags).length,
      firstError: asStringArray(entry.errors)[0] || "",
      createdAt: entry.createdAt.toISOString(),
      undoneAt: entry.undoneAt ? entry.undoneAt.toISOString() : null,
    })),
    autoSuppliers: autoSuppliers.map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      lastAutoSyncAt: supplier.lastAutoSyncAt ? supplier.lastAutoSyncAt.toISOString() : null,
      lastFeedError: supplier.lastFeedError || "",
    })),
  };
};

export default function ImportHistory() {
  const data = useLoaderData<typeof loader>();
  const { t } = useI18n();

  return (
    <s-page heading={t("history.heading")}>
      <s-button slot="primary-action" href="/app/import" variant="primary">
        {t("history.newImport")}
      </s-button>

      {data.autoSuppliers.length > 0 ? (
        <s-section heading={t("history.scheduled")}>
          <div className="ss-grid">
            {data.autoSuppliers.map((supplier) => (
              <Link
                key={supplier.id}
                className="ss-card ss-card-link"
                to={`/app/suppliers/${supplier.id}`}
              >
                <h3 className="ss-card-title">{supplier.name}</h3>
                <p className="ss-card-text">
                  {supplier.lastAutoSyncAt
                    ? t("history.lastRun", {
                        time: new Date(supplier.lastAutoSyncAt).toLocaleString(),
                      })
                    : t("history.waiting")}
                </p>
                {supplier.lastFeedError ? (
                  <s-text tone="critical">{supplier.lastFeedError}</s-text>
                ) : null}
              </Link>
            ))}
          </div>
          <s-paragraph color="subdued">{t("history.scheduleNote")}</s-paragraph>
        </s-section>
      ) : null}

      <s-section heading={t("history.recent")}>
        {data.imports.length === 0 ? (
          <s-paragraph>{t("history.empty")}</s-paragraph>
        ) : (
          <s-stack direction="block" gap="base">
            {data.imports.map((entry) => (
              <s-box
                key={entry.id}
                padding="base"
                borderWidth="base"
                borderRadius="base"
                background="subdued"
              >
                <div className="ss-inline-actions">
                  <s-link href={`/app/import/${entry.id}`}>{entry.fileName}</s-link>
                  <span className="ss-pill">{entry.supplierName}</span>
                  <span className="ss-pill ss-pill-subtle">{entry.format}</span>
                  <span className="ss-pill ss-pill-subtle">
                    {entry.source === "url" ? t("history.feedUrl") : t("history.upload")}
                  </span>
                </div>
                <s-paragraph>
                  {statusLabel(entry.status, entry.undoneAt, t)}
                  {" · "}
                  {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ""}
                  {entry.productCount > 0
                    ? ` · ${t("common.productsCount", { count: entry.productCount })}`
                    : ""}
                  {entry.createdCount > 0
                    ? ` · ${t("history.created", { count: entry.createdCount })}`
                    : ""}
                  {entry.updatedCount > 0
                    ? ` · ${t("history.updated", { count: entry.updatedCount })}`
                    : ""}
                  {entry.errorCount > 0
                    ? ` · ${t("history.errors", { count: entry.errorCount })}`
                    : ""}
                  {entry.safetyFlagCount > 0
                    ? ` · ${t("history.safetyFlags", { count: entry.safetyFlagCount })}`
                    : ""}
                </s-paragraph>
                {entry.firstError ? (
                  <s-text tone="critical">{entry.firstError}</s-text>
                ) : null}
                {entry.errorCount > 0 || entry.safetyFlagCount > 0 || entry.firstError ? (
                  <s-paragraph>
                    <s-link href={`/app/imports/${entry.id}/errors`}>
                      {t("review.downloadReport")}
                    </s-link>
                  </s-paragraph>
                ) : null}
              </s-box>
            ))}
          </s-stack>
        )}
      </s-section>
    </s-page>
  );
}

function statusLabel(
  status: string,
  undoneAt: string | null,
  t: ReturnType<typeof useI18n>["t"],
) {
  if (undoneAt) return t("history.undone");
  if (status === "preview") return t("history.needsReview");
  if (status === "processing") return t("history.syncing");
  if (status === "imported") return t("history.completed");
  if (status === "failed") return t("history.failed");
  return status;
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
