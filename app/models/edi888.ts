import { parseX12Catalog } from "./x12-catalog";

export function parseEdi888(text: string) {
  return parseX12Catalog(text, "888");
}
