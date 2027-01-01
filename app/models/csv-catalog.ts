import type { RawCatalogRow } from "./catalog.types";

export function parseCsvCatalog(text: string, delimiter?: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const table = parseCsvTable(text, delimiter);
  const meaningful = table.filter((row) => row.some((cell) => cell.trim()));
  if (meaningful.length === 0) {
    return { rows: [], errors: ["Catalog file is empty."], sourceKeys: [] };
  }

  const headers = meaningful[0].map((header) => header.trim());
  if (headers.every((header) => !header)) {
    return { rows: [], errors: ["CSV header row is empty."], sourceKeys: [] };
  }

  const rows = meaningful.slice(1).map((columns) => {
    const values: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (!header) return;
      values[header] = (columns[index] ?? "").trim();
    });
    return { values };
  });

  if (rows.length === 0) {
    return { rows: [], errors: ["CSV has no data rows."], sourceKeys: [] };
  }

  return {
    rows,
    errors: [],
    sourceKeys: headers.filter(Boolean),
  };
}

export function detectCsvDelimiter(text: string) {
  const source = text.replace(/^\uFEFF/, "");
  const candidates = [",", "\t", ";", "|"];
  let best = ",";
  let bestCount = 0;
  // Use the first meaningful line, ignoring delimiters inside quotes.
  let line = "";
  let inQuotes = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"') inQuotes = !inQuotes;
    if (!inQuotes && (char === "\n" || char === "\r")) {
      if (line.trim()) break;
      line = "";
      continue;
    }
    line += char;
  }
  if (!line.trim()) line = source.slice(0, 500);

  for (const candidate of candidates) {
    let count = 0;
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"') quoted = !quoted;
      else if (!quoted && char === candidate) count += 1;
    }
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsvTable(text: string, delimiter?: string) {
  const separator = delimiter ?? detectCsvDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
