-- SupplierStack v2: sync policy, safety checks, feeds, images, and history.

ALTER TABLE "ShopProfile"
  ADD COLUMN "adoptExisting" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "safetyMinRatio" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  ADD COLUMN "safetyMaxChange" DOUBLE PRECISION NOT NULL DEFAULT 0.8,
  ADD COLUMN "safetyMaxZeroStock" DOUBLE PRECISION NOT NULL DEFAULT 0.5;

ALTER TABLE "Supplier"
  ADD COLUMN "markupPercent" DOUBLE PRECISION,
  ADD COLUMN "syncMode" TEXT NOT NULL DEFAULT 'full',
  ADD COLUMN "missingAction" TEXT NOT NULL DEFAULT 'ignore',
  ADD COLUMN "missingAfterRuns" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "feedUrl" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "autoSync" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lastAutoSyncAt" TIMESTAMP(3),
  ADD COLUMN "lastFeedError" TEXT;

CREATE INDEX "Supplier_autoSync_idx" ON "Supplier"("autoSync");

ALTER TABLE "CatalogImport"
  ADD COLUMN "source" TEXT NOT NULL DEFAULT 'upload',
  ADD COLUMN "createdCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "updatedCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "unchangedCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "skippedCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "warnings" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "safetyFlags" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "overrideSafety" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "createdProductIds" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "updatedProductIds" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "undoneAt" TIMESTAMP(3),
  ADD COLUMN "finishedAt" TIMESTAMP(3);

CREATE INDEX "CatalogImport_shop_createdAt_idx" ON "CatalogImport"("shop", "createdAt");

ALTER TABLE "SupplierProduct"
  ADD COLUMN "descriptionHtml" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "productType" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "tags" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "imageUrls" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "syncError" TEXT,
  ADD COLUMN "lastSyncedAt" TIMESTAMP(3),
  ADD COLUMN "feedStatus" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "missingRuns" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "autoHidden" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lastSeenImportId" TEXT,
  ADD COLUMN "syncPending" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "createdByImportId" TEXT;

CREATE INDEX "SupplierProduct_shop_supplierId_feedStatus_idx"
  ON "SupplierProduct"("shop", "supplierId", "feedStatus");
