import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, redirect, useActionData, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { FieldMapFields } from "../components/FieldMapFields";
import { modelDefinition } from "../models/catalog-import.server";
import { pullSupplierFeedPreview } from "../models/feed-sync.server";
import {
  asRecord,
  asStringArray,
  isFileType,
  isMissingAction,
  isSyncMode,
} from "../models/catalog.types";
import { fieldMapFromForm } from "../models/field-map";
import { getOrCreateProfile, getProductModel } from "../models/shop-profile.server";
import { useI18n } from "../i18n/I18nProvider";
import { localeFromRequest, messagesFor, t as translate } from "../i18n/index";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const supplier = await prisma.supplier.findFirst({
    where: { id: params.id, shop: session.shop },
  });
  if (!supplier) throw new Response("Supplier not found", { status: 404 });
  const profile = await getOrCreateProfile(session.shop);
  const modelRecord = await getProductModel(session.shop);
  const model =
    modelRecord && profile.onboardingDone
      ? modelDefinition(profile, modelRecord)
      : null;
  const [latest, productCount] = await Promise.all([
    prisma.catalogImport.findFirst({
      where: { supplierId: supplier.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.supplierProduct.count({ where: { supplierId: supplier.id } }),
  ]);
  const savedMap = asRecord(supplier.fieldMap);
  const sourceKeys = [
    ...new Set([...asStringArray(latest?.sourceKeys), ...Object.keys(savedMap)]),
  ];
  return {
    supplier: {
      id: supplier.id,
      name: supplier.name,
      fileType: supplier.fileType,
      syncMode: supplier.syncMode,
      missingAction: supplier.missingAction,
      missingAfterRuns: supplier.missingAfterRuns,
      markupPercent: supplier.markupPercent,
      feedUrl: supplier.feedUrl,
      autoSync: supplier.autoSync,
      lastAutoSyncAt: supplier.lastAutoSyncAt
        ? supplier.lastAutoSyncAt.toISOString()
        : null,
      lastFeedError: supplier.lastFeedError || "",
    },
    productCount,
    onboardingDone: profile.onboardingDone,
    safety: {
      minRatio: profile.safetyMinRatio,
      maxChange: profile.safetyMaxChange,
      maxZeroStock: profile.safetyMaxZeroStock,
    },
    model,
    sourceKeys,
    fieldMap: savedMap,
  };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const supplier = await prisma.supplier.findFirst({
    where: { id: params.id, shop: session.shop },
  });
  if (!supplier) throw new Response("Supplier not found", { status: 404 });
  const locale = localeFromRequest(request);
  const tr = (
    key: Parameters<typeof translate>[1],
    vars?: Record<string, string | number>,
  ) => translate(messagesFor(locale), key, vars);
  const form = await request.formData();
  const intent = String(form.get("intent") || "details");

  if (intent === "map") {
    await prisma.supplier.update({
      where: { id: supplier.id },
      data: { fieldMap: fieldMapFromForm(form) },
    });
    return { ok: true, error: null as string | null };
  }

  if (intent === "fetchFeed") {
    const pulled = await pullSupplierFeedPreview(session.shop, supplier.id);
    if (pulled.error || !pulled.importId) {
      return { ok: false, error: pulled.error || tr("suppliers.feedProblem") };
    }
    return redirect(`/app/import/${pulled.importId}`);
  }

  const name = String(form.get("name") || "").trim();
  const fileType = String(form.get("fileType") || "");
  const syncMode = String(form.get("syncMode") || "full");
  const missingAction = String(form.get("missingAction") || "ignore");
  const missingAfterRaw = String(form.get("missingAfterRuns") || "2").trim();
  const missingAfterRuns = Number(missingAfterRaw);
  const markupRaw = String(form.get("markupPercent") || "").trim();
  const feedUrl = String(form.get("feedUrl") || "").trim();
  const autoSync = form.get("autoSync") === "on";

  if (!name) return { ok: false, error: tr("suppliers.enterName") };
  if (!isFileType(fileType)) return { ok: false, error: tr("suppliers.chooseFileType") };
  if (!isSyncMode(syncMode)) {
    return { ok: false, error: tr("suppliers.chooseSyncPolicy") };
  }
  if (!isMissingAction(missingAction)) {
    return { ok: false, error: tr("suppliers.chooseMissingAction") };
  }
  if (!Number.isInteger(missingAfterRuns) || missingAfterRuns < 1 || missingAfterRuns > 20) {
    return { ok: false, error: tr("suppliers.missingRange") };
  }
  let markupPercent: number | null = null;
  if (markupRaw !== "") {
    markupPercent = Number(markupRaw);
    if (!Number.isFinite(markupPercent) || markupPercent < 0 || markupPercent > 10_000) {
      return { ok: false, error: tr("suppliers.markupRange") };
    }
  }
  if (feedUrl) {
    try {
      const parsed = new URL(feedUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { ok: false, error: tr("suppliers.feedScheme") };
      }
    } catch {
      return { ok: false, error: tr("suppliers.feedInvalid") };
    }
  }
  if (autoSync && !feedUrl) {
    return { ok: false, error: tr("suppliers.autoNeedsUrl") };
  }

  const clash = await prisma.supplier.findUnique({
    where: { shop_name: { shop: session.shop, name } },
  });
  if (clash && clash.id !== supplier.id) {
    return { ok: false, error: tr("suppliers.duplicateName") };
  }
  await prisma.supplier.update({
    where: { id: supplier.id },
    data: {
      name,
      fileType,
      syncMode,
      missingAction,
      missingAfterRuns,
      markupPercent,
      feedUrl,
      autoSync,
      ...(feedUrl !== supplier.feedUrl && autoSync ? { lastAutoSyncAt: null } : {}),
    },
  });
  return redirect(`/app/suppliers/${supplier.id}`);
};

export default function SupplierDetail() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const { t } = useI18n();
  const supplier = data.supplier;

  return (
    <s-page heading={supplier.name}>
      <s-button
        slot="primary-action"
        href={`/app/import?supplier=${supplier.id}`}
        variant="primary"
      >
        {t("suppliers.importCatalog")}
      </s-button>
      {actionData && "error" in actionData && actionData.error ? (
        <s-banner heading={t("suppliers.saveError")} tone="critical">
          <s-paragraph>{actionData.error}</s-paragraph>
        </s-banner>
      ) : null}
      {actionData && "ok" in actionData && actionData.ok ? (
        <s-banner heading={t("suppliers.mapSaved")} tone="success">
          <s-paragraph>{t("suppliers.mapSavedBody")}</s-paragraph>
        </s-banner>
      ) : null}
      {supplier.lastFeedError ? (
        <s-banner heading={t("suppliers.feedProblem")} tone="warning">
          <s-paragraph>{supplier.lastFeedError}</s-paragraph>
        </s-banner>
      ) : null}

      <Form method="post">
        <input type="hidden" name="intent" value="details" />
        <s-section heading={t("suppliers.sectionDetails")}>
          <s-stack direction="block" gap="base">
            <s-text-field label={t("suppliers.name")} name="name" value={supplier.name} />
            <s-select
              label={t("suppliers.fileLabel")}
              name="fileType"
              value={supplier.fileType}
            >
              <s-option value="either">{t("suppliers.auto")}</s-option>
              <s-option value="csv">{t("suppliers.formatsNote")}</s-option>
              <s-option value="xlsx">{t("setup.file.xlsx")}</s-option>
              <s-option value="xml">{t("setup.file.xml")}</s-option>
              <s-option value="json">{t("setup.file.json")}</s-option>
              <s-option value="jsonl">{t("setup.file.jsonl")}</s-option>
              <s-option value="edi832">{t("setup.file.edi832")}</s-option>
              <s-option value="edi846">{t("setup.file.edi846")}</s-option>
              <s-option value="edi888">{t("setup.file.edi888")}</s-option>
              <s-option value="edifact">{t("setup.file.edifact")}</s-option>
            </s-select>
            <s-text-field
              label={t("suppliers.markup")}
              name="markupPercent"
              value={supplier.markupPercent == null ? "" : String(supplier.markupPercent)}
              details={t("suppliers.markupHint")}
            />
            <s-paragraph color="subdued">
              {t("suppliers.tracked", { count: data.productCount })}
            </s-paragraph>
          </s-stack>
        </s-section>

        <s-section heading={t("suppliers.sectionPolicy")}>
          <s-stack direction="block" gap="base">
            <s-select
              label={t("suppliers.syncWhat")}
              name="syncMode"
              value={supplier.syncMode}
            >
              <s-option value="full">{t("suppliers.sync.full")}</s-option>
              <s-option value="price_inventory">{t("suppliers.sync.priceInventory")}</s-option>
              <s-option value="create_only">{t("suppliers.sync.createOnly")}</s-option>
            </s-select>
            <s-select
              label={t("suppliers.missingWhen")}
              name="missingAction"
              value={supplier.missingAction}
            >
              <s-option value="ignore">{t("suppliers.missing.ignore")}</s-option>
              <s-option value="draft">{t("suppliers.missing.draft")}</s-option>
              <s-option value="archive">{t("suppliers.missing.archive")}</s-option>
              <s-option value="zero">{t("suppliers.missing.zero")}</s-option>
            </s-select>
            <s-text-field
              label={t("suppliers.missingAfter")}
              name="missingAfterRuns"
              value={String(supplier.missingAfterRuns)}
              details={t("suppliers.missingAfterHint")}
            />
            <s-paragraph color="subdued">
              {t("suppliers.safetyBody", {
                min: Math.round(data.safety.minRatio * 100),
                max: Math.round(data.safety.maxChange * 100),
              })}
            </s-paragraph>
          </s-stack>
        </s-section>

        <s-section heading={t("suppliers.sectionFeed")}>
          <s-stack direction="block" gap="base">
            <s-text-field
              label={t("suppliers.feedUrl")}
              name="feedUrl"
              value={supplier.feedUrl}
              details={t("suppliers.feedUrlHint")}
            />
            <s-checkbox
              label={t("suppliers.autoSync")}
              name="autoSync"
              value="on"
              {...(supplier.autoSync ? { checked: true } : {})}
            />
            <s-paragraph color="subdued">
              {t("suppliers.feedScheduleNote")}
              {supplier.lastAutoSyncAt
                ? ` ${t("suppliers.lastAutoRun", {
                    time: new Date(supplier.lastAutoSyncAt).toLocaleString(),
                  })}`
                : ` ${t("suppliers.noAutoRun")}`}
            </s-paragraph>
            <s-button type="submit">{t("suppliers.saveSettings")}</s-button>
          </s-stack>
        </s-section>
      </Form>

      {supplier.feedUrl ? (
        <s-section heading={t("suppliers.pullNow")}>
          <s-paragraph>{t("suppliers.pullNowBody")}</s-paragraph>
          <Form method="post">
            <input type="hidden" name="intent" value="fetchFeed" />
            <s-button type="submit">{t("suppliers.pullPreview")}</s-button>
          </Form>
        </s-section>
      ) : null}

      <s-section heading={t("suppliers.sectionMap")}>
        {data.model ? (
          <Form method="post">
            <input type="hidden" name="intent" value="map" />
            <s-stack direction="block" gap="base">
              <FieldMapFields
                sourceKeys={data.sourceKeys}
                fieldMap={data.fieldMap}
                model={data.model}
              />
              {data.sourceKeys.length > 0 ? (
                <s-button type="submit" variant="primary">
                  {t("suppliers.saveMap")}
                </s-button>
              ) : null}
            </s-stack>
          </Form>
        ) : (
          <s-paragraph>
            <s-link href="/app/setup">{t("suppliers.finish.link")}</s-link>{" "}
            {t("suppliers.mapIntro")}
          </s-paragraph>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
