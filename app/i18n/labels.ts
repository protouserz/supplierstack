import type { MessageKey, Messages } from "./en";

/** Translate a preset attribute/option key when a matching `attr.*` message exists. */
export function attrLabel(messages: Messages, key: string, fallback: string): string {
  const candidate = `attr.${key}` as MessageKey;
  return candidate in messages ? messages[candidate] : fallback;
}
