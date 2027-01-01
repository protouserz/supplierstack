import { describe, expect, it } from "vitest";
import { en } from "./en";
import { catalogs } from "./catalogs";
import {
  SUPPORTED_LOCALES,
  isRtlLocale,
  messagesFor,
  t,
} from "./index";

describe("i18n catalogs", () => {
  it("ships a complete catalog for every supported non-English locale", () => {
    const keys = Object.keys(en);
    for (const locale of SUPPORTED_LOCALES) {
      if (locale === "en") continue;
      const catalog = catalogs[locale as keyof typeof catalogs];
      expect(catalog, `missing catalog for ${locale}`).toBeTruthy();
      for (const key of keys) {
        const value = (catalog as Record<string, string>)[key];
        expect(typeof value, `${locale}:${key}`).toBe("string");
        expect(value.length, `${locale}:${key}`).toBeGreaterThan(0);
      }
    }
  });

  it("preserves placeholders in translations", () => {
    const placeholder = /\{[a-zA-Z0-9_]+\}/g;
    for (const locale of SUPPORTED_LOCALES) {
      if (locale === "en") continue;
      const messages = messagesFor(locale);
      for (const [key, source] of Object.entries(en)) {
        const expected = (source.match(placeholder) || []).sort();
        const actual = ((messages as Record<string, string>)[key].match(placeholder) || []).sort();
        expect(actual, `${locale}:${key}`).toEqual(expected);
      }
    }
  });

  it("localizes strings and marks RTL locales", () => {
    expect(t("de" as never, "common.back")).toBe("Zurück");
    expect(t("fr" as never, "common.back")).toBe("Retour");
    expect(isRtlLocale("ar")).toBe(true);
    expect(isRtlLocale("he")).toBe(true);
    expect(isRtlLocale("ur")).toBe(true);
    expect(isRtlLocale("en")).toBe(false);
  });
});
