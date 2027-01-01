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
import { useI18n } from "../i18n/I18nProvider";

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
      total:
        catalogImport.status === "preview" && preview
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
  const { t } = useI18n();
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
  const syncModeLabel =
    data.syncMode === "price_inventory"
      ? t("suppliers.policy.priceInventory")
      : data.syncMode === "create_only"
        ? t("suppliers.policy.createOnly")
        : t("suppliers.policy.full");

  return (
    <s-page heading={t("review.heading")}>
      <s-section heading={`${data.supplierName} · ${data.fileName} · ${data.format}`}>
        <s-paragraph>
          {t("review.overview", {
            rows: data.rowCount.toLocaleString(),
            products: data.productCount.toLocaleString(),
            source: data.source === "url" ? t("review.sourceUrl") : t("review.sourceUpload"),
            policy: syncModeLabel,
          })}
        </s-paragraph>
        {actionData?.error ? (
          <s-banner heading={t("review.needsAttention")} tone="critical">
            <s-paragraph>{actionData.error}</s-paragraph>
          </s-banner>
        ) : null}
        {pollError ? (
          <s-banner heading={t("review.syncPaused")} tone="critical">
            <s-paragraph>{pollError}</s-paragraph>
            {isProcessing ? (
              <s-button
                onClick={() => {
                  setProcessStopped(false);
                  fetcher.submit({ intent: "process" }, { method: "post" });
                }}
              >
                {t("review.retrySyncing")}
              </s-button>
            ) : null}
          </s-banner>
        ) : null}
        {isProcessing ? (
          <s-banner heading={t("review.syncingTitle")} tone="info">
            <s-paragraph>
              {t("review.syncingBody", {
                created: data.createdCount,
                updated: data.updatedSyncCount,
                remaining: data.pendingCount,
              })}
              {data.failedCount > 0
                ? t("review.failedCount", { count: data.failedCount })
                : ""}
            </s-paragraph>
            <s-paragraph>{t("review.syncingNote")}</s-paragraph>
          </s-banner>
        ) : null}
        {finished ? (
          <s-banner
            heading={data.undoneAt ? t("review.undoneTitle") : t("review.finishedTitle")}
            tone={data.failedCount > 0 || data.errorCount > 0 ? "warning" : "success"}
          >
            <s-paragraph>
              {data.undoneAt
                ? t("review.undoneBody", {
                    created: data.createdCount,
                    time: new Date(data.undoneAt).toLocaleString(),
                  })
                : `${t("review.finishedBody", {
                    products: data.productCount.toLocaleString(),
                    created: data.createdCount,
                    updated: data.updatedSyncCount,
                  })}${
                    data.failedCount > 0
                      ? t("review.failedSuffix", { failed: data.failedCount })
                      : ""
                  }.`}
            </s-paragraph>
            {data.undoneAt ? null : (
              <s-paragraph>
                {t("review.countsLine", {
                  create: data.counts.create,
                  update: data.counts.update,
                  unchanged: data.counts.unchanged,
                  skip: data.counts.skip,
                })}
              </s-paragraph>
            )}
            <s-stack direction="inline" gap="base">
              {data.failedCount > 0 ? (
                <Form method="post">
                  <input type="hidden" name="intent" value="retry_failed" />
                  <s-button type="submit">{t("review.retryFailed")}</s-button>
                </Form>
              ) : null}
              {data.createdProductIds.length > 0 ? (
                <Form method="post">
                  <input type="hidden" name="intent" value="undo" />
                  <s-button type="submit" tone="critical">
                    {t("review.undoButton", { count: data.createdProductIds.length })}
                  </s-button>
                </Form>
              ) : null}
              <s-button href={`/app/imports/${data.importId}/errors`}>
                {t("review.downloadReport")}
              </s-button>
              <s-button href={`/app/suppliers/${data.supplierId}`}>
                {t("review.supplierSettings")}
              </s-button>
              <s-button href="/app/imports">{t("review.importHistory")}</s-button>
            </s-stack>
          </s-banner>
        ) : null}
        {data.status === "failed" ? (
          <s-banner heading={t("review.failedTitle")} tone="critical">
            <s-paragraph>{t("review.failedBody")}</s-paragraph>
            <s-stack direction="inline" gap="base">
              <s-button href={`/app/import?supplier=${data.supplierId}`}>
                {t("review.uploadNew")}
              </s-button>
              <s-button href="/app/imports">{t("review.importHistory")}</s-button>
            </s-stack>
          </s-banner>
        ) : null}
        {flags.length > 0 && isPreview ? (
          <s-banner
            heading={t("review.safetyTitle", { count: flags.length })}
            tone="warning"
          >
            {flags.slice(0, 10).map((flag, index) => (
              <s-paragraph key={`${flag}-${index}`}>{flag}</s-paragraph>
            ))}
            {flags.length > 10 ? (
              <s-paragraph>{t("review.safetyMore", { count: flags.length - 10 })}</s-paragraph>
            ) : null}
            <s-paragraph>{t("review.safetyHint")}</s-paragraph>
          </s-banner>
        ) : null}
        {isPreview && data.warnings.length > 0 ? (
          <s-banner heading={t("review.warningsTitle")} tone="warning">
            {data.warnings.map((warning, index) => (
              <s-paragraph key={`${warning}-${index}`}>{warning}</s-paragraph>
            ))}
            {data.warningCount > data.warnings.length ? (
              <s-paragraph>
                {t("review.more", { count: data.warningCount - data.warnings.length })}
              </s-paragraph>
            ) : null}
          </s-banner>
        ) : null}
        {data.errors.length > 0 ? (
          <s-banner heading={t("review.rowsTitle")} tone="warning">
            {data.errors.map((error, index) => (
              <s-paragraph key={`${error}-${index}`}>{error}</s-paragraph>
            ))}
            {data.errorCount > data.errors.length ? (
              <s-paragraph>
                {t("review.more", { count: data.errorCount - data.errors.length })}
              </s-paragraph>
            ) : null}
          </s-banner>
        ) : null}
        {!isPreview && data.warnings.length > 0 && !finished ? (
          <s-banner heading={t("review.warningsTitle")} tone="warning">
            {data.warnings.map((warning, index) => (
              <s-paragraph key={`${warning}-${index}`}>{warning}</s-paragraph>
            ))}
          </s-banner>
        ) : null}
      </s-section>

      {isPreview && data.model ? (
        <Form method="post">
          <input type="hidden" name="intent" value="import" />
          <s-section heading={t("review.fieldMapTitle")}>
            <s-paragraph>
              {t("review.fieldMapBody", {
                create: data.counts.create,
                update: data.counts.update,
                unchanged: data.counts.unchanged,
                skip: data.counts.skip,
              })}
            </s-paragraph>
            <FieldMapFields
              sourceKeys={data.sourceKeys}
              fieldMap={data.fieldMap}
              model={data.model}
            />
            <button type="submit" name="intent" value="preview" className="ss-preview-button">
              {t("review.refreshPreview")}
            </button>
          </s-section>
          <s-section heading={t("review.productsTitle")}>
            {data._previewForTable ? (
              <PreviewTable
                products={data._previewForTable.products}
                diffs={data._previewForTable.diffs}
              />
            ) : null}
            {flags.length > 0 ? (
              <s-checkbox
                name="overrideSafety"
                label={t("review.overrideSafety", { count: flags.length })}
                value="on"
              />
            ) : null}
            <s-button type="submit" variant="primary">
              {t("review.importButton")}
            </s-button>
          </s-section>
        </Form>
      ) : !isPreview && !finished && data.status !== "processing" && data.status !== "failed" ? (
        <s-paragraph>{t("review.previewEmpty")}</s-paragraph>
      ) : null}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
