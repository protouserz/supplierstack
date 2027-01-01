import { useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData } from "react-router";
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

const STEP_COPY: Record<WizardStep, { label: string; title: string; body: string }> = {
  category: {
    label: "Category",
    title: "What are you selling?",
    body: "We use this to choose the variant options and extra fields for your catalog.",
  },
  variants: {
    label: "Variants",
    title: "How do items vary?",
    body: "Turn off any option that does not apply. Rows that share a style become one product.",
  },
  identifier: {
    label: "Match key",
    title: "How should we match products?",
    body: "A later import updates the same Shopify product when this identifier matches.",
  },
  price: {
    label: "Price",
    title: "Which price should Shopify use?",
    body: "Cost plus markup needs a cost column. The markup starts at 25%.",
  },
  supplier: {
    label: "Supplier",
    title: "Who is the first supplier?",
    body: "We start with common suppliers for this category. Choose Other to enter a different name.",
  },
  file: {
    label: "Catalog file",
    title: "What catalog files will you upload?",
    body: "SupplierStack reads CSV, XML, X12 832 price catalogs, and X12 846 inventory advice — and can auto-detect the format.",
  },
  inventory: {
    label: "Inventory",
    title: "Should we import quantities?",
    body: "Quantities are written to your primary Shopify location when the file includes them.",
  },
  status: {
    label: "Status",
    title: "How should new products be created?",
    body: "Drafts stay hidden on the storefront until you publish them in Shopify.",
  },
  review: {
    label: "Review",
    title: "Review the product model",
    body: "The next import maps supplier rows onto this model and creates Shopify products.",
  },
};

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
    supplierName: profile.supplierName,
    supplierOptions: [...suppliersForCategory(category)],
    supplierChoice: supplierChoice.choice,
    supplierCustomName: supplierChoice.customName,
    fileType: profile.fileType,
    inventoryMode: profile.inventoryMode,
    shopifyStatus: profile.shopifyStatus,
    presetAxes: category ? CATEGORY_PRESETS[category].axes : [],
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
  if (fetcher.data && fetcher.data !== appliedResult) {
    setAppliedResult(fetcher.data);
    if (fetcher.data.next) setStep(fetcher.data.next);
  }

  const copy = STEP_COPY[step];
  const currentIndex = stepIndex(step);
  const previous = currentIndex > 0 ? WIZARD_STEPS[currentIndex - 1] : null;
  const saving = fetcher.state !== "idle";

  const done = Boolean(fetcher.data?.done);

  return (
    <s-page heading="Set up your catalog">
      {fetcher.data?.error ? (
        <s-banner heading="Check this step" tone="critical">
          <s-paragraph>{fetcher.data.error}</s-paragraph>
        </s-banner>
      ) : done ? (
        <s-banner heading="Product model saved" tone="success">
          <s-paragraph>
            Import a supplier catalog next. The field map uses this model.
          </s-paragraph>
        </s-banner>
      ) : (
        <s-banner heading="We save each answer" tone="info">
          <s-paragraph>
            Start now and import when you are ready. After the last question, this model is ready for a supplier catalog.
          </s-paragraph>
        </s-banner>
      )}
      <s-section>
        <s-stack direction="block" gap="base">
          <s-text type="strong" tone="info">
            {`Step ${currentIndex + 1} of ${data.stepCount} · ${copy.label}`}
          </s-text>
          <s-heading>Set up your catalog</s-heading>
          <s-paragraph color="subdued">
            {data.stepCount} quick questions. Answer one at a time.
          </s-paragraph>
          {done ? (
            <s-stack direction="block" gap="base">
              <s-heading>Your catalog model is ready</s-heading>
              <s-paragraph>
                Import a supplier file next. Products are saved in the app and created in Shopify.
              </s-paragraph>
              <s-button variant="primary" href="/app/import">
                Import catalog
              </s-button>
            </s-stack>
          ) : (
            <s-stack direction="block" gap="base">
              <s-heading>{copy.title}</s-heading>
              <s-paragraph color="subdued">{copy.body}</s-paragraph>
              <fetcher.Form method="post">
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
                        Back
                      </s-button>
                    ) : null}
                    <s-button type="submit" variant="primary" {...(saving ? { loading: true } : {})}>
                      {step === "review" ? "Finish setup" : "Continue"}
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
  const [choice, setChoice] = useState(data.supplierChoice);
  const [customName, setCustomName] = useState(data.supplierCustomName);

  return (
    <s-stack direction="block" gap="base">
      <s-select
        label="Supplier"
        name="supplierChoice"
        value={choice}
        details="Common suppliers for this category. Choose Other to enter a different name."
        onChange={(event) => setChoice(event.currentTarget.value)}
        onInput={(event) => setChoice(event.currentTarget.value)}
      >
        {data.supplierOptions.map((name) => (
          <s-option key={name} value={name}>
            {name}
          </s-option>
        ))}
        <s-option value={OTHER_SUPPLIER}>Other</s-option>
      </s-select>
      {choice === OTHER_SUPPLIER ? (
        <s-text-field
          label="Supplier name"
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
  if (step === "category") {
    return (
      <s-select label="Category" name="category" value={data.category || "pet"}>
        {Object.entries(CATEGORY_PRESETS).map(([value, preset]) => (
          <s-option key={value} value={value}>
            {preset.label}
          </s-option>
        ))}
      </s-select>
    );
  }

  if (step === "variants") {
    if (data.category === "general") {
      return (
        <s-text-field
          label="Custom variant axis"
          name="customAxis"
          value={data.customAxis}
          details="Leave blank if each row is its own product. Example: Scent"
        />
      );
    }
    return (
      <s-stack direction="block" gap="base">
        {data.presetAxes.map((axis) => (
          <s-checkbox
            key={axis.key}
            label={axis.label}
            name="axes"
            value={axis.key}
            {...(data.enabledAxes.includes(axis.key) ? { checked: true } : {})}
          />
        ))}
      </s-stack>
    );
  }

  if (step === "identifier") {
    return (
      <s-select label="Match key" name="identifier" value={data.identifier || "gtin"}>
        <s-option value="gtin">GTIN / UPC</s-option>
        <s-option value="sku">Supplier SKU</s-option>
        <s-option value="both">GTIN, then supplier SKU</s-option>
      </s-select>
    );
  }

  if (step === "price") {
    return (
      <s-stack direction="block" gap="base">
        <s-select label="Selling price" name="priceSource" value={data.priceSource || "retail"}>
          <s-option value="retail">Catalog retail</s-option>
          <s-option value="cost_plus">Cost plus markup</s-option>
          <s-option value="map">MAP, then retail</s-option>
        </s-select>
        <s-text-field
          label="Markup percent"
          name="markupPercent"
          value={
            data.markupPercent == null
              ? String(DEFAULT_MARKUP_PERCENT)
              : String(data.markupPercent)
          }
          details="Used when the selling price is cost plus markup. Defaults to 25%."
        />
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
      <s-select label="Catalog file" name="fileType" value={data.fileType || "either"}>
        <s-option value="either">Auto-detect (CSV, XML, 832, 846)</s-option>
        <s-option value="csv">CSV</s-option>
        <s-option value="xml">XML</s-option>
        <s-option value="edi832">X12 832 price catalog</s-option>
        <s-option value="edi846">X12 846 inventory advice</s-option>
      </s-select>
    );
  }

  if (step === "inventory") {
    return (
      <s-select
        label="Inventory"
        name="inventoryMode"
        value={data.inventoryMode || "catalog_only"}
      >
        <s-option value="import">Import quantity when the file has it</s-option>
        <s-option value="catalog_only">Catalog only</s-option>
      </s-select>
    );
  }

  if (step === "status") {
    return (
      <s-select
        label="Shopify status"
        name="shopifyStatus"
        value={data.shopifyStatus || "draft"}
      >
        <s-option value="draft">Create as draft</s-option>
        <s-option value="active">Create as active</s-option>
      </s-select>
    );
  }

  return (
    <s-stack direction="block" gap="base">
      {data.model ? (
        <>
          <s-paragraph>
            Category: {CATEGORY_PRESETS[data.model.category].label}
          </s-paragraph>
          <s-paragraph>
            Variant axes:{" "}
            {data.model.axes.length > 0
              ? data.model.axes.map((axis) => axis.label).join(", ")
              : "None"}
          </s-paragraph>
          <s-paragraph>Required: {data.model.requiredFields.join(", ")}</s-paragraph>
          <s-paragraph>
            Metafields:{" "}
            {data.model.metafields.length > 0
              ? data.model.metafields.map((field) => field.name).join(", ")
              : "None"}
          </s-paragraph>
        </>
      ) : (
        <s-paragraph>Answer the earlier questions to preview the model.</s-paragraph>
      )}
    </s-stack>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
