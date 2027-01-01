import type { HeadersFunction } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticateSessionlessWebhook } from "./webhook-hmac.server";

export const headers: HeadersFunction = (headersArgs) => {
  const merged = new Headers(boundary.headers(headersArgs));
  merged.set("X-Robots-Tag", "noindex, nofollow");
  return merged;
};

export const loader = () =>
  new Response("Method Not Allowed", {
    status: 405,
    statusText: "Method Not Allowed",
  });

export function webhookOk() {
  return new Response(null, { status: 200 });
}

export { authenticateSessionlessWebhook };
