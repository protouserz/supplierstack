import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";
import { runFeedAutomation } from "../models/feed-sync.server";

export async function action({ request }: ActionFunctionArgs) {
  const secret = process.env.CRON_SECRET || "";
  if (!secret) {
    return Response.json(
      { ok: false, error: "CRON_SECRET is not configured on the server." },
      { status: 503 },
    );
  }
  const header = request.headers.get("authorization") || "";
  const provided = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : (request.headers.get("x-cron-secret") || "").trim();
  if (!safeEqual(provided, secret)) {
    return Response.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  try {
    const summary = await runFeedAutomation();
    return Response.json({ ok: true, summary });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Feed automation failed.",
      },
      { status: 500 },
    );
  }
}

export async function loader() {
  return Response.json({ ok: false, error: "Use POST." }, { status: 405 });
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
