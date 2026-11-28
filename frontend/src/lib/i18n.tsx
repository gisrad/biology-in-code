"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type Lang = "id" | "en";

interface I18nValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** t("teks Indonesia", "English text") */
  t: (idText: string, enText: string) => string;
}

const STORAGE_KEY = "bio-lang";

const I18nContext = createContext<I18nValue>({
  lang: "id",
  setLang: () => {},
  t: (id) => id,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  // Mulai dari "id" agar HTML statis dan hidrasi selalu sama; preferensi dibaca setelah mount.
  const [lang, setLangState] = useState<Lang>("id");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "id") setLangState(saved);
    } catch {
      /* storage tidak tersedia */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<I18nValue>(
    () => ({ lang, setLang, t: (idText, enText) => (lang === "en" ? enText : idText) }),
    [lang, setLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
