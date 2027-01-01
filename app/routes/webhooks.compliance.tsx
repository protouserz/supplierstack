import type { ActionFunctionArgs } from "react-router";
import { redactShopRecords } from "../models/redact.server";
import {
  authenticateSessionlessWebhook,
  headers,
  loader,
  webhookOk,
} from "../utils/webhooks.server";

export { headers, loader };

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticateSessionlessWebhook(request);

  if (topic === "customers/data_request" || topic === "customers/redact") {
    // SupplierStack only stores merchant catalog and session data; it never
    // receives or stores customer PII from orders or checkouts.
    if (process.env.NODE_ENV !== "production") {
      console.log(`Acknowledged ${topic} for ${shop} — no customer PII stored`);
    }
  }

  if (topic === "shop/redact") {
    const shopDomain =
      typeof payload.shop_domain === "string" ? payload.shop_domain : shop;
    await redactShopRecords(shopDomain);
  }

  return webhookOk();
};

