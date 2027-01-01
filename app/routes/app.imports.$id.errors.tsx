import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { asStringArray } from "../models/catalog.types";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const catalogImport = await prisma.catalogImport.findFirst({
    where: { id: params.id, shop: session.shop },
    include: { supplier: { select: { name: true } } },
  });
  if (!catalogImport) throw new Response("Import not found", { status: 404 });

  const failedProducts = await prisma.supplierProduct.findMany({
    where: {
      shop: session.shop,
      supplierId: catalogImport.supplierId,
      lastSeenImportId: catalogImport.id,
      syncError: { not: null },
    },
    orderBy: { title: "asc" },
    select: { title: true, matchKey: true, syncError: true },
  });

  const rows: string[][] = [
    ["type", "reference", "message"],
    ...failedProducts.map((product) => [
      "product_sync_error",
      `${product.title} (${product.matchKey})`,
      product.syncError || "",
    ]),
    ...asStringArray(catalogImport.errors).map((message) => ["import_error", catalogImport.fileName, message]),
    ...asStringArray(catalogImport.warnings).map((message) => ["warning", catalogImport.fileName, message]),
    ...asStringArray(catalogImport.safetyFlags).map((message) => ["safety_flag", catalogImport.fileName, message]),
  ];

  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new Response(`\uFEFF${csv}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="supplierstack-import-${catalogImport.id}.csv"`,
      "Cache-Control": "no-store",
    },
  });
};

function csvCell(value: string) {
  let text = value ?? "";
  // Avoid CSV formula injection when merchants open the report in Excel/Sheets.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
