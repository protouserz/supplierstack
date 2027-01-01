# SupplierStack

Shopify app that imports supplier catalogs into a product model chosen during setup.

Merchants answer a short questionnaire (category, variant axes, identifier, price, supplier, file type, inventory, and Shopify status). The app turns those answers into a product model, maps an uploaded X12 832 or CSV catalog onto it, saves the products in Postgres, and creates them in Shopify.

## Setup

1. Install dependencies: `npm install`
2. Start Postgres: `docker compose up -d`
3. Copy env: `cp .env.example .env`
4. Apply the schema: `npx prisma migrate deploy`
5. Link this app to your Shopify Partner org: `shopify app config link`
6. Run it: `npm run dev`

Scopes are `read_products` and `write_products`. Postgres is exposed on port **5433** so it can run beside other local databases.

## Merchant flow

1. Open the app and finish **Setup**.
2. Add suppliers, or use the supplier created during setup.
3. **Import** an 832 or CSV file, confirm the field map, and import.
4. Products land in the app database and are created in Shopify as drafts unless setup chose active.

Re-imports match on the identifier chosen in setup (GTIN, supplier SKU, or GTIN then SKU).
