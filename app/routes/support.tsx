import type { MetaFunction } from "react-router";

export const meta: MetaFunction = () => [
  { title: "Support — SupplierStack" },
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
        with your store domain, supplier format (CSV, XML, X12 832 or 846), and
        the import file name. We usually reply within one business day.
      </p>
      <h2>Common fixes</h2>
      <ul>
        <li>Check the field map preview before importing; warnings list rows that need attention.</li>
        <li>Use the import History page to retry failed products or download an error report.</li>
        <li>For price/stock feeds, set the supplier sync policy to price &amp; inventory only.</li>
      </ul>
    </main>
  );
}
