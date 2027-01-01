import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, redirect, useActionData, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { createCatalogPreview } from "../models/catalog-import.server";
import { getOrCreateProfile, getProductModel } from "../models/shop-profile.server";
import { isCategory } from "../models/catalog.types";
import { useI18n } from "../i18n/I18nProvider";
import { localeFromRequest, messagesFor, t as translate } from "../i18n/index";
import type { MessageKey } from "../i18n/en";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const suppliers = await prisma.supplier.findMany({
    where: { shop: session.shop },
    orderBy: { name: "asc" },
  });
  const requested = new URL(request.url).searchParams.get("supplier");
  return {
    onboardingDone: profile.onboardingDone,
    category: isCategory(profile.category) ? profile.category : null,
    supplierId: suppliers.some((supplier) => supplier.id === requested)
      ? requested
      : suppliers[0]?.id || "",
    suppliers: suppliers.map((supplier) => ({ id: supplier.id, name: supplier.name })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = localeFromRequest(request);
  const tr = (key: Parameters<typeof translate>[1]) =>
    translate(messagesFor(locale), key);
  const profile = await getOrCreateProfile(session.shop);
  const model = await getProductModel(session.shop);
  if (!profile.onboardingDone || !model) {
    return { error: tr("import.errorFinish") };
  }
  const form = await request.formData();
  const supplierId = String(form.get("supplierId") || "");
  const pasted = String(form.get("catalog") || "");
  const file = form.get("file");
  let content: string | Uint8Array = pasted;
  let fileName = "pasted-catalog.txt";
  if (file instanceof File && file.size > 0) {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const isXlsxZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    content = isXlsxZip ? buffer : new TextDecoder().decode(buffer);
    fileName = file.name || fileName;
  }
  const isEmpty =
    typeof content === "string" ? !content.trim() : content.byteLength === 0;
  if (isEmpty) return { error: tr("import.errorEmpty") };
  const created = await createCatalogPreview({
    shop: session.shop,
    supplierId,
    fileName,
    text: content,
    profile,
    model,
  });
  if (created.error || !created.importId) {
    return { error: created.error || tr("import.errorRead") };
  }
  return redirect(`/app/import/${created.importId}`);
};

export default function ImportCatalog() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const { t } = useI18n();
  const categoryLabel = data.category
    ? t(`category.${data.category}` as MessageKey)
    : t("category.general");

  return (
    <s-page heading={t("import.heading")}>
      {!data.onboardingDone ? (
        <s-banner heading={t("import.finish.title")} tone="info">
          <s-paragraph>{t("import.finish.body")}</s-paragraph>
          <s-link href="/app/setup">{t("import.finish.link")}</s-link>
        </s-banner>
      ) : null}

      {data.category ? (
        <s-section>
          <div className="ss-hero">
            <span className="ss-hero-eyebrow">{t("import.templateTitle", { category: categoryLabel })}</span>
            <p className="ss-hero-text">{t("import.templateBody", { category: categoryLabel })}</p>
            <div className="ss-inline-actions" style={{ marginTop: 10 }}>
              <a className="ss-link-button ss-link-button-light" href={`/templates/${data.category}`} download>
                {t("import.templateLink")}
              </a>
            </div>
          </div>
        </s-section>
      ) : null}

      <s-section heading={t("import.sectionFile")}>
        <s-paragraph>{t("import.body")}</s-paragraph>
        <s-paragraph color="subdued">{t("import.limits")}</s-paragraph>
        {actionData?.error ? (
          <s-banner heading={t("import.errorHeading")} tone="critical">
            <s-paragraph>{actionData.error}</s-paragraph>
          </s-banner>
        ) : null}
        {data.suppliers.length === 0 ? (
          <s-paragraph>
            {t("import.needSupplier")}{" "}
            <s-link href="/app/suppliers">{t("import.addSupplier")}</s-link>
          </s-paragraph>
        ) : (
          <Form method="post" encType="multipart/form-data">
            <s-stack direction="block" gap="base">
              <s-select label={t("import.supplier")} name="supplierId" value={data.supplierId || ""}>
                {data.suppliers.map((supplier) => (
                  <s-option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </s-option>
                ))}
              </s-select>
              <label className="ss-file-drop" htmlFor="catalog-file">
                <span className="ss-label">{t("import.fileLabel")}</span>
                <input
                  id="catalog-file"
                  type="file"
                  name="file"
                  accept=".csv,.tsv,.txt,.xml,.json,.jsonl,.ndjson,.xlsx,.xlsm,.xls,.zip,.edi,.edifact,.x12,.832,.846,.888"
                />
              </label>
              <label htmlFor="catalog-paste">
                <span className="ss-label">{t("import.pasteLabel")}</span>
                <textarea
                  id="catalog-paste"
                  className="ss-textarea"
                  name="catalog"
                  rows={8}
                />
              </label>
              <s-button type="submit" variant="primary">
                {t("import.previewMap")}
              </s-button>
            </s-stack>
          </Form>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
