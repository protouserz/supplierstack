import { createElement, type ReactNode } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";

import { authenticate } from "../shopify.server";

function AppNav({ children }: { children: ReactNode }) {
  return createElement("s-app-nav" as unknown as "div", null, children);
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return { apiKey: process.env.SHOPIFY_API_KEY || "" };
};

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();

  return (
    <AppProvider apiKey={apiKey}>
      <AppNav>
        <s-link href="/app">Home</s-link>
        <s-link href="/app/suppliers">Suppliers</s-link>
        <s-link href="/app/import">Import</s-link>
        <s-link href="/app/imports">History</s-link>
        <s-link href="/app/setup">Setup</s-link>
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
