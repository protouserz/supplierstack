-- Industry presets for pet products, medical supplies, and sports equipment.
-- Adds optional charm pricing and a safety-stock buffer for imports.

ALTER TABLE "ShopProfile"
  ADD COLUMN "priceEnding" TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN "inventoryBuffer" INTEGER NOT NULL DEFAULT 0;
