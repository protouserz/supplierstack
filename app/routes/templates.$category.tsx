import type { LoaderFunctionArgs } from "react-router";
import { CATEGORY_PRESETS, sampleCsvForCategory } from "../models/category-presets";

/** Public download endpoint for industry starter templates. */
export const loader = async ({ params }: LoaderFunctionArgs) => {
  const category = params.category || "";
  const csv = sampleCsvForCategory(category);
  if (!csv) throw new Response("Template not found", { status: 404 });
  const preset = CATEGORY_PRESETS[category as keyof typeof CATEGORY_PRESETS];
  return new Response(`\uFEFF${csv}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${preset.templateFileName}"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
};
