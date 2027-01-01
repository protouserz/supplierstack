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
      return { ok: false, error: pulled.error || "Could not pull the feed." };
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

  if (!name) return { ok: false, error: "Enter a supplier name." };
  if (!isFileType(fileType)) return { ok: false, error: "Choose a file type." };
  if (!isSyncMode(syncMode)) return { ok: false, error: "Choose a valid sync policy." };
  if (!isMissingAction(missingAction)) {
    return { ok: false, error: "Choose a valid missing-from-feed rule." };
  }
  if (!Number.isInteger(missingAfterRuns) || missingAfterRuns < 1 || missingAfterRuns > 20) {
    return {
      ok: false,
      error: "Missing-from-feed threshold must be a whole number between 1 and 20.",
    };
  }
  let markupPercent: number | null = null;
  if (markupRaw !== "") {
    markupPercent = Number(markupRaw);
    if (!Number.isFinite(markupPercent) || markupPercent < 0 || markupPercent > 10_000) {
      return { ok: false, error: "Enter a markup override between 0 and 10000, or leave it blank." };
    }
  }
  if (feedUrl) {
    try {
      const parsed = new URL(feedUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { ok: false, error: "Feed URL must start with http:// or https://." };
      }
    } catch {
      return { ok: false, error: "Feed URL is not valid." };
    }
  }
  if (autoSync && !feedUrl) {
    return { ok: false, error: "Add a feed URL before enabling automatic scheduled pulls." };
  }

  const clash = await prisma.supplier.findUnique({
    where: { shop_name: { shop: session.shop, name } },
  });
  if (clash && clash.id !== supplier.id) {
    return { ok: false, error: "A supplier with that name already exists." };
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
  const supplier = data.supplier;

  return (
    <s-page heading={supplier.name}>
      <s-button
        slot="primary-action"
        href={`/app/import?supplier=${supplier.id}`}
        variant="primary"
      >
        Import catalog
      </s-button>
      {actionData && "error" in actionData && actionData.error ? (
        <s-banner heading="Could not save" tone="critical">
          <s-paragraph>{actionData.error}</s-paragraph>
        </s-banner>
      ) : null}
      {actionData && "ok" in actionData && actionData.ok ? (
        <s-banner heading="Field map saved" tone="success">
          <s-paragraph>The next import for this supplier starts from this map.</s-paragraph>
        </s-banner>
      ) : null}
      {supplier.lastFeedError ? (
        <s-banner heading="Last feed run had a problem" tone="warning">
          <s-paragraph>{supplier.lastFeedError}</s-paragraph>
        </s-banner>
      ) : null}

      <Form method="post">
        <input type="hidden" name="intent" value="details" />
        <s-section heading="Supplier & format">
          <s-stack direction="block" gap="base">
            <s-text-field label="Name" name="name" value={supplier.name} />
            <s-select label="Catalog file" name="fileType" value={supplier.fileType}>
              <s-option value="either">Auto-detect (CSV, XML, X12 832, X12 846)</s-option>
              <s-option value="csv">CSV / TSV / delimited</s-option>
              <s-option value="xml">XML catalog</s-option>
              <s-option value="edi832">X12 832 price catalog</s-option>
              <s-option value="edi846">X12 846 inventory advice</s-option>
            </s-select>
            <s-text-field
              label="Supplier markup override (%)"
              name="markupPercent"
              value={supplier.markupPercent == null ? "" : String(supplier.markupPercent)}
              details="Leave blank to use the shop markup from setup. Only used when pricing is cost plus markup."
            />
            <s-paragraph color="subdued">
              {data.productCount} product{data.productCount === 1 ? "" : "s"} tracked for this
              supplier.
            </s-paragraph>
          </s-stack>
        </s-section>

        <s-section heading="Sync policy & safety">
          <s-stack direction="block" gap="base">
            <s-select label="What should a sync update?" name="syncMode" value={supplier.syncMode}>
              <s-option value="full">
                Full sync — create and update product content, variants, prices, stock
              </s-option>
              <s-option value="price_inventory">
                Prices & stock only — keep merchant descriptions, photos, and options untouched
              </s-option>
              <s-option value="create_only">
                Create-only — create new products, never update linked products
              </s-option>
            </s-select>
            <s-select
              label="When a product disappears from the feed"
              name="missingAction"
              value={supplier.missingAction}
            >
              <s-option value="ignore">Ignore missing products</s-option>
              <s-option value="draft">Set product to draft</s-option>
              <s-option value="archive">Archive product</s-option>
              <s-option value="zero">Set stock to zero</s-option>
            </s-select>
            <s-text-field
              label="Missing for how many imports before acting?"
              name="missingAfterRuns"
              value={String(supplier.missingAfterRuns)}
              details="A grace period avoids hiding products because of one incomplete feed. Default 2."
            />
            <s-paragraph color="subdued">
              SupplierStack flags price drops below {Math.round(data.safety.minRatio * 100)}% of the
              previous price, price jumps over +{Math.round(data.safety.maxChange * 100)}%, and
              bulk zero-stock changes before every import for review.
            </s-paragraph>
          </s-stack>
        </s-section>

        <s-section heading="Scheduled feed URL">
          <s-stack direction="block" gap="base">
            <s-text-field
              label="Supplier feed URL"
              name="feedUrl"
              value={supplier.feedUrl}
              details="HTTP or HTTPS URL returning CSV, XML, X12 832, or X12 846. Basic auth can be embedded as https://user:pass@host/feed.csv"
            />
            <s-checkbox
              label="Automatically pull this feed on the schedule"
              name="autoSync"
              value="on"
              {...(supplier.autoSync ? { checked: true } : {})}
            />
            <s-paragraph color="subdued">
              Scheduled pulls that trip safety checks are paused for manual review in Import history.
              {supplier.lastAutoSyncAt
                ? ` Last automatic run: ${new Date(supplier.lastAutoSyncAt).toLocaleString()}.`
                : " No automatic run yet."}
            </s-paragraph>
            <s-button type="submit">Save supplier settings</s-button>
          </s-stack>
        </s-section>
      </Form>

      {supplier.feedUrl ? (
        <s-section heading="Pull feed URL now">
          <s-paragraph>
            Download the feed and open the preview to inspect changes, safety flags, and the field
            map before syncing.
          </s-paragraph>
          <Form method="post">
            <input type="hidden" name="intent" value="fetchFeed" />
            <s-button type="submit">Pull feed & preview</s-button>
          </Form>
        </s-section>
      ) : null}

      <s-section heading="Field map">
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
                  Save field map
                </s-button>
              ) : null}
            </s-stack>
          </Form>
        ) : (
          <s-paragraph>
            <s-link href="/app/setup">Finish setup</s-link> to choose the product fields this map
            can fill.
          </s-paragraph>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
