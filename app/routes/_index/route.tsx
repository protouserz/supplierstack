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
          an EDI 832 or CSV catalog into your store.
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
            <strong>Field map</strong>. 832 segments and CSV columns map onto
            that model before anything is saved.
          </li>
          <li>
            <strong>Shopify drafts</strong>. Confirmed products are stored in
            the app database and created in Shopify.
          </li>
        </ul>
      </div>
    </div>
  );
}
