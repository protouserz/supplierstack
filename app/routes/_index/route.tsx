import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Sell supplier catalogs in Shopify</h1>
        <p className={styles.text}>
          SupplierStack asks what you sell, builds a product model, and imports
          supplier catalogs (CSV/TSV, XML, X12 832, and X12 846) into your store
          with previews, safety checks, and scheduled feed sync.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Setup questionnaire</strong>. Category, variants, price, and
            identifiers shape the product model.
          </li>
          <li>
            <strong>Field map &amp; preview</strong>. Columns, XML paths, and
            EDI segments map onto that model before anything is saved, with
            price-drop and bulk-stock safety flags.
          </li>
          <li>
            <strong>Policy-driven sync</strong>. Create or update products in
            batches, sync prices and stock without overwriting descriptions, or
            adopt existing products by SKU/GTIN instead of creating duplicates.
          </li>
        </ul>
      </div>
    </div>
  );
}
