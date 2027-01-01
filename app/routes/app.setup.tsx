import { useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Link, useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { CATEGORY_PRESETS, buildProductModel } from "../models/category-presets";
import {
  DEFAULT_MARKUP_PERCENT,
  OTHER_SUPPLIER,
  resolveSupplierChoice,
  suppliersForCategory,
} from "../models/supplier-presets";
import {
  asStringArray,
  canVisitStep,
  isCategory,
  isIdentifier,
  isWizardStep,
  stepIndex,
  WIZARD_STEPS,
  type WizardStep,
} from "../models/catalog.types";
import {
  completeOnboarding,
  getOrCreateProfile,
  saveWizardStep,
} from "../models/shop-profile.server";
import { useI18n } from "../i18n/I18nProvider";
import { attrLabel } from "../i18n/labels";
import type { MessageKey } from "../i18n/en";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const requested = new URL(request.url).searchParams.get("step") || profile.onboardingStep;
  const parsed = isWizardStep(requested) ? requested : "category";
  const saved = isWizardStep(profile.onboardingStep) ? profile.onboardingStep : "category";
  const step = canVisitStep(saved, parsed, profile.onboardingDone) ? parsed : saved;

  const category = isCategory(profile.category) ? profile.category : null;
  const supplierChoice = resolveSupplierChoice(category, profile.supplierName);
  const identifier = isIdentifier(profile.identifier) ? profile.identifier : null;
  const model =
    category && identifier
      ? buildProductModel({
          category,
          enabledAxes: asStringArray(profile.enabledAxes),
          customAxis: profile.customAxis,
          identifier,
        })
      : null;

  return {
    step,
    stepNumber: WIZARD_STEPS.indexOf(step) + 1,
    stepCount: WIZARD_STEPS.length,
    category,
    enabledAxes: asStringArray(profile.enabledAxes),
    customAxis: profile.customAxis,
    identifier: profile.identifier,
    priceSource: profile.priceSource,
    markupPercent: profile.markupPercent,
    priceEnding: profile.priceEnding,
    inventoryBuffer: profile.inventoryBuffer,
    supplierName: profile.supplierName,
    supplierOptions: [...suppliersForCategory(category)],
    supplierChoice: supplierChoice.choice,
    supplierCustomName: supplierChoice.customName,
    fileType: profile.fileType,
    inventoryMode: profile.inventoryMode,
    shopifyStatus: profile.shopifyStatus,
    presetAxes: category ? CATEGORY_PRESETS[category].axes : [],
    presetMetafields: category ? CATEGORY_PRESETS[category].metafields : [],
    model,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const step = String(form.get("step") || "");
  if (step === "review") {
    const result = await completeOnboarding(session.shop);
    if (result.error) return { error: result.error, next: null };
    return { error: null, next: null, done: true };
  }
  const result = await saveWizardStep(session.shop, step, form);
  if (result.error || !result.next) {
    return { error: result.error || "Could not save this step.", next: null };
  }
  return { error: null, next: result.next };
};

export default function Setup() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const [step, setStep] = useState<WizardStep>(data.step);
  const [appliedResult, setAppliedResult] = useState<typeof fetcher.data>();
  const { t } = useI18n();
  if (fetcher.data && fetcher.data !== appliedResult) {
    setAppliedResult(fetcher.data);
    if (fetcher.data.next) setStep(fetcher.data.next);
  }

  const label = t(`setup.step.${step}.label` as MessageKey);
  const title = t(`setup.step.${step}.title` as MessageKey);
  const body = t(`setup.step.${step}.body` as MessageKey);
  const currentIndex = stepIndex(step);
  const previous = currentIndex > 0 ? WIZARD_STEPS[currentIndex - 1] : null;
  const saving = fetcher.state !== "idle";
  const done = Boolean(fetcher.data?.done);

  return (
    <s-page heading={t("setup.heading")}>
      {fetcher.data?.error ? (
        <s-banner heading={t("setup.checkStep")} tone="critical">
          <s-paragraph>{fetcher.data.error}</s-paragraph>
        </s-banner>
      ) : done ? (
        <s-banner heading={t("setup.savedBanner.title")} tone="success">
          <s-paragraph>{t("setup.savedBanner.body")}</s-paragraph>
        </s-banner>
      ) : (
        <s-banner heading={t("setup.infoBanner.title")} tone="info">
          <s-paragraph>{t("setup.infoBanner.body")}</s-paragraph>
        </s-banner>
      )}
      <s-section>
        <div className="ss-stepper">
          {WIZARD_STEPS.map((entry) => (
            <span
              key={entry}
              className={`ss-step-dot ${
                entry === step
                  ? "ss-step-dot-active"
                  : stepIndex(entry) < currentIndex
                    ? "ss-step-dot-done"
                    : ""
              }`}
            >
              {t(`setup.step.${entry}.label` as MessageKey)}
            </span>
          ))}
        </div>
        <s-stack direction="block" gap="base">
          <s-text type="strong" tone="info">
            {t("setup.progress", {
              current: currentIndex + 1,
              total: data.stepCount,
              label,
            })}
          </s-text>
          <s-paragraph color="subdued">
            {t("setup.quickQuestions", { count: data.stepCount })}
          </s-paragraph>
          {done ? (
            <s-stack direction="block" gap="base">
              <s-heading>{t("setup.done.title")}</s-heading>
              <s-paragraph>{t("setup.done.body")}</s-paragraph>
              <s-stack direction="inline" gap="base">
                <s-button variant="primary" href="/app/import">
                  {t("setup.importCatalog")}
                </s-button>
                {data.category ? (
                  <s-button href={`/templates/${data.category}`}>
                    {t("setup.template")}
                  </s-button>
                ) : null}
              </s-stack>
            </s-stack>
          ) : (
            <s-stack direction="block" gap="base">
              <s-heading>{title}</s-heading>
              <s-paragraph color="subdued">{body}</s-paragraph>
              <fetcher.Form method="post" key={step}>
                <input type="hidden" name="step" value={step} />
                <s-stack direction="block" gap="base">
                  <StepFields data={data} step={step} />
                  <s-stack direction="inline" gap="base">
                    {previous ? (
                      <s-button
                        type="button"
                        variant="tertiary"
                        disabled={saving}
                        onClick={() => setStep(previous)}
                      >
                        {t("common.back")}
                      </s-button>
                    ) : null}
                    <s-button
                      type="submit"
                      variant="primary"
                      {...(saving ? { loading: true } : {})}
                    >
                      {step === "review" ? t("common.finish") : t("common.continue")}
                    </s-button>
                  </s-stack>
                </s-stack>
              </fetcher.Form>
            </s-stack>
          )}
        </s-stack>
      </s-section>
    </s-page>
  );
}

function SupplierFields({
  data,
}: {
  data: ReturnType<typeof useLoaderData<typeof loader>>;
}) {
  const { t } = useI18n();
  const [choice, setChoice] = useState(data.supplierChoice);
  const [customName, setCustomName] = useState(data.supplierCustomName);

  return (
    <s-stack direction="block" gap="base">
      <s-select
        label={t("setup.supplier")}
        name="supplierChoice"
        value={choice}
        details={t("setup.supplierHint")}
        onChange={(event) => setChoice(event.currentTarget.value)}
        onInput={(event) => setChoice(event.currentTarget.value)}
      >
        {data.supplierOptions.map((name) => (
          <s-option key={name} value={name}>
            {name}
          </s-option>
        ))}
        <s-option value={OTHER_SUPPLIER}>{t("common.other")}</s-option>
      </s-select>
      {choice === OTHER_SUPPLIER ? (
        <s-text-field
          label={t("setup.supplierName")}
          name="supplierName"
          value={customName}
          onChange={(event) => setCustomName(event.currentTarget.value)}
          onInput={(event) => setCustomName(event.currentTarget.value)}
        />
      ) : null}
    </s-stack>
  );
}

function StepFields({
  data,
  step,
}: {
  data: ReturnType<typeof useLoaderData<typeof loader>>;
  step: WizardStep;
}) {
  const { t, messages } = useI18n();

  if (step === "category") {
    return (
      <div className="ss-cat-grid">
        {Object.entries(CATEGORY_PRESETS).map(([value, preset]) => (
          <label key={value} className="ss-cat-card">
            <input
              type="radio"
              name="category"
              value={value}
              defaultChecked={(data.category || "pet") === value}
            />
            <span className="ss-cat-card-body">
              <strong>{t(`category.${value}` as MessageKey)}</strong>
              <span>{t(`category.${value}.desc` as MessageKey)}</span>
              <span className="ss-pills">
                {preset.axes.map((axis) => (
                  <span key={axis.key} className="ss-pill">
                    {attrLabel(messages, axis.key, axis.label)}
                  </span>
                ))}
                {preset.metafields.slice(0, 3).map((metafield) => (
                  <span key={metafield.key} className="ss-pill ss-pill-subtle">
                    {attrLabel(messages, metafield.key, metafield.name)}
                  </span>
                ))}
              </span>
            </span>
          </label>
        ))}
      </div>
    );
  }

  if (step === "variants") {
    if (data.category === "general") {
      return (
        <s-text-field
          label={t("setup.customAxis")}
          name="customAxis"
          value={data.customAxis}
          details={t("setup.customAxisHint")}
        />
      );
    }
    return (
      <div className="ss-checkbox-grid" key={data.category || "preset"}>
        {data.presetAxes.map((axis) => (
          <label key={axis.key} className="ss-checkbox-card">
            <input
              type="checkbox"
              name="axes"
              value={axis.key}
              defaultChecked={data.enabledAxes.includes(axis.key)}
            />
            {attrLabel(messages, axis.key, axis.label)}
          </label>
        ))}
      </div>
    );
  }

  if (step === "identifier") {
    return (
      <s-select label={t("setup.matchKey")} name="identifier" value={data.identifier || "gtin"}>
        <s-option value="gtin">{t("setup.match.gtin")}</s-option>
        <s-option value="sku">{t("setup.match.sku")}</s-option>
        <s-option value="both">{t("setup.match.both")}</s-option>
      </s-select>
    );
  }

  if (step === "price") {
    return (
      <s-stack direction="block" gap="base">
        <s-select
          label={t("setup.priceSource")}
          name="priceSource"
          value={data.priceSource || "retail"}
        >
          <s-option value="retail">{t("setup.price.retail")}</s-option>
          <s-option value="cost_plus">{t("setup.price.costPlus")}</s-option>
          <s-option value="map">{t("setup.price.map")}</s-option>
        </s-select>
        <s-text-field
          label={t("setup.markup")}
          name="markupPercent"
          value={
            data.markupPercent == null
              ? String(DEFAULT_MARKUP_PERCENT)
              : String(data.markupPercent)
          }
          details={t("setup.markupHint")}
        />
        <s-select
          label={t("setup.priceEnding")}
          name="priceEnding"
          value={data.priceEnding || "none"}
          details={t("setup.priceEndingHint")}
        >
          <s-option value="none">{t("setup.ending.none")}</s-option>
          <s-option value="99">{t("setup.ending.99")}</s-option>
          <s-option value="95">{t("setup.ending.95")}</s-option>
          <s-option value="whole">{t("setup.ending.whole")}</s-option>
        </s-select>
      </s-stack>
    );
  }

  if (step === "supplier") {
    return (
      <SupplierFields
        key={`${data.category ?? "general"}:${data.supplierName}`}
        data={data}
      />
    );
  }

  if (step === "file") {
    return (
      <s-select label={t("setup.fileType")} name="fileType" value={data.fileType || "either"}>
        <s-option value="either">{t("setup.file.auto")}</s-option>
        <s-option value="csv">{t("setup.file.csv")}</s-option>
        <s-option value="xlsx">{t("setup.file.xlsx")}</s-option>
        <s-option value="xml">{t("setup.file.xml")}</s-option>
        <s-option value="json">{t("setup.file.json")}</s-option>
        <s-option value="jsonl">{t("setup.file.jsonl")}</s-option>
        <s-option value="edi832">{t("setup.file.edi832")}</s-option>
        <s-option value="edi846">{t("setup.file.edi846")}</s-option>
        <s-option value="edi888">{t("setup.file.edi888")}</s-option>
        <s-option value="edifact">{t("setup.file.edifact")}</s-option>
      </s-select>
    );
  }

  if (step === "inventory") {
    return (
      <s-stack direction="block" gap="base">
        <s-select
          label={t("setup.inventory")}
          name="inventoryMode"
          value={data.inventoryMode || "catalog_only"}
        >
          <s-option value="import">{t("setup.inventory.import")}</s-option>
          <s-option value="catalog_only">{t("setup.inventory.catalogOnly")}</s-option>
        </s-select>
        <s-text-field
          label={t("setup.inventoryBuffer")}
          name="inventoryBuffer"
          value={String(data.inventoryBuffer ?? 0)}
          details={t("setup.inventoryBufferHint")}
        />
      </s-stack>
    );
  }

  if (step === "status") {
    return (
      <s-select
        label={t("setup.status")}
        name="shopifyStatus"
        value={data.shopifyStatus || "draft"}
      >
        <s-option value="draft">{t("setup.status.draft")}</s-option>
        <s-option value="active">{t("setup.status.active")}</s-option>
      </s-select>
    );
  }

  return (
    <div className="ss-stack">
      {data.model ? (
        <div className="ss-card">
          <p className="ss-card-title">
            <span className={`ss-pill ss-pill-${data.model.category}`}>
              {t(`category.${data.model.category}` as MessageKey)}
            </span>
          </p>
          <p className="ss-card-text">
            {t("setup.review.axes", {
              value:
                data.model.axes.length > 0
                  ? data.model.axes
                      .map((axis) => attrLabel(messages, axis.key, axis.label))
                      .join(", ")
                  : t("common.none"),
            })}
          </p>
          <p className="ss-card-text">
            {t("setup.review.required", {
              value: data.model.requiredFields.join(", "),
            })}
          </p>
          <p className="ss-card-text">
            {t("setup.review.metafields", {
              value:
                data.model.metafields.length > 0
                  ? data.model.metafields
                      .map((field) => attrLabel(messages, field.key, field.name))
                      .join(", ")
                  : t("common.none"),
            })}
          </p>
          <div className="ss-inline-actions">
            <a className="ss-link-button" href={`/templates/${data.model.category}`} download>
              {t("setup.template")}
            </a>
            <Link className="ss-link-button ss-link-button-light" to="/app/import">
              {t("setup.importCatalog")}
            </Link>
          </div>
        </div>
      ) : (
        <s-paragraph>{t("setup.review.hint")}</s-paragraph>
      )}
    </div>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
