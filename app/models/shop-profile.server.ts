import prisma from "../db.server";
import { buildProductModel, CATEGORY_PRESETS } from "./category-presets";
import {
  advanceStep,
  asStringArray,
  isCategory,
  isFileType,
  isIdentifier,
  isInventoryMode,
  isPriceEnding,
  isPriceSource,
  isShopifyStatus,
  type FileType,
} from "./catalog.types";
import { DEFAULT_MARKUP_PERCENT, supplierNameFromChoice } from "./supplier-presets";

export async function getOrCreateProfile(shop: string) {
  return prisma.shopProfile.upsert({
    where: { shop },
    create: { shop },
    update: {},
  });
}

export async function getProductModel(shop: string) {
  return prisma.productModel.findUnique({ where: { shop } });
}

export async function saveWizardStep(shop: string, step: string, form: FormData) {
  const profile = await getOrCreateProfile(shop);

  if (step === "category") {
    const category = String(form.get("category") || "");
    if (!isCategory(category)) return { error: "Choose a category." };
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        category,
        enabledAxes: CATEGORY_PRESETS[category].axes.map((axis) => axis.key),
        customAxis: category === "general" ? "" : profile.customAxis,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "variants"),
      },
    });
    return { error: null, next: "variants" as const };
  }

  if (step === "variants") {
    if (!isCategory(profile.category)) {
      return { error: "Choose a category first." };
    }
    const customAxis = String(form.get("customAxis") || "").trim();
    const enabledAxes =
      profile.category === "general"
        ? []
        : form.getAll("axes").map(String);
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        enabledAxes,
        customAxis,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "identifier"),
      },
    });
    return { error: null, next: "identifier" as const };
  }

  if (step === "identifier") {
    const identifier = String(form.get("identifier") || "");
    if (!isIdentifier(identifier)) return { error: "Choose how products should match." };
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        identifier,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "price"),
      },
    });
    return { error: null, next: "price" as const };
  }

  if (step === "price") {
    const priceSource = String(form.get("priceSource") || "");
    if (!isPriceSource(priceSource)) return { error: "Choose a selling price." };
    const markupRaw = String(form.get("markupPercent") || "").trim();
    let markupPercent: number | null = null;
    if (priceSource === "cost_plus") {
      const markup = markupRaw === "" ? DEFAULT_MARKUP_PERCENT : Number(markupRaw);
      if (!Number.isFinite(markup) || markup < 0) {
        return { error: "Enter a markup percent of zero or more." };
      }
      markupPercent = markup;
    }
    const priceEndingRaw = String(form.get("priceEnding") || "none");
    const priceEnding = isPriceEnding(priceEndingRaw) ? priceEndingRaw : "none";
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        priceSource,
        markupPercent,
        priceEnding,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "supplier"),
      },
    });
    return { error: null, next: "supplier" as const };
  }

  if (step === "supplier") {
    const category = isCategory(profile.category) ? profile.category : null;
    const supplierName = supplierNameFromChoice(
      category,
      String(form.get("supplierChoice") || ""),
      String(form.get("supplierName") || ""),
    );
    if (!supplierName) return { error: "Enter the supplier name." };
    const renamed = await renameSetupSupplier(shop, profile.supplierName, supplierName, profile.fileType);
    if (renamed.error) return renamed;
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        supplierName,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "file"),
      },
    });
    return { error: null, next: "file" as const };
  }

  if (step === "file") {
    const fileType = String(form.get("fileType") || "");
    if (!isFileType(fileType)) return { error: "Choose a catalog file type." };
    if (profile.supplierName) {
      await prisma.supplier.updateMany({
        where: { shop, name: profile.supplierName },
        data: { fileType },
      });
    }
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        fileType,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "inventory"),
      },
    });
    return { error: null, next: "inventory" as const };
  }

  if (step === "inventory") {
    const inventoryMode = String(form.get("inventoryMode") || "");
    if (!isInventoryMode(inventoryMode)) {
      return { error: "Choose whether to import quantities." };
    }
    const bufferRaw = String(form.get("inventoryBuffer") || "0").trim();
    const inventoryBuffer = bufferRaw === "" ? 0 : Number(bufferRaw);
    if (!Number.isInteger(inventoryBuffer) || inventoryBuffer < 0 || inventoryBuffer > 1_000_000) {
      return { error: "Safety stock buffer must be a whole number of zero or more." };
    }
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        inventoryMode,
        inventoryBuffer,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "status"),
      },
    });
    return { error: null, next: "status" as const };
  }

  if (step === "status") {
    const shopifyStatus = String(form.get("shopifyStatus") || "");
    if (!isShopifyStatus(shopifyStatus)) {
      return { error: "Choose how new Shopify products should be created." };
    }
    await prisma.shopProfile.update({
      where: { shop },
      data: {
        shopifyStatus,
        onboardingDone: false,
        onboardingStep: advanceStep(profile.onboardingStep, "review"),
      },
    });
    return { error: null, next: "review" as const };
  }

  return { error: "Unknown setup step." };
}

export async function completeOnboarding(shop: string) {
  const profile = await getOrCreateProfile(shop);
  if (
    !isCategory(profile.category) ||
    !isIdentifier(profile.identifier) ||
    !isPriceSource(profile.priceSource) ||
    !isFileType(profile.fileType) ||
    !isInventoryMode(profile.inventoryMode) ||
    !profile.supplierName
  ) {
    return { error: "Finish the earlier questions before creating the product model." };
  }

  const model = buildProductModel({
    category: profile.category,
    enabledAxes: asStringArray(profile.enabledAxes),
    customAxis: profile.customAxis,
    identifier: profile.identifier,
  });

  await prisma.productModel.upsert({
    where: { shop },
    create: {
      shop,
      axes: model.axes,
      fields: model.requiredFields,
      metafields: model.metafields,
    },
    update: {
      axes: model.axes,
      fields: model.requiredFields,
      metafields: model.metafields,
    },
  });
  await prisma.shopProfile.update({
    where: { shop },
    data: { onboardingDone: true, onboardingStep: "review" },
  });
  return { error: null };
}

async function renameSetupSupplier(
  shop: string,
  previousName: string,
  nextName: string,
  fileType: string,
) {
  const supplierFileType: FileType = isFileType(fileType) ? fileType : "either";
  const named = await prisma.supplier.findUnique({
    where: { shop_name: { shop, name: nextName } },
  });
  if (previousName && previousName !== nextName) {
    const previous = await prisma.supplier.findUnique({
      where: { shop_name: { shop, name: previousName } },
    });
    if (previous && named && named.id !== previous.id) {
      return { error: "A supplier with that name already exists." };
    }
    if (previous) {
      await prisma.supplier.update({
        where: { id: previous.id },
        data: { name: nextName, fileType: supplierFileType },
      });
      return { error: null };
    }
  }
  if (!named) {
    await prisma.supplier.create({
      data: { shop, name: nextName, fileType: supplierFileType },
    });
  }
  return { error: null };
}
