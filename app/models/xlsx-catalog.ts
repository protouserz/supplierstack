import { inflateRawSync } from "node:zlib";
import { XMLParser } from "fast-xml-parser";
import type { RawCatalogRow } from "./catalog.types";

const MAX_XLSX_XML_BYTES = 50_000_000;

export function isXlsxBytes(bytes: Uint8Array) {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
  );
}

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
};

/**
 * Minimal ZIP reader for XLSX workbooks. XLSX files are zip archives of XML
 * parts; reading them with Node's built-in zlib avoids a large spreadsheet
 * dependency in the server bundle.
 */
function readZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.length - 65_557);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("Invalid XLSX archive (missing zip directory).");

  const entryCount = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (centralOffset >= bytes.length || entryCount > 2000) {
    throw new Error("Invalid XLSX archive (bad zip directory).");
  }

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let offset = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error("Invalid XLSX archive (corrupt zip entry).");
    }
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const nameStart = offset + 46;
    const nameEnd = nameStart + fileNameLength;
    if (nameEnd > bytes.length) {
      throw new Error("Invalid XLSX archive (corrupt file name).");
    }
    const name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    entries.push({ name, method, compressedSize, localHeaderOffset });
    offset = nameEnd + extraLength + commentLength;
  }
  return entries;
}

function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;
  if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) {
    throw new Error("Invalid XLSX archive (missing local header).");
  }
  const fileNameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const start = offset + 30 + fileNameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > bytes.length) {
    throw new Error("Invalid XLSX archive (truncated entry).");
  }
  const compressed = bytes.subarray(start, end);
  if (entry.method === 0) return compressed;
  if (entry.method === 8) {
    try {
      return new Uint8Array(
        inflateRawSync(compressed, { maxOutputLength: MAX_XLSX_XML_BYTES }),
      );
    } catch {
      throw new Error("Could not decompress the XLSX workbook.");
    }
  }
  throw new Error("Unsupported XLSX compression method.");
}

function parser() {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    textNodeName: "#text",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
    removeNSPrefix: true,
    isArray: (tagName) =>
      ["si", "r", "t", "row", "c", "sheet", "Relationship"].includes(tagName),
  });
}

function parseXml(bytes: Uint8Array): Record<string, unknown> {
  const text = new TextDecoder().decode(bytes);
  return parser().parse(text) as Record<string, unknown>;
}

function readText(node: unknown): string {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (typeof node === "number" || typeof node === "boolean") return String(node);
  if (Array.isArray(node)) return node.map(readText).join("");
  if (typeof node !== "object") return "";
  const record = node as Record<string, unknown>;
  if (typeof record["#text"] === "string") return record["#text"];
  return Object.entries(record)
    .filter(([key]) => !key.startsWith("@_"))
    .map(([, value]) => readText(value))
    .join("");
}

function readSharedStrings(entries: Map<string, ZipEntry>, bytes: Uint8Array) {
  const entry = entries.get("xl/sharedStrings.xml");
  if (!entry) return [] as string[];
  const document = parseXml(readZipEntry(bytes, entry));
  const strings = (document.sst as { si?: unknown[] } | undefined)?.si ?? [];
  return strings.map((si) => readText(si));
}

function resolveFirstSheetPath(
  entries: Map<string, ZipEntry>,
  bytes: Uint8Array,
): string {
  const fallback = "xl/worksheets/sheet1.xml";
  const workbookEntry = entries.get("xl/workbook.xml");
  const relsEntry = entries.get("xl/_rels/workbook.xml.rels");
  if (!workbookEntry || !relsEntry) return fallback;
  try {
    const workbook = parseXml(readZipEntry(bytes, workbookEntry));
    const sheets =
      ((workbook.workbook as Record<string, unknown> | undefined)?.sheets as
        | Record<string, unknown>
        | undefined)?.sheet;
    const firstSheet = Array.isArray(sheets) ? sheets[0] : sheets;
    const relationshipId =
      firstSheet && typeof firstSheet === "object"
        ? (firstSheet as Record<string, unknown>)["@_id"]
        : undefined;
    if (typeof relationshipId !== "string") return fallback;
    const rels = parseXml(readZipEntry(bytes, relsEntry));
    const relationships =
      ((rels.Relationships as Record<string, unknown> | undefined)?.Relationship as
        | unknown[]
        | undefined) ?? [];
    const relationship = relationships.find(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        (entry as Record<string, unknown>)["@_Id"] === relationshipId,
    ) as Record<string, unknown> | undefined;
    const target = relationship?.["@_Target"];
    if (typeof target !== "string" || !target) return fallback;
    const normalized = target.replace(/^\/+/, "");
    return normalized.startsWith("xl/") ? normalized : `xl/${normalized}`;
  } catch {
    return fallback;
  }
}

function columnIndex(cellRef: string) {
  const letters = cellRef.replace(/[^A-Za-z]/g, "").toUpperCase();
  if (!letters) return -1;
  let result = 0;
  for (const char of letters) {
    result = result * 26 + (char.charCodeAt(0) - 64);
  }
  return result - 1;
}

function cellValue(
  cell: Record<string, unknown>,
  sharedStrings: string[],
): string {
  const type = typeof cell["@_t"] === "string" ? cell["@_t"] : "";
  if (type === "s") {
    const index = Number(readText(cell.v).trim());
    return Number.isInteger(index) ? sharedStrings[index] ?? "" : "";
  }
  if (type === "inlineStr") {
    return readText(cell.is);
  }
  if (type === "b") {
    const value = readText(cell.v).trim();
    return value === "1" ? "TRUE" : value === "0" ? "FALSE" : value;
  }
  if (type === "e") return "";
  if (type === "str" || type === "d") return readText(cell.v);
  return readText(cell.v);
}

export function parseXlsxCatalog(bytes: Uint8Array): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  if (!bytes.length) {
    return { rows: [], errors: ["Catalog file is empty."], sourceKeys: [] };
  }
  if (!isXlsxBytes(bytes)) {
    return {
      rows: [],
      errors: ["File is not a valid XLSX workbook."],
      sourceKeys: [],
    };
  }

  try {
    const entries = readZipEntries(bytes);
    const byName = new Map(entries.map((entry) => [entry.name, entry]));
    const sharedStrings = readSharedStrings(byName, bytes);
    const sheetPath = resolveFirstSheetPath(byName, bytes);
    const sheetEntry = byName.get(sheetPath) ?? byName.get("xl/worksheets/sheet1.xml");
    if (!sheetEntry) {
      return {
        rows: [],
        errors: ["XLSX workbook did not contain a worksheet."],
        sourceKeys: [],
      };
    }
    const sheetDoc = parseXml(readZipEntry(bytes, sheetEntry));
    const sheetData = (sheetDoc.worksheet as Record<string, unknown> | undefined)
      ?.sheetData as Record<string, unknown> | undefined;
    const rawRows = (sheetData?.row as unknown[] | undefined) ?? [];
    const table: string[][] = [];
    for (const rawRow of rawRows) {
      if (!rawRow || typeof rawRow !== "object") continue;
      const cells = (rawRow as Record<string, unknown>).c;
      if (!Array.isArray(cells)) continue;
      const row: string[] = [];
      let fallbackIndex = 0;
      for (const cell of cells) {
        if (!cell || typeof cell !== "object") continue;
        const record = cell as Record<string, unknown>;
        const ref = typeof record["@_r"] === "string" ? record["@_r"] : "";
        const index = ref ? columnIndex(ref) : fallbackIndex;
        const target = index >= 0 ? index : fallbackIndex;
        fallbackIndex = target + 1;
        row[target] = cellValue(record, sharedStrings).trim();
      }
      if (row.some((cell) => (cell ?? "").trim())) {
        table.push(Array.from(row, (cell) => cell ?? ""));
      }
    }

    if (table.length === 0) {
      return { rows: [], errors: ["XLSX worksheet is empty."], sourceKeys: [] };
    }

    const headerRow = table[0];
    const headers = headerRow.map((header, index) => header.trim() || `Column ${index + 1}`);
    const usedHeaders = new Map<string, number>();
    const uniqueHeaders = headers.map((header) => {
      const count = (usedHeaders.get(header) ?? 0) + 1;
      usedHeaders.set(header, count);
      return count === 1 ? header : `${header}_${count}`;
    });
    const rows = table.slice(1).map((columns) => {
      const values: Record<string, string> = {};
      uniqueHeaders.forEach((header, index) => {
        values[header] = (columns[index] ?? "").trim();
      });
      return { values };
    });
    return {
      rows,
      errors: [],
      sourceKeys: [...new Set(uniqueHeaders)],
    };
  } catch (error) {
    return {
      rows: [],
      errors: [
        error instanceof Error
          ? `Could not read the XLSX workbook: ${error.message}`
          : "Could not read the XLSX workbook.",
      ],
      sourceKeys: [],
    };
  }
}
