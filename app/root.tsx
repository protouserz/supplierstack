import type { LinksFunction } from "react-router";
import {
  data,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useRouteError,
} from "react-router";
import appStyles from "./styles/app.css?url";
import { I18nProvider } from "./i18n/I18nProvider";
import {
  isRtlLocale,
  localeCookie,
  localeFromRequest,
  messagesFor,
} from "./i18n/index";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: appStyles },
];

export const loader = ({ request }: { request: Request }) => {
  const url = new URL(request.url);
  const needsAppBridge =
    url.pathname.startsWith("/app") ||
    url.pathname.startsWith("/auth") ||
    url.searchParams.has("host") ||
    url.searchParams.get("embedded") === "1";
  const locale = localeFromRequest(request);
  const payload = {
    apiKey: needsAppBridge ? process.env.SHOPIFY_API_KEY || "" : "",
    locale,
  };
  const hasLocaleParam =
    url.searchParams.has("locale") || url.searchParams.has("lang");
  if (hasLocaleParam) {
    return data(payload, {
      headers: { "Set-Cookie": localeCookie(locale) },
    });
  }
  return payload;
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
  const { apiKey, locale } = useLoaderData<typeof loader>();
  const messages = messagesFor(locale);
  const dir = isRtlLocale(locale) ? "rtl" : "ltr";
  return (
    <html lang={locale} dir={dir}>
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
        <I18nProvider locale={locale} messages={messages}>
          <Outlet />
        </I18nProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}
