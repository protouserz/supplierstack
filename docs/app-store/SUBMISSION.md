# SupplierStack — App Store submission

Use this document for the Shopify Dev Dashboard / Partner Dashboard submission.

- Production URL: https://supplierstack.jitechnologysolutions.com
- Health: https://supplierstack.jitechnologysolutions.com/health
- Privacy policy: https://supplierstack.jitechnologysolutions.com/privacy
- Support page: https://supplierstack.jitechnologysolutions.com/support
- Support email: info@jitechnologysolutions.com
- Demo screencast: https://supplierstack.jitechnologysolutions.com/supplierstack-demo.mp4
- Dev Dashboard app: https://dev.shopify.com/dashboard/225145646/apps/429281017857
- Client ID: `0adff16452c28003f53a95c5807e2adf`
- Test store: https://supplierstack-dev.myshopify.com (app pre-installed)

## Pre-submission checklist

### Code, config, and hosting

- [x] HTTPS production URL on the custom domain (valid TLS certificate)
- [x] Active config version `supplierstack-6` with custom-domain URLs and redirects
- [x] Compliance webhooks: `customers/data_request`, `customers/redact`, `shop/redact` → `/webhooks/compliance`
- [x] `app/uninstalled` and `app/scopes_update` webhooks
- [x] Least-privilege scopes: `read_products,write_products,read_inventory,write_inventory,read_locations`
- [x] Embedded app with App Bridge v4 + session tokens; no third-party cookie/localStorage auth
- [x] GraphQL Admin API only
- [x] Public landing page has no manual shop-domain entry form; install CTA links to the App Store listing
- [x] Privacy policy live at `/privacy` (lists all stored data and scopes)
- [x] Support page live at `/support` (all supported formats)
- [x] App icon source: `docs/app-store/icon.png` (1200×1200 PNG)
- [x] Listing screenshots: 5 × 1600×900 PNG in `docs/app-store/screenshots/`
- [x] Listing copy: `docs/app-store/LISTING.md`
- [x] No billing logic — app is free to install

### In Dev Dashboard / Partner Dashboard

- [ ] Switch distribution to **Public** (Distribution → Public → Confirm; requires Shopify account 2FA)
- [ ] Upload `docs/app-store/icon.png` as the app icon
- [ ] Fill App Store listing content, category, languages, pricing, screenshots
- [ ] Configure and enforce the Admin API **IP allowlist** (Settings → IP allowlist) for the app server egress IP `168.119.108.161/32`
- [ ] Complete automated review checks and submit for review

## Reviewer instructions (paste into App testing information)

```
SupplierStack imports supplier catalogs (CSV, XLSX, XML, JSON, X12 EDI, EDIFACT, ZIP) into Shopify products and variants.

Test store: supplierstack-dev.myshopify.com
SupplierStack is pre-installed. You can also install the app from this listing.

Steps to verify:
1. Open SupplierStack from Apps in the Shopify admin sidebar.
2. Setup: choose a category preset (Pet products, Medical supplies, or Sports equipment) and confirm the product model and variant axes.
3. Import: on the Import page, upload a CSV or other supplier catalog file. Pick the sample file that best matches your test data, review the automatic field map, then continue to the review page.
4. Review: inspect the dry-run diff (new, updated, unchanged items), warnings, and sync policy. Click to create/update the products in Shopify.
5. Confirm the created products and variants appear under Products in the admin.
6. Optional: open Suppliers, add a public supplier feed URL, set a sync policy, and run a feed preview/sync.
7. Optional: open History to see the import run, product statuses, error report download, and retry controls.

Permissions: read_products, write_products, read_inventory, write_inventory, read_locations — used only to create/update catalog products, variants, and inventory quantities at the store location.

Protected customer data: Not requested. The app never reads or stores customer names, emails, addresses, orders, or payment data.

Uninstall: OAuth sessions are removed immediately; a shop/redact compliance webhook deletes stored app data within 48 hours.

Privacy: https://supplierstack.jitechnologysolutions.com/privacy
Support: https://supplierstack.jitechnologysolutions.com/support
```

## Review-submission notes

- App name: `SupplierStack` (matches `shopify.app.toml` and config version `supplierstack-6`).
- Scopes declared in `supplierstack-6`: `read_products`, `write_products`, `read_inventory`, `write_inventory`, `read_locations`. Inventory and location scopes are required for the inventory quantity sync policy (`inventorySetQuantities` at the primary location).
- Support email `info@jitechnologysolutions.com` contains no "Shopify" string.
- Tracking: optional GA4 property for the listing can be added later under Tracking information without blocking submission.

## Deploy and verify

```bash
cd ~/Projects/supplierstack
npm run typecheck && npm test
npm run build
git add -A && git commit -m "..." && git push
# Trigger Coolify deployment (POST /api/v1/deploy?uuid=f2hmdfekt9oabc7b4da7tnos)
curl -s https://supplierstack.jitechnologysolutions.com/health
```

Validate Shopify config changes (only if `shopify.app.toml` changes):

```bash
npm run deploy   # requires an authenticated Shopify CLI session
```

## Submission steps in Dev Dashboard

1. Open https://dev.shopify.com/dashboard/225145646/apps/429281017857/distribution
2. Select **Public** and click **Confirm** (Shopify asks for account verification).
3. Open the App Store listing editor and paste fields from `docs/app-store/LISTING.md`.
4. Upload `docs/app-store/icon.png` under Settings → App details → Upload icon.
5. Upload the 5 screenshots from `docs/app-store/screenshots/` in numeric order.
6. Under Settings → IP allowlist → Create policy, allow `168.119.108.161/32` for Admin API and enable **Enforce IP allowlist**.
7. Complete the automated review checks and click **Submit for review**.

Typical Shopify review time: 3–10 business days after automated checks pass.
