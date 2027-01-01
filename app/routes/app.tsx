import { createElement, type ReactNode } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";

import { authenticate } from "../shopify.server";
import { useI18n } from "../i18n/I18nProvider";

function AppNav({ children }: { children: ReactNode }) {
  return createElement("s-app-nav" as unknown as "div", null, children);
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return { apiKey: process.env.SHOPIFY_API_KEY || "" };
};

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();
  const { t } = useI18n();

  return (
    <AppProvider apiKey={apiKey}>
      <AppNav>
        <s-link href="/app">{t("app.nav.home")}</s-link>
        <s-link href="/app/suppliers">{t("app.nav.suppliers")}</s-link>
        <s-link href="/app/import">{t("app.nav.import")}</s-link>
        <s-link href="/app/imports">{t("app.nav.history")}</s-link>
        <s-link href="/app/setup">{t("app.nav.setup")}</s-link>
      </AppNav>
      <Outlet />
    </AppProvider>
  );
}

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
