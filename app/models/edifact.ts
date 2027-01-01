import type { RawCatalogRow } from "./catalog.types";

type EdiElement = string[];
type EdiSegment = EdiElement[];

type Separators = {
  component: string;
  data: string;
  release: string;
  terminator: string;
};

const DEFAULT_SEPARATORS: Separators = {
  component: ":",
  data: "+",
  release: "?",
  terminator: "'",
};

function readSeparators(text: string): {
  separators: Separators;
  body: string;
} {
  if (text.startsWith("UNA") && text.length >= 9) {
    const chars = text.slice(3, 9);
    return {
      separators: {
        component: chars[0] || ":",
        data: chars[1] || "+",
        release: chars[3] || "?",
        terminator: chars[5] || "'",
      },
      body: text.slice(9),
    };
  }
  return { separators: DEFAULT_SEPARATORS, body: text };
}

function splitEscaped(text: string, separator: string, release: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === release && index + 1 < text.length) {
      current += text[index + 1];
      index += 1;
      continue;
    }
    if (char === separator) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

function splitSegments(body: string, separators: Separators): EdiSegment[] {
  const rawSegments = splitEscaped(body, separators.terminator, separators.release);
  return rawSegments
    .map((segment) => segment.replace(/[\r\n]+/g, "").trim())
    .filter(Boolean)
    .map((segment) =>
      splitEscaped(segment, separators.data, separators.release).map((element) =>
        splitEscaped(element, separators.component, separators.release).map((part) =>
          part.trim(),
        ),
      ),
    )
    .filter((segment) => segment[0]?.[0]);
}

function firstValue(element: EdiElement | undefined): string {
  if (!element) return "";
  return element.find((part) => part.trim())?.trim() ?? "";
}

function joinedValues(element: EdiElement | undefined): string {
  if (!element) return "";
  return element
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

function findNumber(elements: EdiElement[]): string {
  for (const element of elements) {
    for (const part of element) {
      const value = part.trim();
      if (/^-?\d+(?:[.,]\d+)?$/.test(value)) return value;
    }
  }
  for (const element of elements) {
    for (const part of element) {
      const match = part.match(/-?\d+(?:[.,]\d+)?/);
      if (match) return match[0];
    }
  }
  return "";
}

function normalizeDecimal(value: string) {
  if (value.includes(".")) return value.replace(/,/g, "");
  if (/^-?\d+,\d+$/.test(value)) return value.replace(",", ".");
  return value.replace(/,/g, "");
}

function descriptionTexts(elements: EdiElement[]): string[] {
  const values: string[] = [];
  for (const element of elements) {
    for (const part of element) {
      const value = part.trim();
      if (!value) continue;
      if (/^[A-Z0-9]{1,2}$/i.test(value)) continue;
      if (/^\d{1,2}$/.test(value)) continue;
      if (!values.includes(value)) values.push(value);
    }
  }
  return values.sort((a, b) => b.length - a.length);
}

export function parseEdifactCatalog(text: string): {
  rows: RawCatalogRow[];
  errors: string[];
  sourceKeys: string[];
} {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return { rows: [], errors: ["Catalog file is empty."], sourceKeys: [] };
  }

  const { separators, body } = readSeparators(trimmed);
  const segments = splitSegments(body, separators);
  if (segments.length === 0) {
    return { rows: [], errors: ["File is not an EDIFACT message."], sourceKeys: [] };
  }

  const envelope = segments.find((segment) => segment[0]?.[0] === "UNH");
  const messageType = firstValue(envelope?.[2]).toUpperCase();
  if (messageType && messageType !== "PRICAT" && messageType !== "INVRPT") {
    return {
      rows: [],
      errors: [
        "EDIFACT message is not a PRICAT catalog or INVRPT inventory report.",
      ],
      sourceKeys: [],
    };
  }

  let supplierName = "";
  let current: Record<string, string> | null = null;
  const rows: RawCatalogRow[] = [];

  const pushCurrent = () => {
    if (!current) return;
    if (supplierName && !current["NAD.supplier"]) {
      current["NAD.supplier"] = supplierName;
    }
    rows.push({ values: current });
    current = null;
  };

  for (const segment of segments) {
    const tag = segment[0]?.[0]?.toUpperCase();
    if (!tag) continue;

    if (tag === "NAD") {
      const qualifier = firstValue(segment[1]).toUpperCase();
      if (qualifier === "SU") {
        const name = joinedValues(segment[4]) || joinedValues(segment[3]);
        if (name) supplierName = name;
        if (current && name && !current["NAD.supplier"]) current["NAD.supplier"] = name;
      }
      continue;
    }

    if (tag === "LIN") {
      pushCurrent();
      current = {};
      const itemNumberElement = segment[3];
      const itemNumber = firstValue(itemNumberElement);
      const qualifier = (itemNumberElement?.[1] ?? "").trim().toUpperCase();
      if (itemNumber) {
        const key = qualifier ? `LIN.${qualifier}` : "LIN.item";
        current[key] = itemNumber;
        if (!qualifier) current["LIN.item"] = itemNumber;
      }
      const lineNumber = firstValue(segment[1]);
      if (lineNumber && !/^\d{1,4}$/.test(lineNumber)) {
        current["LIN.line"] = lineNumber;
      }
      continue;
    }

    if (!current) continue;

    if (tag === "PIA") {
      for (const element of segment.slice(2)) {
        const value = firstValue(element);
        if (!value) continue;
        const qualifier = (element[1] ?? "").trim().toUpperCase();
        const key = qualifier ? `PIA.${qualifier}` : "PIA.item";
        if (!current[key]) current[key] = value;
      }
      continue;
    }

    if (tag === "IMD") {
      const texts = descriptionTexts(segment.slice(2));
      if (texts.length > 0) {
        const [primary, secondary] = texts;
        if (!current["IMD.name"]) current["IMD.name"] = primary;
        else if (primary !== current["IMD.name"] && !current["IMD.description"]) {
          current["IMD.description"] = primary;
        }
        if (secondary && !current["IMD.description"] && secondary !== primary) {
          current["IMD.description"] = secondary;
        }
      }
      continue;
    }

    if (tag === "FTX") {
      const texts = descriptionTexts(segment.slice(2));
      if (texts[0] && !current["FTX.description"]) current["FTX.description"] = texts[0];
      continue;
    }

    if (tag === "PRI") {
      const amount = findNumber(segment.slice(1));
      if (!amount) continue;
      const value = normalizeDecimal(amount);
      let qualifier = "";
      for (const element of segment.slice(1)) {
        const candidate = element.find(
          (part) => part.trim() && !/^-?\d+(?:[.,]\d+)?$/.test(part.trim()),
        );
        if (candidate) {
          qualifier = candidate.trim().toUpperCase();
          break;
        }
      }
      let key = "PRI.price";
      if (["AAA", "NTP", "NET"].includes(qualifier)) key = "PRI.net";
      else if (["LIST", "GRP", "SRP", "MSR"].includes(qualifier)) key = "PRI.list";
      else if (["INV", "COST"].includes(qualifier)) key = "PRI.cost";
      else if (qualifier) key = `PRI.${qualifier}`;
      if (!current[key]) current[key] = value;
      // Always expose the first price as a generic column so auto-mapping
      // works for less common PRICAT price qualifiers.
      if (!current["PRI.price"]) current["PRI.price"] = value;
      continue;
    }

    if (tag === "QTY") {
      const composite = segment[1] ?? [];
      const qualifier = firstValue(composite) || "qty";
      const amount =
        composite
          .slice(1)
          .map((part) => part.trim())
          .find((part) => /^-?\d+(?:[.,]\d+)?$/.test(part)) ?? "";
      if (amount) {
        const key = `QTY.${qualifier.toUpperCase()}`;
        if (!current[key]) current[key] = normalizeDecimal(amount);
      }
      continue;
    }

    if (tag === "PAC") {
      const value = findNumber(segment.slice(1));
      if (value && !current["PAC.pack"]) current["PAC.pack"] = normalizeDecimal(value);
      continue;
    }

    if (tag === "MEA") {
      const qualifier = firstValue(segment[1]) || "measure";
      const amount = findNumber(segment.slice(2));
      if (!amount) continue;
      const unit = segment[3]?.find((part) => /^[A-Z]{2,3}$/i.test(part.trim())) || "";
      const value = `${normalizeDecimal(amount)}${unit ? ` ${unit}` : ""}`.trim();
      const key = `MEA.${qualifier.toUpperCase()}`;
      if (!current[key]) current[key] = value;
      continue;
    }

    if (tag === "RFF") {
      const composite = segment[1] ?? [];
      const qualifier = (composite[0] ?? "").trim().toUpperCase();
      const value = (composite[1] ?? "").trim();
      if (qualifier && value) {
        const key = `RFF.${qualifier}`;
        if (!current[key]) current[key] = value;
      }
    }
  }

  pushCurrent();

  if (rows.length === 0) {
    return {
      rows: [],
      errors: ["EDIFACT PRICAT or INVRPT did not contain any line items."],
      sourceKeys: [],
    };
  }

  const keys = new Set<string>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.values)) {
      if (value) keys.add(key);
    }
  }
  return { rows, errors: [], sourceKeys: [...keys] };
}

export function parseEdifactPricat(text: string) {
  return parseEdifactCatalog(text);
}

export function parseEdifactInventory(text: string) {
  return parseEdifactCatalog(text);
}
