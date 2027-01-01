export type EdiSegment = string[];

export function splitEdiSegments(text: string): {
  elementSeparator: string;
  segments: EdiSegment[];
} {
  const trimmed = text.trim();
  if (!trimmed) return { elementSeparator: "*", segments: [] };

  let elementSeparator = "*";
  let segmentTerminator = trimmed.includes("~") ? "~" : "\n";
  if (trimmed.startsWith("ISA") && trimmed.length > 105) {
    const candidateElement = trimmed[3];
    const candidateTerminator = trimmed[105];
    if (candidateElement && candidateElement.trim()) {
      elementSeparator = candidateElement;
    }
    if (candidateTerminator && !/[A-Za-z0-9]/.test(candidateTerminator)) {
      segmentTerminator = candidateTerminator;
    }
  }

  const normalized = trimmed.replace(/\r/g, "");
  const parts = segmentTerminator === "\n"
    ? normalized.split("\n")
    : normalized.split(segmentTerminator);

  const segments = parts
    .map((segment) => segment.replace(/\n/g, "").trim())
    .filter(Boolean)
    .map((segment) => segment.split(elementSeparator).map((part) => part.trim()));

  return { elementSeparator, segments };
}

export function readLinPairs(parts: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (let index = 2; index < parts.length - 1; index += 2) {
    const qualifier = parts[index]?.trim();
    const value = parts[index + 1]?.trim();
    if (qualifier && value) values[`LIN.${qualifier}`] = value;
  }
  return values;
}

export function sourceKeysFromRows(rows: { values: Record<string, string> }[]) {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.values)) {
      if (value) keys.add(key);
    }
  }
  return [...keys];
}
