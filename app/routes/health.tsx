import type { LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";

/** Liveness probe for Coolify, uptime monitors and Shopify review checks. */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method !== "GET") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json(
      { ok: true, service: "supplierstack", database: "ok" },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      },
    );
  } catch {
    return Response.json(
      { ok: false, service: "supplierstack", database: "error" },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      },
    );
  }
};
