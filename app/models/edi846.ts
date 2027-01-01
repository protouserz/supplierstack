import type { RawCatalogRow } from "./catalog.types";
import { readLinPairs, sourceKeysFromRows, splitEdiSegments } from "./edi-common";

export function parseEdi846(text: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { rows: [], errors: ["Inventory file is empty."], sourceKeys: [] };
  }
  const { segments } = splitEdiSegments(trimmed);
  const hasLin = segments.some((parts) => parts[0] === "LIN");
  const transaction = segments.find((parts) => parts[0] === "ST")?.[1];
  if (!hasLin || (transaction && transaction !== "846")) {
    return {
      rows: [],
      errors: ["File is not an X12 846 inventory advice."],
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
    if (tag === "QTY") {
      const qualifier = parts[1];
      const quantity = parts[2];
      if (qualifier && quantity != null && !current[`QTY.${qualifier}`]) {
        current[`QTY.${qualifier}`] = quantity;
      }
      continue;
    }
    if (tag === "PRICING") continue;
    if (tag === "REF") {
      const qualifier = parts[1];
      const value = parts[2];
      if (qualifier && value) current[`REF.${qualifier}`] = value;
      continue;
    }
    if (tag === "SDQ") {
      const qualifier = parts[1];
      const quantity = parts[3];
      if (qualifier && quantity && !current[`QTY.${qualifier}`]) {
        current[`QTY.${qualifier}`] = quantity;
      }
    }
  }

  if (current) rows.push({ values: current });
  if (rows.length === 0) {
    return {
      rows: [],
      errors: ["846 inventory advice did not contain any line items."],
      sourceKeys: [],
    };
  }

  return { rows, errors: [], sourceKeys: sourceKeysFromRows(rows) };
}
