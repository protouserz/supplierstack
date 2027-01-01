import { useEffect, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, redirect, useActionData, useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { FieldMapFields } from "../components/FieldMapFields";
import { PreviewTable } from "../components/PreviewTable";
import {
  commitCatalogImport,
  formatLabel,
  modelDefinition,
  previewImportDiff,
  queueRetryFailed,
  saveImportFieldMap,
  type MappedCatalog,
} from "../models/catalog-import.server";
import type { ImportDiff } from "../models/import-diff";
import { asRecord, asStringArray } from "../models/catalog.types";
import { fieldMapFromForm } from "../models/field-map";
import { processImportBatch, undoImport } from "../models/shopify-sync.server";
import { getOrCreateProfile, getProductModel } from "../models/shop-profile.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const catalogImport = await prisma.catalogImport.findFirst({
    where: { id: params.id, shop: session.shop },
    include: { supplier: true },
  });
  if (!catalogImport) throw new Response("Import not found", { status: 404 });
  const profile = await getOrCreateProfile(session.shop);
  const modelRecord = await getProductModel(session.shop);
  const model = modelRecord ? modelDefinition(profile, modelRecord) : null;
  const fieldMap = asRecord(catalogImport.proposedMap);
  const sourceKeys = asStringArray(catalogImport.sourceKeys);

  const [pendingCount, failedCount] = await Promise.all([
    prisma.supplierProduct.count({
      where: {
        shop: session.shop,
        supplierId: catalogImport.supplierId,
        syncPending: true,
      },
    }),
    prisma.supplierProduct.count({
      where: {
        shop: session.shop,
        supplierId: catalogImport.supplierId,
        lastSeenImportId: catalogImport.id,
        syncError: { not: null },
      },
    }),
  ]);

  let preview:
    | {
        products: MappedCatalog["products"];
        diffs: ImportDiff["diffs"];
        counts: ImportDiff["counts"];
        flags: string[];
        warnings: string[];
        warningCount: number;
        errors: string[];
        errorCount: number;
      }
    | null = null;
  if (catalogImport.status === "preview" && model) {
    const result = await previewImportDiff({
      shop: session.shop,
      supplierId: catalogImport.supplierId,
      previewRows: catalogImport.previewRows,
      fieldMap,
      profile,
      model,
      supplier: catalogImport.supplier,
    });
    const allWarnings = [...result.mapped.warnings, ...result.diff.warnings];
    preview = {
      products: result.mapped.products.slice(0, 25),
      diffs: result.diff.diffs.slice(0, 25),
      counts: result.diff.counts,
      flags: result.diff.flags,
      warnings: allWarnings.slice(0, 12),
      warningCount: allWarnings.length,
      errors: result.mapped.errors.slice(0, 12),
      errorCount: result.mapped.errors.length,
    };
  }

  const createdIds = asStringArray(catalogImport.createdProductIds);
  const updatedIds = asStringArray(catalogImport.updatedProductIds);
  const storedErrors = asStringArray(catalogImport.errors);
  const storedWarnings = asStringArray(catalogImport.warnings);

  return {
    importId: catalogImport.id,
    fileName: catalogImport.fileName,
    format: formatLabel(catalogImport.format),
    source: catalogImport.source,
    status: catalogImport.status,
    supplierId: catalogImport.supplierId,
    supplierName: catalogImport.supplier.name,
    syncMode: catalogImport.supplier.syncMode,
    rowCount: catalogImport.rowCount,
    productCount:
      catalogImport.status === "preview" && preview
        ? preview.counts.total
        : catalogImport.productCount,
    counts: {
      create: preview ? preview.counts.create : catalogImport.createdCount,
      update: preview ? preview.counts.update : catalogImport.updatedCount,
      unchanged: preview ? preview.counts.unchanged : catalogImport.unchangedCount,
      skip: preview ? preview.counts.skip : catalogImport.skippedCount,
      total: catalogImport.status === "preview" && preview
        ? preview.counts.total
        : catalogImport.productCount,
    },
    safetyFlags: preview ? preview.flags : asStringArray(catalogImport.safetyFlags),
    overrideSafety: catalogImport.overrideSafety,
    warnings: preview ? preview.warnings : storedWarnings.slice(0, 12),
    warningCount: preview ? preview.warningCount : storedWarnings.length,
    errors: preview ? preview.errors : storedErrors.slice(0, 12),
    errorCount: preview ? preview.errorCount : storedErrors.length,
    pendingCount,
    failedCount,
    createdCount: createdIds.length,
    updatedSyncCount: updatedIds.length,
    createdProductIds: createdIds,
    undoneAt: catalogImport.undoneAt ? catalogImport.undoneAt.toISOString() : null,
    sourceKeys,
    fieldMap,
    model,
    _previewForTable: preview
      ? { products: preview.products, diffs: preview.diffs }
      : null,
  };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const form = await request.formData();
  const importId = params.id || "";
  const intent = String(form.get("intent") || "import");

  if (intent === "preview") {
    const fieldMap = fieldMapFromForm(form);
    const saved = await saveImportFieldMap(session.shop, importId, fieldMap);
    if (saved.error) return { error: saved.error, needsOverride: false };
    return redirect(`/app/import/${importId}`);
  }

  if (intent === "process") {
    const catalogImport = await prisma.catalogImport.findFirst({
      where: { id: importId, shop: session.shop },
      include: { supplier: true },
    });
    const profile = await prisma.shopProfile.findUnique({ where: { shop: session.shop } });
    const modelRecord = await prisma.productModel.findUnique({ where: { shop: session.shop } });
    const model = profile && modelRecord ? modelDefinition(profile, modelRecord) : null;
    if (!catalogImport || !profile || !model) {
      return { error: "This import could not continue.", needsOverride: false, done: true };
    }
    const batch = await processImportBatch(admin, {
      shop: session.shop,
      importId,
      profile,
      model,
      supplier: catalogImport.supplier,
    });
    return {
      error: batch.error || null,
      needsOverride: false,
      done: batch.done,
      processed: batch.result?.processed ?? 0,
    };
  }

  if (intent === "retry_failed") {
    const result = await queueRetryFailed(session.shop, importId);
    return { error: result.error, needsOverride: false };
  }

  if (intent === "undo") {
    const result = await undoImport(admin, { shop: session.shop, importId });
    return {
      error: result.errors[0] || null,
      needsOverride: false,
      undone: result.errors.length === 0 ? result.deleted : 0,
    };
  }

  const fieldMap = fieldMapFromForm(form);
  const overrideSafety = form.get("overrideSafety") === "on";
  const result = await commitCatalogImport(session.shop, importId, fieldMap, admin, {
    overrideSafety,
  });
  if (result.error) {
    return { error: result.error, needsOverride: result.safetyFlags.length > 0 };
  }
  return redirect(`/app/import/${importId}`);
};

export default function ImportReview() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const fetcher = useFetcher<typeof action>();
  const [processStopped, setProcessStopped] = useState(false);
  const isProcessing = data.status === "processing";
  const isPreview = data.status === "preview";
  const finished = data.status === "imported";

  useEffect(() => {
    if (!isProcessing || processStopped) return;
    if (fetcher.state !== "idle") return;
    const timer = setTimeout(() => {
      fetcher.submit({ intent: "process" }, { method: "post" });
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isProcessing, processStopped, fetcher.state]);

  useEffect(() => {
    if (fetcher.data?.error) setProcessStopped(true);
  }, [fetcher.data]);

  const flags = data.safetyFlags;
  const pollError = fetcher.data && "error" in fetcher.data ? fetcher.data.error : null;

  return (
    <s-page heading="Confirm import">
      <s-section
        heading={`${data.supplierName} · ${data.fileName} · ${data.format}`}
      >
        <s-paragraph>
          {data.rowCount.toLocaleString()} rows · {data.productCount.toLocaleString()} products ·{" "}
          {data.source === "url" ? "Scheduled/pulled feed URL" : "Uploaded file"} · Policy:{" "}
          {syncModeLabel(data.syncMode)}
        </s-paragraph>
        {actionData?.error ? (
          <s-banner heading="Import needs attention" tone="critical">
            <s-paragraph>{actionData.error}</s-paragraph>
          </s-banner>
        ) : null}
        {pollError ? (
          <s-banner heading="Sync paused" tone="critical">
            <s-paragraph>{pollError}</s-paragraph>
            {isProcessing ? (
              <s-button
                onClick={() => {
                  setProcessStopped(false);
                  fetcher.submit({ intent: "process" }, { method: "post" });
                }}
              >
                Retry syncing
              </s-button>
            ) : null}
          </s-banner>
        ) : null}
        {isProcessing ? (
          <s-banner heading="Syncing in batches" tone="info">
            <s-paragraph>
              Created in Shopify so far: {data.createdCount} · Updated: {data.updatedSyncCount} ·
              Remaining in queue: {data.pendingCount}
              {data.failedCount > 0 ? ` · Failed: ${data.failedCount}` : ""}
            </s-paragraph>
            <s-paragraph>
              Large catalogs sync a few products per request so the import does not time out or hit
              Shopify rate limits. Keep this page open until it finishes; scheduled automation also
              resumes unfinished imports.
            </s-paragraph>
          </s-banner>
        ) : null}
        {finished ? (
          <s-banner
            heading={data.undoneAt ? "Import undone" : "Import finished"}
            tone={data.failedCount > 0 || data.errorCount > 0 ? "warning" : "success"}
          >
            <s-paragraph>
              {data.undoneAt
                ? `Removed ${data.createdCount} newly created product(s) on ${new Date(data.undoneAt).toLocaleString()}.`
                : `${data.productCount.toLocaleString()} products processed · ${data.createdCount} created in Shopify · ${data.updatedSyncCount} updated${data.failedCount > 0 ? ` · ${data.failedCount} failed (can be retried)` : ""}.`}
            </s-paragraph>
            {data.undoneAt ? null : (
              <s-paragraph>
                {data.counts.create} new · {data.counts.update} updated · {data.counts.unchanged} unchanged ·{" "}
                {data.counts.skip} skipped by policy
              </s-paragraph>
            )}
            <s-stack direction="inline" gap="base">
              {data.failedCount > 0 ? (
                <Form method="post">
                  <input type="hidden" name="intent" value="retry_failed" />
                  <s-button type="submit">Retry failed products</s-button>
                </Form>
              ) : null}
              {data.createdProductIds.length > 0 ? (
                <Form method="post">
                  <input type="hidden" name="intent" value="undo" />
                  <s-button type="submit" tone="critical">
                    Undo: delete {data.createdProductIds.length} product(s) created by this import
                  </s-button>
                </Form>
              ) : null}
              <s-button href={`/app/imports/${data.importId}/errors`}>
                Download error report (CSV)
              </s-button>
              <s-button href={`/app/suppliers/${data.supplierId}`}>Supplier settings</s-button>
              <s-button href="/app/imports">Import history</s-button>
            </s-stack>
          </s-banner>
        ) : null}
        {data.status === "failed" ? (
          <s-banner heading="Import failed" tone="critical">
            <s-paragraph>
              Nothing was saved to Shopify. Fix the file or field map, then try again.
            </s-paragraph>
            <s-stack direction="inline" gap="base">
              <s-button href={`/app/import?supplier=${data.supplierId}`}>Upload a new file</s-button>
              <s-button href="/app/imports">Import history</s-button>
            </s-stack>
          </s-banner>
        ) : null}
        {flags.length > 0 && isPreview ? (
          <s-banner heading={`Safety checks flagged ${flags.length} change(s)`} tone="warning">
            {flags.slice(0, 10).map((flag, index) => (
              <s-paragraph key={`${flag}-${index}`}>{flag}</s-paragraph>
            ))}
            {flags.length > 10 ? (
              <s-paragraph>…and {flags.length - 10} more. Check the product preview below.</s-paragraph>
            ) : null}
            <s-paragraph>
              Tick “I reviewed these price and stock changes” below to continue, or fix the feed.
            </s-paragraph>
          </s-banner>
        ) : null}
        {isPreview && data.warnings.length > 0 ? (
          <s-banner heading="Warnings" tone="warning">
            {data.warnings.map((warning, index) => (
              <s-paragraph key={`${warning}-${index}`}>{warning}</s-paragraph>
            ))}
            {data.warningCount > data.warnings.length ? (
              <s-paragraph>…and {data.warningCount - data.warnings.length} more.</s-paragraph>
            ) : null}
          </s-banner>
        ) : null}
        {data.errors.length > 0 ? (
          <s-banner heading="Rows that need a closer look" tone="warning">
            {data.errors.map((error, index) => (
              <s-paragraph key={`${error}-${index}`}>{error}</s-paragraph>
            ))}
            {data.errorCount > data.errors.length ? (
              <s-paragraph>…and {data.errorCount - data.errors.length} more.</s-paragraph>
            ) : null}
          </s-banner>
        ) : null}
        {!isPreview && data.warnings.length > 0 && !finished ? (
          <s-banner heading="Warnings" tone="warning">
            {data.warnings.map((warning, index) => (
              <s-paragraph key={`${warning}-${index}`}>{warning}</s-paragraph>
            ))}
          </s-banner>
        ) : null}
      </s-section>

      {isPreview && data.model ? (
        <Form method="post">
          <input type="hidden" name="intent" value="import" />
          <s-section heading="Field map">
            <s-paragraph>
              {data.counts.create} new · {data.counts.update} updates · {data.counts.unchanged}{" "}
              unchanged · {data.counts.skip} skipped by policy. Columns map onto the product model,
              including descriptions, tags, product type, and multiple image URLs.
            </s-paragraph>
            <FieldMapFields
              sourceKeys={data.sourceKeys}
              fieldMap={data.fieldMap}
              model={data.model}
            />
            <button type="submit" name="intent" value="preview">
              Refresh preview
            </button>
          </s-section>
          <s-section heading="Products">
            {data._previewForTable ? (
              <PreviewTable
                products={data._previewForTable.products}
                diffs={data._previewForTable.diffs}
              />
            ) : null}
            {flags.length > 0 ? (
              <s-checkbox
                name="overrideSafety"
                label={`I reviewed these ${flags.length} price/stock change(s) and want to sync anyway`}
                value="on"
              />
            ) : null}
            <s-button type="submit" variant="primary">
              Import into database and Shopify
            </s-button>
          </s-section>
        </Form>
      ) : !isPreview && !finished && data.status !== "processing" && data.status !== "failed" ? (
        <s-paragraph>Finish setup before confirming this import.</s-paragraph>
      ) : null}
    </s-page>
  );
}

function syncModeLabel(mode: string) {
  if (mode === "price_inventory") return "Prices & stock only";
  if (mode === "create_only") return "Create-only";
  return "Full sync";
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
