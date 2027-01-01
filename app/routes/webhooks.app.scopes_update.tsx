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
  const { payload } = await authenticateSessionlessWebhook(request);
  if (!Array.isArray(payload.current)) return webhookOk();
  const current = payload.current.filter(
    (scope): scope is string => typeof scope === "string",
  );
  const shop =
    typeof payload.shop_domain === "string" ? payload.shop_domain : "";
  if (shop) {
    await prisma.session.updateMany({
      where: { shop },
      data: { scope: current.toString() },
    });
  }
  return webhookOk();
};
