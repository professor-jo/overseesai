// Translating content that was *created* in another language — an AI plan written
// in Korean, place names picked in Korean — when the user switches language.
// UI text is handled by strings.jsx; this is only for data.
import { useEffect, useMemo, useState } from "react";
import api from "../api";

const HANGUL = /[가-힣]/;
const LATIN = /[A-Za-z]{2,}/;

/** Does this string need translating into `lang`? */
export function needsTranslation(s, lang) {
  if (typeof s !== "string" || !s.trim()) return false;
  if (/^https?:\/\//i.test(s.trim())) return false;
  return lang === "en" ? HANGUL.test(s) : LATIN.test(s) && !HANGUL.test(s);
}

// ── Cache: string → translation, per target language, kept across visits ────
const CACHE_LIMIT = 4000;
const cacheKey = (lang) => `oversees.tr.${lang}`;
const memory = {};
function cacheFor(lang) {
  if (!memory[lang]) {
    try { memory[lang] = JSON.parse(localStorage.getItem(cacheKey(lang)) || "{}"); } catch { memory[lang] = {}; }
  }
  return memory[lang];
}
function saveCache(lang) {
  const c = cacheFor(lang);
  const keys = Object.keys(c);
  if (keys.length > CACHE_LIMIT) keys.slice(0, keys.length - CACHE_LIMIT).forEach((k) => delete c[k]);
  try { localStorage.setItem(cacheKey(lang), JSON.stringify(c)); } catch { /* storage full: memory only */ }
}

const inflight = {};
/** Translate strings into `lang`; resolves to a { original: translated } map. */
export async function translateStrings(strings, lang) {
  const cache = cacheFor(lang);
  const missing = [...new Set(strings.filter((s) => needsTranslation(s, lang) && !(s in cache)))];
  if (missing.length) {
    const key = lang + "\u0000" + missing.join("\u0000");
    inflight[key] ||= api.post("/translate", { strings: missing, language: lang })
      .then((res) => {
        const out = res?.data?.strings;
        if (Array.isArray(out) && out.length === missing.length) {
          missing.forEach((s, i) => { cache[s] = out[i]; });
          saveCache(lang);
        }
      })
      .finally(() => { delete inflight[key]; });
    await inflight[key];
  }
  return cache;
}

// ── Plans ─────────────────────────────────────────────────────────────────────
// Fields that are codes, links or enums, not prose.
const SKIP_KEYS = new Set([
  "booking_url", "url", "link", "currency", "source", "confidence", "local_currencies",
  "code", "start_date", "end_date", "date", "language",
]);
const PREFS_KEYS = ["origin", "destination", "destinations", "day_assignments", "additional_notes"];

function walk(value, key, visit) {
  if (typeof key === "string" && (key.startsWith("_") || SKIP_KEYS.has(key))) return value;
  if (typeof value === "string") return visit(value);
  if (Array.isArray(value)) return value.map((v) => walk(v, null, visit));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = walk(v, k, visit);
    return out;
  }
  return value;
}

function collectPlanStrings(plan, prefs, lang) {
  const strings = [];
  const visit = (s) => { if (needsTranslation(s, lang)) strings.push(s); return s; };
  walk(plan, null, visit);
  for (const k of PREFS_KEYS) if (prefs?.[k] != null) walk(prefs[k], null, visit);
  return strings;
}

function applyPlan(plan, prefs, lang, map) {
  const visit = (s) => map[s] ?? s;
  const outPrefs = { ...(prefs || {}), language: lang };
  for (const k of PREFS_KEYS) if (prefs?.[k] != null) outPrefs[k] = walk(prefs[k], null, visit);
  return { plan: walk(plan, null, visit), prefs: outPrefs };
}

/**
 * The plan in the current UI language. Translates (and caches) when the plan was
 * written in the other language; returns the original while that's in progress.
 */
export function useTranslatedPlan(plan, prefs, lang) {
  const [version, setVersion] = useState(0);      // bumps when new translations arrive
  const [failedFor, setFailedFor] = useState(null);

  const pending = useMemo(() => (plan ? collectPlanStrings(plan, prefs, lang) : []), [plan, prefs, lang]);

  const translated = useMemo(() => {
    if (!plan || !pending.length) return null;
    const cache = cacheFor(lang);
    return pending.every((s) => s in cache) ? applyPlan(plan, prefs, lang, cache) : null;
    // version: re-read the cache after a translation lands
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, prefs, lang, pending, version]);

  const needsFetch = pending.length > 0 && !translated;
  useEffect(() => {
    if (!needsFetch) return;
    let cancelled = false;
    translateStrings(pending, lang)
      .then(() => { if (!cancelled) setVersion((v) => v + 1); })
      .catch(() => { if (!cancelled) setFailedFor(pending); });
    return () => { cancelled = true; };
  }, [needsFetch, pending, lang]);

  if (!plan || !pending.length) return { plan, prefs, status: "idle" };
  if (translated) return { ...translated, status: "idle" };
  return { plan, prefs, status: failedFor === pending ? "failed" : "translating" };
}

/** A { original: translated } lookup for a handful of strings (e.g. place names). */
export function useTranslatedStrings(strings, lang) {
  const keyStr = strings.join("\u0000");
  const [map, setMap] = useState(() => ({ ...cacheFor(lang) }));
  useEffect(() => {
    const list = keyStr ? keyStr.split("\u0000") : [];
    if (!list.some((s) => needsTranslation(s, lang))) return;
    let cancelled = false;
    translateStrings(list, lang).then((m) => { if (!cancelled) setMap({ ...m }); }).catch(() => {});
    return () => { cancelled = true; };
  }, [keyStr, lang]);
  return (s) => (needsTranslation(s, lang) ? map[s] ?? s : s);
}
