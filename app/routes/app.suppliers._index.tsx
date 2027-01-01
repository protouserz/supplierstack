import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, Link, redirect, useActionData, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { supplierFileTypeLabel } from "../models/catalog-import.server";
import { getOrCreateProfile } from "../models/shop-profile.server";
import { isCategory, isFileType } from "../models/catalog.types";
import { suppliersForCategory } from "../models/supplier-presets";
import { useI18n } from "../i18n/I18nProvider";
import { messagesFor, localeFromRequest, t as translate } from "../i18n/index";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const suppliers = await prisma.supplier.findMany({
    where: { shop: session.shop },
    orderBy: { name: "asc" },
    include: { _count: { select: { products: true } } },
  });
  const category = isCategory(profile.category) ? profile.category : null;
  return {
    onboardingDone: profile.onboardingDone,
    suggestions: [...suppliersForCategory(category)],
    category,
    suppliers: suppliers.map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      fileType: supplierFileTypeLabel(supplier),
      products: supplier._count.products,
      syncMode: supplier.syncMode,
      autoSync: supplier.autoSync,
      feedUrl: supplier.feedUrl,
    })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = localeFromRequest(request);
  const tr = (key: Parameters<typeof translate>[1]) =>
    translate(messagesFor(locale), key);
  const form = await request.formData();
  const name = String(form.get("name") || "").trim();
  const fileType = String(form.get("fileType") || "either");
  if (!name) return { error: tr("suppliers.enterName") };
  if (!isFileType(fileType)) return { error: tr("suppliers.chooseFileType") };
  const existing = await prisma.supplier.findUnique({
    where: { shop_name: { shop: session.shop, name } },
  });
  if (existing) return { error: tr("suppliers.duplicateName") };
  const supplier = await prisma.supplier.create({
    data: { shop: session.shop, name, fileType },
  });
  return redirect(`/app/suppliers/${supplier.id}`);
};

export default function Suppliers() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const { t } = useI18n();
  const existingNames = new Set(data.suppliers.map((supplier) => supplier.name.toLowerCase()));
  const suggestions = data.suggestions.filter(
    (name) => !existingNames.has(name.toLowerCase()),
  );

  return (
    <s-page heading={t("suppliers.heading")}>
      {!data.onboardingDone ? (
        <s-banner heading={t("suppliers.finish.title")} tone="info">
          <s-paragraph>{t("suppliers.finish.body")}</s-paragraph>
          <s-link href="/app/setup">{t("suppliers.finish.link")}</s-link>
        </s-banner>
      ) : null}

      <s-section heading={t("suppliers.your")}>
        {data.suppliers.length === 0 ? (
          <s-paragraph>{t("suppliers.empty")}</s-paragraph>
        ) : (
          <div className="ss-grid">
            {data.suppliers.map((supplier) => (
              <Link
                key={supplier.id}
                className="ss-card ss-card-link"
                to={`/app/suppliers/${supplier.id}`}
              >
                <h3 className="ss-card-title">{supplier.name}</h3>
                <div className="ss-pills">
                  <span className="ss-pill ss-pill-subtle">{supplier.fileType}</span>
                  <span className="ss-pill ss-pill-subtle">
                    {t("common.productsCount", { count: supplier.products })}
                  </span>
                  <span className="ss-pill">
                    {supplier.syncMode === "price_inventory"
                      ? t("suppliers.policy.priceInventory")
                      : supplier.syncMode === "create_only"
                        ? t("suppliers.policy.createOnly")
                        : t("suppliers.policy.full")}
                  </span>
                  {supplier.autoSync && supplier.feedUrl ? (
                    <span className="ss-pill ss-pill-medical">{t("suppliers.autoFeed")}</span>
                  ) : null}
                </div>
              </Link>
            ))}
          </div>
        )}
      </s-section>

      <s-section heading={t("suppliers.add")}>
        {actionData?.error ? (
          <s-banner heading={t("suppliers.addError")} tone="critical">
            <s-paragraph>{actionData.error}</s-paragraph>
          </s-banner>
        ) : null}
        <Form method="post">
          <s-stack direction="block" gap="base">
            <s-text-field label={t("suppliers.name")} name="name" />
            <s-select label={t("suppliers.fileLabel")} name="fileType" value="either">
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
            <s-button type="submit" variant="primary">
              {t("suppliers.addButton")}
            </s-button>
          </s-stack>
        </Form>
      </s-section>

      {suggestions.length > 0 ? (
        <s-section heading={t("suppliers.suggestions")}>
          <s-paragraph color="subdued">{t("suppliers.suggestionsHint")}</s-paragraph>
          <div className="ss-inline-actions">
            {suggestions.map((name) => (
              <Form method="post" key={name}>
                <input type="hidden" name="name" value={name} />
                <input type="hidden" name="fileType" value="either" />
                <button type="submit" className="ss-add-chip-button">
                  + {name}
                </button>
              </Form>
            ))}
          </div>
        </s-section>
      ) : null}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
