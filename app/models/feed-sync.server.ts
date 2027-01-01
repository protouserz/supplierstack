import prisma from "../db.server";
import { unauthenticated } from "../shopify.server";
import {
  commitCatalogImport,
  createCatalogPreview,
  MAX_CATALOG_CHARS,
  modelDefinition,
} from "./catalog-import.server";
import { processImportBatch, type AdminGraphql } from "./shopify-sync.server";
import { validatePublicFeedUrl } from "./url-safety";
import { isXlsxWorkbook } from "./xlsx-catalog";
import { isZipBytes } from "./zip";

export async function fetchSupplierFeed(url: string): Promise<{
  text?: string;
  bytes?: Uint8Array;
  fileName?: string;
  error?: string;
}> {
  const normalized = url.trim();
  if (!normalized) return { error: "Add a feed URL first." };
  if (!/^https?:\/\//i.test(normalized)) {
    return { error: "Feed URL must start with http:// or https://." };
  }

  const headers: Record<string, string> = {
    accept:
      "application/json,application/xml,text/xml,text/csv,application/edi-x12,text/plain,*/*;q=0.8",
    "user-agent": "SupplierStack/1.0 (+https://supplierstack.jitechnologysolutions.com)",
  };
  let currentUrl = normalized;
  let fileName = `supplier-feed-${new Date().toISOString().slice(0, 10)}.txt`;
  try {
    const initial = new URL(normalized);
    if (initial.username || initial.password) {
      const credentials = `${decodeURIComponent(initial.username)}:${decodeURIComponent(initial.password)}`;
      headers.authorization = `Basic ${Buffer.from(credentials).toString("base64")}`;
    }
    const pathName = initial.pathname.split("/").filter(Boolean).pop();
    if (pathName && /\.(csv|tsv|json|jsonl|ndjson|xml|xlsx|xlsm|zip|edi|edifact|txt|x12)$/i.test(pathName)) {
      fileName = decodeURIComponent(pathName);
    }

    const signal = AbortSignal.timeout(25_000);
    let response: Response | null = null;
    for (let hop = 0; hop < 5; hop += 1) {
      const safe = await validatePublicFeedUrl(currentUrl);
      if (safe.error || !safe.url) {
        return { error: safe.error || "Feed URL is not allowed." };
      }
      // Never send credentials embedded in the URL or an Authorization header
      // to a different host after a redirect.
      const requestUrl = new URL(safe.url.toString());
      requestUrl.username = "";
      requestUrl.password = "";
      const sameOrigin = hop === 0;
      const requestHeaders = { ...headers };
      if (!sameOrigin) delete requestHeaders.authorization;

      let attempt: Response;
      try {
        attempt = await fetch(requestUrl.toString(), {
          headers: requestHeaders,
          redirect: "manual",
          signal,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Feed request failed.";
        return { error: `Could not download the feed: ${message}` };
      }
      if (attempt.status >= 300 && attempt.status < 400) {
        const location = attempt.headers.get("location");
        if (!location) return { error: `Feed URL returned HTTP ${attempt.status} without a redirect target.` };
        try {
          currentUrl = new URL(location, requestUrl).toString();
        } catch {
          return { error: "Feed URL redirected to an invalid URL." };
        }
        continue;
      }
      response = attempt;
      break;
    }
    if (!response) return { error: "Feed URL redirected too many times." };
    if (!response.ok) {
      return { error: `Feed URL returned HTTP ${response.status}.` };
    }
    const contentLength = Number(response.headers.get("content-length") || "0");
    if (contentLength > MAX_CATALOG_CHARS) {
      return { error: "Feed file is larger than 15 MB and was not downloaded." };
    }
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > MAX_CATALOG_CHARS) {
      return { error: "Feed file is larger than 15 MB and was not imported." };
    }
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const looksLikeXlsx =
      isXlsxWorkbook(buffer) ||
      /\.(xlsx|xlsm)$/i.test(fileName) ||
      contentType.includes("spreadsheetml");
    if (looksLikeXlsx) {
      return {
        bytes: buffer,
        fileName: /\.(xlsx|xlsm)$/i.test(fileName) ? fileName : `${fileName}.xlsx`,
      };
    }
    if (isZipBytes(buffer) || /\.zip$/i.test(fileName) || contentType.includes("application/zip")) {
      return {
        bytes: buffer,
        fileName: /\.zip$/i.test(fileName) ? fileName : `${fileName}.zip`,
      };
    }
    const text = new TextDecoder().decode(buffer);
    if (!text.trim()) return { error: "Feed file is empty." };
    return { text, fileName };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Feed URL is not valid.";
    return { error: `Could not read the feed URL: ${message}` };
  }
}

export async function pullSupplierFeedPreview(shop: string, supplierId: string) {
  const supplier = await prisma.supplier.findFirst({ where: { id: supplierId, shop } });
  if (!supplier) return { error: "Choose a supplier." };
  if (!supplier.feedUrl.trim()) return { error: "Add a feed URL in supplier settings first." };
  const profile = await prisma.shopProfile.findUnique({ where: { shop } });
  const model = await prisma.productModel.findUnique({ where: { shop } });
  if (!profile?.onboardingDone || !model) {
    return { error: "Finish setup before pulling a supplier feed." };
  }
  const fetched = await fetchSupplierFeed(supplier.feedUrl);
  const content = fetched.text ?? fetched.bytes;
  if (fetched.error || !content) return { error: fetched.error || "Could not download the feed." };
  const created = await createCatalogPreview({
    shop,
    supplierId,
    fileName: fetched.fileName || "supplier-feed.txt",
    text: content,
    profile,
    model,
    source: "url",
  });
  if (created.error) return { error: created.error };
  await prisma.supplier.update({
    where: { id: supplier.id },
    data: { lastFeedError: null },
  });
  return { error: null, importId: created.importId };
}

export async function runFeedAutomation(options?: {
  deadlineMs?: number;
  intervalMinutes?: number;
}) {
  const deadline = Date.now() + (options?.deadlineMs ?? 110_000);
  const intervalMs = (options?.intervalMinutes ?? 60) * 60_000;
  const summary: {
    supplier: string;
    status: "processed" | "skipped" | "error" | "needs_review";
    message: string;
    importId?: string;
  }[] = [];

  // Resume any chunked imports left in progress by a previous run.
  const inProgress = await prisma.catalogImport.findMany({
    where: { status: "processing" },
    select: { id: true, shop: true, supplierId: true },
    take: 20,
  });
  const resumedShops = new Set(inProgress.map((entry) => entry.shop));
  for (const shop of resumedShops) {
    if (Date.now() > deadline) break;
    let admin: AdminGraphql | null = null;
    for (const entry of inProgress.filter((item) => item.shop === shop)) {
      if (Date.now() > deadline) break;
      try {
        if (!admin) {
          const context = await unauthenticated.admin(shop);
          admin = context.admin as unknown as AdminGraphql;
        }
        const profile = await prisma.shopProfile.findUnique({ where: { shop } });
        const model = await prisma.productModel.findUnique({ where: { shop } });
        const supplier = await prisma.supplier.findUnique({ where: { id: entry.supplierId } });
        const definition = profile && model ? modelDefinition(profile, model) : null;
        if (!profile || !model || !supplier || !definition) continue;
        while (Date.now() < deadline) {
          const batch = await processImportBatch(admin, {
            shop,
            importId: entry.id,
            profile,
            model: definition,
            supplier,
          });
          if (batch.done || batch.error) break;
        }
      } catch (error) {
        summary.push({
          supplier: shop,
          status: "error",
          message: error instanceof Error ? error.message : "Could not resume an import.",
          importId: entry.id,
        });
      }
    }
  }

  const suppliers = await prisma.supplier.findMany({
    where: { autoSync: true, feedUrl: { not: "" } },
    orderBy: { updatedAt: "asc" },
    take: 25,
  });

  for (const supplier of suppliers) {
    if (Date.now() > deadline) break;
    const now = new Date();
    if (supplier.lastAutoSyncAt && now.getTime() - supplier.lastAutoSyncAt.getTime() < intervalMs) {
      summary.push({
        supplier: supplier.name,
        status: "skipped",
        message: "Checked recently; waiting for the next scheduled interval.",
      });
      continue;
    }
    const busy = await prisma.catalogImport.findFirst({
      where: { shop: supplier.shop, supplierId: supplier.id, status: "processing" },
      select: { id: true },
    });
    if (busy) {
      summary.push({
        supplier: supplier.name,
        status: "skipped",
        message: "An import is already running for this supplier.",
      });
      continue;
    }

    const profile = await prisma.shopProfile.findUnique({ where: { shop: supplier.shop } });
    const model = await prisma.productModel.findUnique({ where: { shop: supplier.shop } });
    const definition = profile && model ? modelDefinition(profile, model) : null;
    if (!profile || !model || !definition) {
      await prisma.supplier.update({
        where: { id: supplier.id },
        data: { lastAutoSyncAt: now, lastFeedError: "Finish setup before scheduled feeds can run." },
      });
      summary.push({ supplier: supplier.name, status: "error", message: "Setup is incomplete." });
      continue;
    }

    const fetched = await fetchSupplierFeed(supplier.feedUrl);
    const content = fetched.text ?? fetched.bytes;
    if (fetched.error || !content) {
      const error = fetched.error || "Could not download the feed.";
      await prisma.supplier.update({
        where: { id: supplier.id },
        data: { lastAutoSyncAt: now, lastFeedError: error },
      });
      await prisma.catalogImport.create({
        data: {
          shop: supplier.shop,
          supplierId: supplier.id,
          fileName: fetched.fileName || "supplier-feed.txt",
          format: "auto",
          source: "url",
          status: "failed",
          errors: [error],
          errorCount: 1,
          finishedAt: new Date(),
        },
      });
      summary.push({ supplier: supplier.name, status: "error", message: error });
      continue;
    }

    const preview = await createCatalogPreview({
      shop: supplier.shop,
      supplierId: supplier.id,
      fileName: fetched.fileName || "supplier-feed.txt",
      text: content,
      profile,
      model,
      source: "url",
    });
    if (preview.error || !preview.importId) {
      const error = preview.error || "Could not read the feed.";
      await prisma.supplier.update({
        where: { id: supplier.id },
        data: { lastAutoSyncAt: now, lastFeedError: error },
      });
      summary.push({ supplier: supplier.name, status: "error", message: error });
      continue;
    }

    try {
      const { admin: adminClient } = await unauthenticated.admin(supplier.shop);
      const admin = adminClient as unknown as AdminGraphql;
      const committed = await commitCatalogImport(
        supplier.shop,
        preview.importId,
        {},
        admin,
        { overrideSafety: false, saveFieldMap: false },
      );
      if (committed.error) {
        const message = committed.error;
        await prisma.supplier.update({
          where: { id: supplier.id },
          data: { lastAutoSyncAt: now, lastFeedError: message },
        });
        if (committed.safetyFlags.length > 0) {
          await prisma.catalogImport.update({
            where: { id: preview.importId },
            data: { safetyFlags: committed.safetyFlags },
          });
          summary.push({
            supplier: supplier.name,
            status: "needs_review",
            message,
            importId: preview.importId,
          });
        } else {
          await prisma.catalogImport.update({
            where: { id: preview.importId },
            data: { status: "failed", errors: [message], errorCount: 1, finishedAt: new Date() },
          });
          summary.push({
            supplier: supplier.name,
            status: "error",
            message,
            importId: preview.importId,
          });
        }
        continue;
      }

      await prisma.supplier.update({
        where: { id: supplier.id },
        data: { lastAutoSyncAt: now, lastFeedError: null },
      });

      if ((committed.pending ?? 0) > 0) {
        while (Date.now() < deadline) {
          const batch = await processImportBatch(admin, {
            shop: supplier.shop,
            importId: preview.importId,
            profile,
            model: definition,
            supplier,
          });
          if (batch.done || batch.error) break;
        }
      }
      summary.push({
        supplier: supplier.name,
        status: "processed",
        message: `${committed.productCount} product(s) imported from the feed URL.`,
        importId: preview.importId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Scheduled feed import failed.";
      await prisma.supplier.update({
        where: { id: supplier.id },
        data: { lastAutoSyncAt: now, lastFeedError: message },
      });
      summary.push({ supplier: supplier.name, status: "error", message, importId: preview.importId });
    }
  }

  return summary;
}
