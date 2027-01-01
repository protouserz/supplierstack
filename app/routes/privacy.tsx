import type { MetaFunction } from "react-router";

export const meta: MetaFunction = () => [
  { title: "Privacy Policy — SupplierStack" },
  { name: "description", content: "How SupplierStack handles merchant and Shopify store data." },
];

export default function Privacy() {
  return (
    <main style={{ maxWidth: "48rem", margin: "2rem auto", padding: "0 1.25rem", fontFamily: "Inter, system-ui, sans-serif", lineHeight: 1.6 }}>
      <h1>SupplierStack Privacy Policy</h1>
      <p>
        SupplierStack is a Shopify app that imports supplier catalogs (CSV, TSV,
        XLSX, XML, HTML, JSON, JSON Lines, X12 832/846/888, EDIFACT
        PRICAT/INVRPT, and ZIP archives) into a merchant&apos;s Shopify store
        using a product model and field mapping the merchant configures.
      </p>
      <h2>Data we store</h2>
      <ul>
        <li>Store domain and OAuth session data needed to access the Shopify Admin API.</li>
        <li>Merchant setup answers (category, variant axes, pricing rules, supplier names, feed URLs, sync policies).</li>
        <li>Uploaded catalog files, mapped catalog rows, and Shopify product/variant IDs created or updated by the app.</li>
        <li>Import history, sync logs, and error reports needed to show progress and retry failed rows.</li>
      </ul>
      <p>
        We do not store customer names, emails, addresses, order details, or
        payment data, and we do not read orders or customers. The app requests
        only the scopes needed to manage catalog products and stock:{" "}
        <code>read_products</code>, <code>write_products</code>,{" "}
        <code>read_inventory</code>, <code>write_inventory</code>, and{" "}
        <code>read_locations</code>.
      </p>
      <h2>How data is used</h2>
      <p>
        Catalog data is used only to preview imports, create or update Shopify
        products and variants, set inventory quantities at the store&apos;s
        location, and show import status inside the app. Supplier feed URLs are
        fetched directly by the app server on the merchant&apos;s behalf.
      </p>
      <h2>Retention and deletion</h2>
      <p>
        App data is removed within 48 hours after a <code>shop/redact</code>{" "}
        compliance webhook from Shopify. Uninstalling the app removes OAuth
        sessions immediately and retains configuration briefly so a reinstall
        can restore it. Merchants can request deletion of all SupplierStack data
        at any time by emailing the address below.
      </p>
      <h2>Contact</h2>
      <p>
        Questions or deletion requests:{" "}
        <a href="mailto:info@jitechnologysolutions.com">
          info@jitechnologysolutions.com
        </a>
      </p>
    </main>
  );
}
