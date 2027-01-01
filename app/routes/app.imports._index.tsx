import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { formatLabel } from "../models/catalog-import.server";
import { asStringArray } from "../models/catalog.types";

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

  return (
    <s-page heading="Import history">
      <s-button slot="primary-action" href="/app/import" variant="primary">
        New import
      </s-button>

      {data.autoSuppliers.length > 0 ? (
        <s-section heading="Scheduled feeds">
          {data.autoSuppliers.map((supplier) => (
            <s-paragraph key={supplier.id}>
              <s-link href={`/app/suppliers/${supplier.id}`}>{supplier.name}</s-link>
              {" · "}
              {supplier.lastAutoSyncAt
                ? `Last run ${new Date(supplier.lastAutoSyncAt).toLocaleString()}`
                : "Waiting for first scheduled run"}
              {supplier.lastFeedError ? ` · ${supplier.lastFeedError}` : ""}
            </s-paragraph>
          ))}
          <s-paragraph color="subdued">
            Scheduled pulls run through POST /jobs/sync-feeds with the CRON_SECRET bearer token.
            Feeds that trip safety checks pause here for manual review.
          </s-paragraph>
        </s-section>
      ) : null}

      <s-section heading="Recent imports">
        {data.imports.length === 0 ? (
          <s-paragraph>No catalogs imported yet.</s-paragraph>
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
                <s-paragraph>
                  <s-link href={`/app/import/${entry.id}`}>{entry.fileName}</s-link>
                  {" · "}
                  {entry.supplierName}
                  {" · "}
                  {entry.format}
                  {" · "}
                  {entry.source === "url" ? "Feed URL" : "Upload"}
                </s-paragraph>
                <s-paragraph>
                  {statusLabel(entry.status, entry.undoneAt)}
                  {" · "}
                  {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ""}
                  {entry.productCount > 0 ? ` · ${entry.productCount} products` : ""}
                  {entry.createdCount > 0 ? ` · ${entry.createdCount} created` : ""}
                  {entry.updatedCount > 0 ? ` · ${entry.updatedCount} updated` : ""}
                  {entry.errorCount > 0 ? ` · ${entry.errorCount} errors` : ""}
                  {entry.safetyFlagCount > 0 ? ` · ${entry.safetyFlagCount} safety flags` : ""}
                </s-paragraph>
                {entry.firstError ? (
                  <s-text tone="critical">{entry.firstError}</s-text>
                ) : null}
                {entry.errorCount > 0 || entry.safetyFlagCount > 0 || entry.firstError ? (
                  <s-paragraph>
                    <s-link href={`/app/imports/${entry.id}/errors`}>Download error report (CSV)</s-link>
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

function statusLabel(status: string, undoneAt: string | null) {
  if (undoneAt) return "Undone";
  if (status === "preview") return "Needs review";
  if (status === "processing") return "Syncing";
  if (status === "imported") return "Completed";
  if (status === "failed") return "Failed";
  return status;
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
