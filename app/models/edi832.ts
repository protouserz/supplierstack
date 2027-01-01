import type { RawCatalogRow } from "./catalog.types";
import { readLinPairs, sourceKeysFromRows, splitEdiSegments } from "./edi-common";

export function parseEdi832(text: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { rows: [], errors: ["Catalog file is empty."], sourceKeys: [] };
  }
  const { segments } = splitEdiSegments(trimmed);
  const hasLin = segments.some((parts) => parts[0] === "LIN");
  const transaction = segments.find((parts) => parts[0] === "ST")?.[1];
  if (!hasLin || (transaction && transaction !== "832")) {
    return {
      rows: [],
      errors: ["File is not an X12 832 catalog."],
      sourceKeys: [],
    };
  }

  let supplierName = "";
  let current: Record<string, string> | null = null;
  const rows: RawCatalogRow[] = [];

  for (const parts of segments) {
    const tag = parts[0];
    if (tag === "N1" && !current) {
      supplierName = parts[2] || supplierName;
      continue;
    }
    if (tag === "LIN") {
      if (current) rows.push({ values: current });
      current = readLinPairs(parts);
      if (supplierName) current["N1.supplier"] = supplierName;
      continue;
    }
    if (!current) continue;
    if (tag === "PID") {
      const description = parts[5];
      if (description && !current.PID) current.PID = description;
      continue;
    }
    if (tag === "CTP") {
      const code = parts[2];
      const amount = parts[3];
      if (code && amount && !current[`CTP.${code}`]) {
        current[`CTP.${code}`] = amount;
      }
      continue;
    }
    if (tag === "PO4") {
      if (parts[1]) current["PO4.pack"] = parts[1];
      const size = parts[2];
      const uom = parts[3];
      if (size) current["PO4.size"] = uom ? `${size} ${uom}` : size;
      if (uom) current["PO4.uom"] = uom;
      continue;
    }
    if (tag === "REF") {
      const qualifier = parts[1];
      const value = parts[2];
      if (qualifier && value) current[`REF.${qualifier}`] = value;
    }
  }

  if (current) rows.push({ values: current });
  if (rows.length === 0) {
    return {
      rows: [],
      errors: ["832 catalog did not contain any line items."],
      sourceKeys: [],
    };
  }

  return { rows, errors: [], sourceKeys: sourceKeysFromRows(rows) };
}
