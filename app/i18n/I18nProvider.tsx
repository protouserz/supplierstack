import { createContext, useContext, useMemo, type ReactNode } from "react";
import { en, type MessageKey, type Messages } from "./en";
import { interpolate, isRtlLocale, type AppLocale } from "./index";

type I18nContextValue = {
  locale: AppLocale;
  dir: "ltr" | "rtl";
  messages: Messages;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

const fallbackMessages = { ...en } as Messages;

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  dir: "ltr",
  messages: fallbackMessages,
  t: (key, vars) => interpolate(fallbackMessages[key] ?? key, vars),
});

export function I18nProvider({
  locale,
  messages,
  children,
}: {
  locale: AppLocale;
  messages: Messages;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      dir: isRtlLocale(locale) ? "rtl" : "ltr",
      messages,
      t: (key: MessageKey, vars?: Record<string, string | number>) =>
        interpolate(messages[key] ?? en[key] ?? key, vars),
    }),
    [locale, messages],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
