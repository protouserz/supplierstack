import type { RawCatalogRow } from "./catalog.types";
import { isFileType } from "./catalog.types";
import { parseCsvCatalog } from "./csv-catalog";
import { parseEdi832 } from "./edi832";
import { parseEdi846 } from "./edi846";
import { parseEdi888 } from "./edi888";
import { parseEdifactPricat } from "./edifact";
import { parseJsonCatalog, parseJsonLinesCatalog } from "./json-catalog";
import { parseXlsxCatalog, isXlsxBytes } from "./xlsx-catalog";
import { parseXmlCatalog } from "./xml-catalog";

export type CatalogFormat =
  | "edi832"
  | "edi846"
  | "edi888"
  | "edifact"
  | "csv"
  | "xlsx"
  | "xml"
  | "json"
  | "jsonl";

const FORMAT_ORDER: CatalogFormat[] = [
  "csv",
  "xlsx",
  "xml",
  "json",
  "jsonl",
  "edi832",
  "edi846",
  "edi888",
  "edifact",
];

export function detectCatalogFormat(content: string | Uint8Array): CatalogFormat {
  if (content instanceof Uint8Array) {
    return isXlsxBytes(content) ? "xlsx" : "csv";
  }
  const trimmed = content.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return "csv";
  if (trimmed.startsWith("<")) return "xml";
  if (
    /^UNA/.test(trimmed) ||
    /^UNB[+:]/.test(trimmed) ||
    /\bUNH[+:]/.test(trimmed)
  ) {
    return "edifact";
  }
  if (/^ISA/.test(trimmed) || /\bST\*8(?:32|46|88)\b/.test(trimmed) || /\bLIN\*/.test(trimmed)) {
    if (/\bST*846\b/.test(trimmed)) return "edi846";
    if (/\bST*888\b/.test(trimmed)) return "edi888";
    if (/\bST*832\b/.test(trimmed)) return "edi832";
    if (/\bQTY\*/.test(trimmed) && !/\bCTP\*/.test(trimmed)) return "edi846";
    return "edi832";
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      JSON.parse(trimmed);
      return "json";
    } catch {
      const lines = trimmed
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (
        lines.length > 1 &&
        lines.every((line) => line.startsWith("{") || line.startsWith("["))
      ) {
        return "jsonl";
      }
      return "json";
    }
  }
  return "csv";
}

function parseAs(
  format: CatalogFormat,
  content: string | Uint8Array,
): { rows: RawCatalogRow[]; errors: string[]; sourceKeys: string[] } {
  if (format === "xlsx") {
    if (!(content instanceof Uint8Array)) {
      return {
        rows: [],
        errors: ["Excel files must be uploaded as .xlsx workbooks."],
        sourceKeys: [],
      };
    }
    return parseXlsxCatalog(content);
  }
  const text =
    content instanceof Uint8Array ? new TextDecoder().decode(content) : content;
  if (format === "xml") return parseXmlCatalog(text);
  if (format === "json") return parseJsonCatalog(text);
  if (format === "jsonl") return parseJsonLinesCatalog(text);
  if (format === "edi832") return parseEdi832(text);
  if (format === "edi846") return parseEdi846(text);
  if (format === "edi888") return parseEdi888(text);
  if (format === "edifact") return parseEdifactPricat(text);
  return parseCsvCatalog(text);
}

export function parseCatalog(content: string | Uint8Array, fileType: string) {
  const preferred = isFileType(fileType) ? fileType : "either";

  if (content instanceof Uint8Array) {
    if (isXlsxBytes(content)) {
      const parsed = parseXlsxCatalog(content);
      return {
        ...parsed,
        errors: parsed.rows.length > 0 ? [] : parsed.errors,
        format: "xlsx" as CatalogFormat,
      };
    }
    const sample = content.subarray(0, Math.min(content.length, 1024));
    if (sample.includes(0)) {
      return {
        rows: [] as RawCatalogRow[],
        errors: [
          "That file looks like a legacy Excel or binary workbook. Save it as .xlsx or CSV and try again.",
        ],
        sourceKeys: [] as string[],
        format: "xlsx" as CatalogFormat,
      };
    }
    content = new TextDecoder().decode(content);
  }

  const detected = detectCatalogFormat(content);
  const order: CatalogFormat[] =
    preferred === "either"
      ? [detected, ...FORMAT_ORDER.filter((format) => format !== detected)]
      : [preferred, ...FORMAT_ORDER.filter((format) => format !== preferred)];

  const tried: string[] = [];
  for (const format of order) {
    const result = parseAs(format, content);
    if (result.rows.length > 0) {
      return { ...result, errors: [], format };
    }
    tried.push(result.errors[0] || `Could not read the file as ${format.toUpperCase()}.`);
    // Only fall back to other formats when the supplier is set to auto-detect.
    if (preferred !== "either") break;
  }
  return {
    rows: [] as RawCatalogRow[],
    errors: [tried[0] || "Could not read that catalog."],
    sourceKeys: [] as string[],
    format: detected,
  };
}
