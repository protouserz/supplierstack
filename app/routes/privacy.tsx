import type { MetaFunction } from "react-router";

export const meta: MetaFunction = () => [
  { title: "Privacy Policy — SupplierStack" },
];

export default function Privacy() {
  return (
    <main style={{ maxWidth: "48rem", margin: "2rem auto", padding: "0 1.25rem", fontFamily: "Inter, system-ui, sans-serif", lineHeight: 1.6 }}>
      <h1>SupplierStack Privacy Policy</h1>
      <p>
        SupplierStack is a Shopify app that imports supplier catalogs (CSV, XML,
        X12 832/846) into a merchant&apos;s Shopify store using a product model
        the merchant configures.
      </p>
      <h2>Data we store</h2>
      <ul>
        <li>Store domain and OAuth session data needed to access the Shopify Admin API.</li>
        <li>Merchant setup answers (category, variant axes, pricing rules, supplier names, feed URLs, sync policies).</li>
        <li>Uploaded catalog files, mapped catalog rows, and Shopify product/variant IDs created or updated by the app.</li>
      </ul>
      <p>
        We do not store customer names, emails, addresses, order details, or
        payment data. The app requests only <code>read_products</code> and{" "}
        <code>write_products</code> scopes.
      </p>
      <h2>Retention and deletion</h2>
      <p>
        App data is removed within 48 hours after a <code>shop/redact</code>{" "}
        compliance webhook from Shopify. Uninstalling the app removes OAuth
        sessions immediately and retains configuration briefly so a reinstall
        can restore it.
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
