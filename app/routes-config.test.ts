import { describe, expect, it } from "vitest";
import { flatRoutes } from "@react-router/fs-routes";
import { matchRoutes, type RouteObject } from "react-router";
import path from "node:path";

async function getRoutes() {
  (globalThis as unknown as { __reactRouterAppDirectory: string }).__reactRouterAppDirectory = path.join(process.cwd(), "app");
  return (await flatRoutes()) as unknown as RouteObject[];
}

describe("route configuration", () => {
  it("keeps the import review page out of the /app/import layout", async () => {
    const routes = await getRoutes();
    const matches = matchRoutes(routes, "/app/import/import-123") ?? [];
    const ids = matches.map((match) => match.route.id);

    expect(ids).toContain("routes/app.import_.$id");
    // A sibling route is required: app.import.tsx renders no <Outlet />, so
    // nesting the review route under it made /app/import/:id show the upload form.
    expect(ids).not.toContain("routes/app.import");
  });

  it("matches every app and template link target", async () => {
    const routes = await getRoutes();
    const targets = [
      "/",
      "/auth/login",
      "/privacy",
      "/support",
      "/templates/pet",
      "/templates/medical",
      "/templates/sports",
      "/app",
      "/app/setup",
      "/app/suppliers",
      "/app/suppliers/supplier-123",
      "/app/import",
      "/app/import/import-123",
      "/app/imports",
      "/app/imports/import-123/errors",
    ];

    for (const target of targets) {
      expect(matchRoutes(routes, target)?.length ?? 0, target).toBeGreaterThan(0);
    }
  });
});
