import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Link, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { CATEGORY_PRESETS } from "../models/category-presets";
import { getOrCreateProfile, getProductModel } from "../models/shop-profile.server";
import { suppliersForCategory } from "../models/supplier-presets";
import { isCategory } from "../models/catalog.types";
import { useI18n } from "../i18n/I18nProvider";
import { attrLabel } from "../i18n/labels";
import type { MessageKey } from "../i18n/en";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const model = await getProductModel(session.shop);
  const [suppliers, products, latestImport] = await Promise.all([
    prisma.supplier.count({ where: { shop: session.shop } }),
    prisma.supplierProduct.count({ where: { shop: session.shop } }),
    prisma.catalogImport.findFirst({
      where: { shop: session.shop },
      orderBy: { createdAt: "desc" },
      include: { supplier: true },
    }),
  ]);
  const category = isCategory(profile.category) ? profile.category : null;
  const preset = category ? CATEGORY_PRESETS[category] : null;
  return {
    onboardingDone: profile.onboardingDone,
    suppliers,
    products,
    category,
    hasModel: Boolean(model),
    presetAxes: preset?.axes ?? [],
    presetMetafields: preset?.metafields ?? [],
    supplierSuggestions: [...suppliersForCategory(category)],
    safety: {
      minRatio: profile.safetyMinRatio,
      maxChange: profile.safetyMaxChange,
    },
    latestImport: latestImport
      ? {
          fileName: latestImport.fileName,
          status: latestImport.status,
          productCount: latestImport.productCount,
          errorCount: latestImport.errorCount,
          supplierName: latestImport.supplier.name,
        }
      : null,
  };
};

function importStatusLabel(status: string, t: ReturnType<typeof useI18n>["t"]) {
  if (status === "preview") return t("history.needsReview");
  if (status === "processing") return t("history.syncing");
  if (status === "imported") return t("history.completed");
  if (status === "failed") return t("history.failed");
  return status;
}

export default function Index() {
  const data = useLoaderData<typeof loader>();
  const { t, messages } = useI18n();
  const categoryLabel = data.category
    ? t(`category.${data.category}` as MessageKey)
    : t("category.general");
  const categoryDesc = data.category
    ? t(`category.${data.category}.desc` as MessageKey)
    : t("category.general.desc");

  return (
    <s-page heading={t("home.heading")}>
      {data.onboardingDone ? (
        <s-button slot="primary-action" href="/app/import" variant="primary">
          {t("home.importCta")}
        </s-button>
      ) : (
        <s-button slot="primary-action" href="/app/setup" variant="primary">
          {t("home.setupCta")}
        </s-button>
      )}

      <s-section>
        <div className="ss-hero">
          <span className="ss-hero-eyebrow">{t("hero.badge")}</span>
          <h2 className="ss-hero-title">{t("hero.title")}</h2>
          <p className="ss-hero-text">
            {t("home.safetyBody", {
              min: Math.round(data.safety.minRatio * 100),
              max: Math.round(data.safety.maxChange * 100),
            })}
          </p>
        </div>
      </s-section>

      {data.onboardingDone ? null : (
        <s-banner heading={t("home.onboarding.title")} tone="info">
          <s-paragraph>{t("home.onboarding.body")}</s-paragraph>
        </s-banner>
      )}

      <s-section heading={t("home.quickTitle")}>
        <div className="ss-grid">
          <Link className="ss-card ss-card-link" to="/app/import">
            <h3 className="ss-card-title">{t("home.quickImportTitle")}</h3>
            <p className="ss-card-text">{t("home.quickImportBody")}</p>
          </Link>
          <Link className="ss-card ss-card-link" to="/app/suppliers">
            <h3 className="ss-card-title">{t("home.quickSuppliersTitle")}</h3>
            <p className="ss-card-text">{t("home.quickSuppliersBody")}</p>
          </Link>
          {data.category ? (
            <a
              className="ss-card ss-card-link"
              href={`/templates/${data.category}`}
              download
            >
              <h3 className="ss-card-title">{t("home.quickTemplateTitle")}</h3>
              <p className="ss-card-text">
                {t("home.quickTemplateBody", { category: categoryLabel })}
              </p>
              <span className="ss-pill">{t("home.quickDownload")}</span>
            </a>
          ) : null}
        </div>
      </s-section>

      <s-section heading={t("home.catalog")}>
        <div className="ss-stat-grid">
          <div className="ss-stat">
            <strong>{data.suppliers}</strong>
            <span>{t("app.nav.suppliers")}</span>
          </div>
          <div className="ss-stat">
            <strong>{data.products}</strong>
            <span>{t("home.productsLabel")}</span>
          </div>
        </div>
        <s-paragraph>
          {t("home.catalogSummary", {
            suppliers: data.suppliers,
            products: data.products,
          })}
        </s-paragraph>
        {data.latestImport ? (
          <s-paragraph>
            {t("home.latestImport", {
              file: data.latestImport.fileName,
              supplier: data.latestImport.supplierName,
              status: importStatusLabel(data.latestImport.status, t),
              products: data.latestImport.productCount,
            })}
            {data.latestImport.errorCount > 0
              ? t("home.latestNotes", { count: data.latestImport.errorCount })
              : ""}
          </s-paragraph>
        ) : (
          <s-paragraph>{t("home.noImport")}</s-paragraph>
        )}
      </s-section>

      {data.category ? (
        <s-section heading={t("home.preset")}>
          <div className="ss-card">
            <div className="ss-pills">
              <span className={`ss-pill ss-pill-${data.category}`}>{categoryLabel}</span>
            </div>
            <p className="ss-card-text">{categoryDesc}</p>
            <hr className="ss-divider" />
            <div>
              <p className="ss-label">{t("home.presetAttributes")}</p>
              <div className="ss-pills">
                {data.presetAxes.map((axis) => (
                  <span key={axis.key} className="ss-pill">
                    {attrLabel(messages, axis.key, axis.label)}
                  </span>
                ))}
                {data.presetMetafields.map((metafield) => (
                  <span key={metafield.key} className="ss-pill ss-pill-subtle">
                    {attrLabel(messages, metafield.key, metafield.name)}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <p className="ss-label">{t("home.presetSuppliers")}</p>
              <p className="ss-card-text">{data.supplierSuggestions.join(" · ")}</p>
            </div>
            {data.hasModel ? (
              <div className="ss-inline-actions">
                <a className="ss-link-button" href={`/templates/${data.category}`} download>
                  {t("verticals.template")}
                </a>
                {data.onboardingDone ? null : (
                  <Link className="ss-link-button ss-link-button-light" to="/app/setup">
                    {t("home.setupCta")}
                  </Link>
                )}
              </div>
            ) : null}
          </div>
        </s-section>
      ) : null}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
