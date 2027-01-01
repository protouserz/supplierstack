import type { MetaFunction } from "react-router";

export const meta: MetaFunction = () => [
  { title: "Support — SupplierStack" },
  { name: "description", content: "Get help with SupplierStack supplier catalog imports and Shopify product sync." },
];

export default function Support() {
  return (
    <main style={{ maxWidth: "48rem", margin: "2rem auto", padding: "0 1.25rem", fontFamily: "Inter, system-ui, sans-serif", lineHeight: 1.6 }}>
      <h1>SupplierStack Support</h1>
      <p>
        Need help mapping a supplier file or fixing a sync? Email{" "}
        <a href="mailto:info@jitechnologysolutions.com">
          info@jitechnologysolutions.com
        </a>{" "}
        with your store domain, supplier format (CSV, TSV, XLSX, XML, HTML,
        JSON, JSON Lines, X12 832/846/888, EDIFACT PRICAT/INVRPT, or ZIP), and
        the import file name. We usually reply within one business day.
      </p>
      <h2>Common fixes</h2>
      <ul>
        <li>Check the field map preview before importing; warnings list rows that need attention.</li>
        <li>Use the import History page to retry failed products or download an error report.</li>
        <li>For price/stock feeds, set the supplier sync policy to price &amp; inventory only.</li>
        <li>If a feed URL fails, confirm it is a public HTTPS URL returning the catalog file directly.</li>
      </ul>
      <h2>Setup guides</h2>
      <p>
        Category starter templates are available for pet products, medical
        supplies, and sports equipment on the SupplierStack home page.
      </p>
    </main>
  );
}
