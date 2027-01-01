import type { RawCatalogRow } from "./catalog.types";

function decodeEntities(value: string) {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    ndash: "-",
    mdash: "-",
  };
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, decimal: string) => {
      const code = Number.parseInt(decimal, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => named[name.toLowerCase()] ?? match);
}

function cellText(html: string) {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses HTML tables, which many suppliers export with an .xls or .html
 * extension from their "Export to Excel" buttons.
 */
export function parseHtmlTableCatalog(text: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const tables = text.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  let best: string[][] = [];
  for (const table of tables) {
    const rawRows = table.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    const rows: string[][] = [];
    for (const rawRow of rawRows) {
      const rawCells =
        rawRow.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/gi) ?? [];
      if (rawCells.length === 0) continue;
      const cells: string[] = [];
      for (const rawCell of rawCells) {
        const text = cellText(rawCell);
        const match = rawCell.match(/colspan\s*=\s*["']?(\d+)/i);
        const span = Math.min(Math.max(Number(match?.[1] ?? 1) || 1, 1), 50);
        cells.push(text);
        for (let extra = 1; extra < span; extra += 1) cells.push("");
      }
      if (cells.some((cell) => cell.trim())) rows.push(cells);
    }
    if (rows.length > best.length) best = rows;
  }
  if (best.length === 0) {
    return {
      rows: [],
      errors: ["HTML file did not contain a readable table."],
      sourceKeys: [],
    };
  }
  const first = best[0] ?? [];
  const width = Math.max(...best.map((row) => row.length), first.length);
  if (width === 0 || best.length < 2) {
    return {
      rows: [],
      errors: ["HTML table did not contain a header row and at least one product row."],
      sourceKeys: [],
    };
  }
  const baseHeaders = Array.from({ length: width }, (_, index) => {
    const header = (first[index] ?? "").trim();
    return header || `Column ${index + 1}`;
  });
  const counts = new Map<string, number>();
  const headers = baseHeaders.map((header) => {
    const count = (counts.get(header) ?? 0) + 1;
    counts.set(header, count);
    return count === 1 ? header : `${header}_${count}`;
  });
  const rows = best.slice(1).map((cells) => {
    const values: Record<string, string> = {};
    headers.forEach((header, index) => {
      values[header] = (cells[index] ?? "").trim();
    });
    return { values };
  });
  return { rows, errors: [], sourceKeys: [...new Set(headers)] };
}
