import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useRouteError,
} from "react-router";

export const loader = ({ request }: { request: Request }) => {
  const url = new URL(request.url);
  const needsAppBridge =
    url.pathname.startsWith("/app") ||
    url.pathname.startsWith("/auth") ||
    url.searchParams.has("host") ||
    url.searchParams.get("embedded") === "1";
  return {
    apiKey: needsAppBridge ? process.env.SHOPIFY_API_KEY || "" : "",
  };
};

export function ErrorBoundary() {
  const error = useRouteError();
  const message =
    error instanceof Error
      ? error.message
      : "Something went wrong while loading SupplierStack.";
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>SupplierStack</title>
        <Meta />
        <Links />
      </head>
      <body style={{ fontFamily: "Inter, system-ui, sans-serif", padding: "2rem" }}>
        <h1>Something went wrong</h1>
        <p>{message}</p>
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        {apiKey ? (
          <>
            <link rel="preconnect" href="https://cdn.shopify.com/" />
            <link
              rel="stylesheet"
              href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css"
            />
            <meta name="shopify-api-key" content={apiKey} />
            <script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" />
            <script src="https://cdn.shopify.com/shopifycloud/polaris-2.js" />
          </>
        ) : null}
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}
