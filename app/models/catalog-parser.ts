import type { RawCatalogRow } from "./catalog.types";
import { isFileType } from "./catalog.types";
import { parseCsvCatalog } from "./csv-catalog";
import { parseEdi832 } from "./edi832";
import { parseEdi846 } from "./edi846";
import { parseEdi888 } from "./edi888";
import { parseEdifactCatalog } from "./edifact";
import { parseHtmlTableCatalog } from "./html-catalog";
import { parseJsonCatalog, parseJsonLinesCatalog } from "./json-catalog";
import {
  isXlsxWorkbook,
  parseSpreadsheetMlCatalog,
  parseXlsxCatalog,
} from "./xlsx-catalog";
import { parseXmlCatalog } from "./xml-catalog";
import { isZipBytes, readZipEntries, readZipEntry } from "./zip";

export type CatalogFormat =
  | "edi832"
  | "edi846"
  | "edi888"
  | "edifact"
  | "csv"
  | "xlsx"
  | "html"
  | "xml"
  | "json"
  | "jsonl";

export type ParsedCatalog = {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
  format: CatalogFormat;
};

const FORMAT_ORDER: CatalogFormat[] = [
  "csv",
  "xlsx",
  "html",
  "xml",
  "json",
  "jsonl",
  "edi832",
  "edi846",
  "edi888",
  "edifact",
];

const ZIP_FEED_EXTENSIONS = [
  ".csv",
  ".tsv",
  ".txt",
  ".xlsx",
  ".xlsm",
  ".xml",
  ".json",
  ".jsonl",
  ".ndjson",
  ".edi",
  ".edifact",
  ".x12",
  ".832",
  ".846",
  ".888",
];

function isSpreadsheetMl(text: string) {
  return /urn:schemas-microsoft-com:office:spreadsheet/i.test(text) &&
    /<(?:ss:)?Workbook[\s>]/i.test(text);
}

export function detectCatalogFormat(content: string | Uint8Array): CatalogFormat {
  if (content instanceof Uint8Array) {
    return isXlsxWorkbook(content) ? "xlsx" : "csv";
  }
  const trimmed = content.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return "csv";
  if (trimmed.startsWith("<")) {
    if (isSpreadsheetMl(trimmed)) return "xlsx";
    if (/<table[\s>]/i.test(trimmed) && /<tr[\s>]/i.test(trimmed)) {
      return "html";
    }
    return "xml";
  }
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
    if (content instanceof Uint8Array) {
      if (isXlsxWorkbook(content)) return parseXlsxCatalog(content);
      return {
        rows: [],
        errors: ["File is not a valid XLSX workbook."],
        sourceKeys: [],
      };
    }
    if (isSpreadsheetMl(content)) return parseSpreadsheetMlCatalog(content);
    return parseXlsxCatalog(new Uint8Array());
  }
  const text =
    content instanceof Uint8Array ? new TextDecoder().decode(content) : content;
  if (format === "xml") return parseXmlCatalog(text);
  if (format === "html") return parseHtmlTableCatalog(text);
  if (format === "json") return parseJsonCatalog(text);
  if (format === "jsonl") return parseJsonLinesCatalog(text);
  if (format === "edi832") return parseEdi832(text);
  if (format === "edi846") return parseEdi846(text);
  if (format === "edi888") return parseEdi888(text);
  if (format === "edifact") return parseEdifactCatalog(text);
  return parseCsvCatalog(text);
}

function parseZipCatalog(bytes: Uint8Array, preferred: string): ParsedCatalog {
  let entries;
  try {
    entries = readZipEntries(bytes);
  } catch (error) {
    return {
      rows: [] as RawCatalogRow[],
      errors: [
        error instanceof Error
          ? `Could not read the ZIP archive: ${error.message}`
          : "Could not read the ZIP archive.",
      ],
      sourceKeys: [] as string[],
      format: "csv" as CatalogFormat,
    };
  }
  const candidates = entries
    .filter((entry) => !entry.name.endsWith("/"))
    .filter((entry) => !entry.name.startsWith("__MACOSX/"))
    .filter((entry) => !entry.name.split("/").pop()?.startsWith("."))
    .filter((entry) => {
      const lower = entry.name.toLowerCase();
      return ZIP_FEED_EXTENSIONS.some((extension) => lower.endsWith(extension));
    })
    .sort((a, b) => b.uncompressedSize - a.uncompressedSize);

  if (candidates.length === 0) {
    return {
      rows: [] as RawCatalogRow[],
      errors: [
        "ZIP archive did not contain a supported catalog file (CSV, XLSX, XML, JSON, JSONL, or EDI).",
      ],
      sourceKeys: [] as string[],
      format: "csv" as CatalogFormat,
    };
  }

  const tried: string[] = [];
  for (const entry of candidates.slice(0, 5)) {
    let innerBytes: Uint8Array;
    try {
      innerBytes = readZipEntry(bytes, entry);
    } catch (error) {
      tried.push(
        error instanceof Error ? error.message : "Could not read a ZIP entry.",
      );
      continue;
    }
    if (isZipBytes(innerBytes) && !isXlsxWorkbook(innerBytes)) {
      // Skip nested archives; one level is enough for supplier feeds.
      continue;
    }
    const innerName = entry.name.split("/").pop()?.toLowerCase() || "";
    const explicitXlsx =
      innerName.endsWith(".xlsx") || innerName.endsWith(".xlsm");
    let parsed: ParsedCatalog;
    if (explicitXlsx) {
      parsed = isXlsxWorkbook(innerBytes)
        ? {
            ...parseXlsxCatalog(innerBytes),
            errors: [],
            format: "xlsx" as CatalogFormat,
          }
        : parseCatalog(innerBytes, preferred);
    } else if (preferred !== "either" && preferred !== "xlsx") {
      parsed = parseCatalog(innerBytes, preferred);
    } else {
      parsed = parseCatalog(innerBytes, "either");
    }
    if (parsed.rows.length > 0) return parsed;
    tried.push(parsed.errors[0] || `Could not read ${entry.name}.`);
  }
  return {
    rows: [] as RawCatalogRow[],
    errors: [
      tried[0] ||
        "ZIP archive did not contain a readable catalog file.",
    ],
    sourceKeys: [] as string[],
    format: "csv" as CatalogFormat,
  };
}

export function parseCatalog(content: string | Uint8Array, fileType: string): ParsedCatalog {
  const preferred = isFileType(fileType) ? fileType : "either";

  if (content instanceof Uint8Array) {
    if (isXlsxWorkbook(content)) {
      const parsed = parseXlsxCatalog(content);
      return {
        ...parsed,
        errors: parsed.rows.length > 0 ? [] : parsed.errors,
        format: "xlsx" as CatalogFormat,
      };
    }
    if (isZipBytes(content)) {
      return parseZipCatalog(content, preferred);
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
      ? [
          detected,
          ...FORMAT_ORDER.filter(
            (format) =>
              format !== detected && !(detected !== "csv" && format === "csv"),
          ),
        ]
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
