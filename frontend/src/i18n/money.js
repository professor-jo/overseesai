// Money formatting that reads naturally in each language.
// en: "KRW 220,000"    ko: "220,000원", "1,500엔", "100달러"
import { useCallback, useMemo } from "react";
import { useLanguage } from "./LanguageContext";

// Korean unit words, written right after the number.
const KO_UNITS = {
  KRW: "원",
  JPY: "엔",
  USD: "달러",
  EUR: "유로",
  CNY: "위안",
  GBP: "파운드",
  CAD: " 캐나다 달러",
  AUD: " 호주 달러",
  HKD: " 홍콩 달러",
  TWD: " 대만 달러",
  SGD: " 싱가포르 달러",
  THB: "바트",
  VND: "동",
};

// Amounts are rounded to a unit worth roughly 10,000 won (만원), so estimates
// read as estimates: 924,750원 → 920,000원, ¥12,345 → ¥12,000, $412 → $410.
const ROUND_UNIT = {
  KRW: 10000, JPY: 1000, VND: 100000, IDR: 100000,
  CNY: 100, HKD: 100, TWD: 100, THB: 100, PHP: 100, INR: 100, MXN: 100,
  USD: 10, EUR: 10, GBP: 10, CAD: 10, AUD: 10, NZD: 10, SGD: 10, CHF: 10,
};

function roundNice(v, currency) {
  let unit = ROUND_UNIT[currency] || 10;
  // Keep at least two significant digits: 5,000원 stays 5,000원, not 0원.
  while (unit > 1 && Math.abs(v) < unit * 10) unit /= 10;
  return Math.round(v / unit) * unit;
}

/**
 * Round a figure for calculations shown next to each other (budget tab): amounts at
 * or above the unit snap to the unit (40,500원 → 40,000원), smaller ones keep two
 * significant digits. Already-rounded values display unchanged, so sums and
 * differences of rounded figures match what is on screen.
 */
export function roundMoney(v, currency) {
  const unit = ROUND_UNIT[currency] || 10;
  const n = Number(v) || 0;
  return Math.abs(n) >= unit ? Math.round(n / unit) * unit : roundNice(n, currency);
}

const num = (n, currency) => {
  const v = typeof n === "string" ? Number(n.replace(/,/g, "")) : Number(n);
  if (n === null || n === undefined || n === "" || !Number.isFinite(v)) return String(n ?? "");
  return roundNice(v, currency).toLocaleString("en-US", { maximumFractionDigits: 2 });
};

export function formatMoney(amount, currency, lang) {
  const code = currency || "";
  if (lang === "ko") {
    const unit = KO_UNITS[code];
    return unit ? `${num(amount, code)}${unit}` : `${num(amount, code)} ${code}`.trim();
  }
  return `${code} ${num(amount, code)}`.trim();
}

export function formatMoneyRange(min, max, currency, lang) {
  const code = currency || "";
  if (lang === "ko") {
    const unit = KO_UNITS[code];
    return unit ? `${num(min, code)} ~ ${num(max, code)}${unit}` : `${num(min, code)} ~ ${num(max, code)} ${code}`.trim();
  }
  return `${code} ${num(min, code)} – ${num(max, code)}`.trim();
}

// Korean particles depend on whether the word ends in a final consonant (받침).
const DIGIT_HAS_BATCHIM = { 0: true, 1: true, 2: false, 3: true, 4: false, 5: false, 6: true, 7: true, 8: true, 9: false };

/** josa("224,750원", "이", "가") → "224,750원이"; josa("100달러", "이", "가") → "100달러가" */
export function josa(word, withBatchim, withoutBatchim) {
  const last = String(word).trim().slice(-1);
  const code = last.charCodeAt(0);
  let has;
  if (code >= 0xac00 && code <= 0xd7a3) has = (code - 0xac00) % 28 !== 0;
  else if (last in DIGIT_HAS_BATCHIM) has = DIGIT_HAS_BATCHIM[last];
  else has = true; // Latin letters (e.g. "THB"): 이/은 reads acceptably
  return word + (has ? withBatchim : withoutBatchim);
}

/** { money(n, cur), moneyRange(a, b, cur) } bound to the current language. */
export function useMoney() {
  const { lang } = useLanguage();
  const money = useCallback((n, cur) => formatMoney(n, cur, lang), [lang]);
  const moneyRange = useCallback((a, b, cur) => formatMoneyRange(a, b, cur, lang), [lang]);
  return useMemo(() => ({ money, moneyRange }), [money, moneyRange]);
}
