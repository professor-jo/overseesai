import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { strings } from "./strings";

const STORAGE_KEY = "oversees.lang";
export const LANGUAGES = ["en", "ko"];

function initialLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LANGUAGES.includes(saved)) return saved;
  } catch { /* storage unavailable */ }
  if (typeof navigator !== "undefined" && /^ko\b/i.test(navigator.language || "")) return "ko";
  return "en";
}

/** Bold helper passed to rich (JSX-returning) dictionary entries. */
const b = (children) => <strong style={{ color: "var(--white)" }}>{children}</strong>;

function translate(lang, key, vars) {
  const entry = strings[lang]?.[key] ?? strings.en[key];
  if (entry === undefined) {
    if (import.meta.env.DEV) console.warn(`[i18n] missing key: ${key}`);
    return key;
  }
  if (typeof entry === "function") return entry({ ...vars, b });
  if (!vars) return entry;
  return entry.replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined ? vars[name] : m));
}

const LanguageContext = createContext({
  lang: "en",
  locale: "en-US",
  setLang: () => {},
  toggle: () => {},
  t: (key, vars) => translate("en", key, vars),
});

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(initialLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
  }, [lang]);

  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);
  const toggle = useCallback(() => setLang((l) => (l === "en" ? "ko" : "en")), []);

  const value = useMemo(
    () => ({ lang, locale: lang === "ko" ? "ko-KR" : "en-US", setLang, toggle, t }),
    [lang, t, toggle]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useLanguage = () => useContext(LanguageContext);
// eslint-disable-next-line react-refresh/only-export-components
export const useT = () => useContext(LanguageContext).t;
