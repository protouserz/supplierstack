import type { ActionFunctionArgs } from "react-router";
import prisma from "../db.server";
import {
  authenticateSessionlessWebhook,
  headers,
  loader,
  webhookOk,
} from "../utils/webhooks.server";

export { headers, loader };

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticateSessionlessWebhook(request);

  if (process.env.NODE_ENV !== "production") {
    console.log(`Received ${topic} webhook for ${shop}`);
  }

  // Shopify revokes the token on uninstall, so Admin API cleanup cannot run
  // here. Drop OAuth sessions now. Catalog configuration is kept briefly so a
  // quick reinstall restores merchant work; shop/redact removes it within 48h.
  await prisma.session.deleteMany({ where: { shop } });
  return webhookOk();
};
