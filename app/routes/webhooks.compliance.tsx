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

export async function redactShopRecords(shop: string) {
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { shop } }),
    prisma.catalogImport.deleteMany({ where: { shop } }),
    prisma.supplier.deleteMany({ where: { shop } }),
    prisma.productModel.deleteMany({ where: { shop } }),
    prisma.shopProfile.deleteMany({ where: { shop } }),
  ]);
}
