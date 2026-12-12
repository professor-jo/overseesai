import { useState } from "react";
import { motion } from "framer-motion";
import { useLanguage } from "../i18n/LanguageContext";
import { useMoney } from "../i18n/money";
import { useIsMobile } from "../hooks/useIsMobile";

// ─── Helpers ──────────────────────────────────────────────────────────────────
const DAY = 86400000;

function parseDay(str) {
  if (!str) return null;
  const d = new Date(`${str.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "서울특별시, 대한민국" → { city: "서울", sub: "대한민국" } */
function splitPlace(place = "") {
  const [first = "", ...rest] = place.split(",").map((s) => s.trim());
  let city = first;
  // Drop administrative suffixes so the big label reads like a city name.
  if (/^[가-힣]{3,}$/.test(city)) {
    city = city.replace(/(특별자치시|특별자치도|특별시|광역시|시|현|부|도)$/, "");
  }
  return { city: city || first, sub: rest[rest.length - 1] || "" };
}

function tripStatus(start, end) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (!start) return { kind: "none" };
  const days = Math.round((start - today) / DAY);
  if (days > 0) return { kind: "upcoming", days };
  if (days === 0) return { kind: "today" };
  if (!end || today <= end) return { kind: "ongoing" };
  return { kind: "past" };
}

const CSS = `
  .pass { transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s; }
  .pass:hover { transform: translateY(-3px); border-color: var(--cal-accent); box-shadow: 0 14px 34px rgba(0,0,0,0.18); }
  .pass:focus-visible { outline: 2px solid var(--cal-accent); outline-offset: 3px; }
  .pass:hover .pass-plane { transform: translateX(6px); }
  .pass-plane { transition: transform 0.25s; display: inline-block; }
  .pass-del { opacity: 0.55; transition: opacity 0.15s, background 0.15s, color 0.15s; }
  .pass:hover .pass-del, .pass-del:focus-visible { opacity: 1; }
  .trips-btn { transition: transform 0.15s, border-color 0.15s, filter 0.15s; }
  .trips-btn:hover { transform: translateY(-1px); border-color: var(--cal-accent); }
  .trips-btn.primary:hover { filter: brightness(1.08); }
`;

// ─── Boarding pass card ───────────────────────────────────────────────────────
/** One saved trip. Without onDelete it is read-only. */
export default function BoardingPass({ trip, index, onOpen, onDelete, deleting, tr }) {
  const { t, lang, locale } = useLanguage();
  const { money } = useMoney();
  const isMobile = useIsMobile();
  const [confirming, setConfirming] = useState(false);

  const from = splitPlace(tr(trip.origin));
  const stops = (trip.destination || "").split(" → ").map((s) => tr(s.trim())).filter(Boolean);
  const to = splitPlace(stops[0] || tr(trip.destination));
  const start = parseDay(trip.start_date);
  const end = parseDay(trip.end_date);
  const nights = start && end ? Math.max(0, Math.round((end - start) / DAY)) : null;
  const status = tripStatus(start, end);
  const past = status.kind === "past";

  // "2월 19일~22일" / "Feb 19 – 22"; the year only when it isn't this year.
  const showYear = start && (start.getFullYear() !== new Date().getFullYear() || (end && end.getFullYear() !== start.getFullYear()));
  const dateFmt = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", ...(showYear && { year: "numeric" }) });
  const dates = !start ? "—" : end && end > start && dateFmt.formatRange ? dateFmt.formatRange(start, end) : dateFmt.format(start);

  const fields = [
    { label: t("trips.f.dates"), value: dates, wide: true },
    { label: t("trips.f.duration"), value: nights != null ? t("trips.nights", { n: nights }) : "—" },
    { label: t("trips.f.travelers"), value: t("trips.people", { n: trip.group_size || 1 }) },
    trip.budget ? {
      label: trip.budget_type === "per_person" ? t("trips.f.budgetPP") : t("trips.f.budget"),
      value: money(trip.budget, trip.currency),
    } : null,
  ].filter(Boolean);

  const accent = past ? "var(--text-muted)" : "var(--cal-accent)";
  const notch = { position: "absolute", width: 22, height: 22, borderRadius: "50%", background: "var(--bg-app)", border: "1px solid var(--border-col)" };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
      transition={{ delay: index * 0.05 }}
      className="pass"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      style={{
        position: "relative",
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        background: "var(--bg-card-solid)",
        border: "1px solid var(--border-col)",
        borderRadius: 18,
        cursor: "pointer",
        filter: past ? "saturate(0.6)" : "none",
        overflow: "visible",
      }}
    >
      {/* Main section */}
      <div style={{ flex: 1, padding: isMobile ? "18px 18px 16px" : "20px 26px 20px", minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <span style={{ fontFamily: "var(--font-display)", fontSize: 12, letterSpacing: "0.14em", color: accent, fontWeight: 700 }}>
            ✈ {t("trips.boardingPass")}
          </span>
          <span style={{ fontFamily: "var(--font-display)", fontSize: 12, color: "var(--text-muted)", letterSpacing: "0.08em" }}>
            No. {String(trip.id).padStart(4, "0")}
          </span>
        </div>

        {/* Route */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: isMobile ? 8 : 14 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>{t("trips.from")}</div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: isMobile ? 22 : 28, fontWeight: 800, color: "var(--white)", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {from.city || "—"}
            </div>
            {from.sub && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{from.sub}</div>}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, color: accent, minWidth: isMobile ? 44 : 96 }}>
            <span style={{ flex: 1, borderTop: "2px dotted currentColor", opacity: 0.5 }} />
            <span className="pass-plane" style={{ fontSize: 18 }}>✈</span>
            <span style={{ flex: 1, borderTop: "2px dotted currentColor", opacity: 0.5 }} />
          </div>

          <div style={{ minWidth: 0, textAlign: "right" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>{t("trips.to")}</div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: isMobile ? 22 : 28, fontWeight: 800, color: "var(--white)", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {to.city || "—"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {stops.length > 1
                ? <span style={{ color: accent, fontWeight: 700 }}>{t("trips.moreStops", { n: stops.length - 1 })}</span>
                : to.sub}
            </div>
          </div>
        </div>

        {/* Details */}
        <div style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr 1fr" : `repeat(${fields.length}, auto)`,
          justifyContent: "space-between",
          gap: isMobile ? "10px 16px" : 18,
          marginTop: 18, paddingTop: 14,
          borderTop: "1px solid var(--border-col)",
        }}>
          {fields.map((f) => (
            <div key={f.label} style={{ minWidth: 0, ...(isMobile && f.wide && { gridColumn: "1 / -1" }) }}>
              <div style={{ fontSize: 12, color: "var(--text-muted)", letterSpacing: "0.04em", textTransform: lang === "en" ? "uppercase" : "none" }}>{f.label}</div>
              <div style={{ fontSize: 14, color: "var(--white)", fontWeight: 700, marginTop: 2, whiteSpace: "nowrap" }}>{f.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Perforation with punched notches */}
      {isMobile ? (
        <div style={{ position: "relative", height: 0, borderTop: "2px dashed var(--border-col)", margin: "0 14px" }}>
          <span style={{ ...notch, left: -26, top: -12, clipPath: "inset(0 0 0 50%)" }} />
          <span style={{ ...notch, right: -26, top: -12, clipPath: "inset(0 50% 0 0)" }} />
        </div>
      ) : (
        <div style={{ position: "relative", width: 0, borderLeft: "2px dashed var(--border-col)", margin: "14px 0" }}>
          <span style={{ ...notch, top: -26, left: -12, clipPath: "inset(50% 0 0 0)" }} />
          <span style={{ ...notch, bottom: -26, left: -12, clipPath: "inset(0 0 50% 0)" }} />
        </div>
      )}

      {/* Stub */}
      <div style={{
        width: isMobile ? "auto" : 150,
        padding: isMobile ? "12px 18px 14px" : "20px 18px",
        display: "flex",
        flexDirection: isMobile ? "row" : "column",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
      }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-display)", fontSize: status.kind === "upcoming" ? 30 : 20, fontWeight: 800, color: accent, lineHeight: 1.1 }}>
            {status.kind === "upcoming" && `D-${status.days}`}
            {status.kind === "today" && "D-DAY"}
            {status.kind === "ongoing" && t("trips.ongoing")}
            {status.kind === "past" && t("trips.past")}
            {status.kind === "none" && "—"}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
            {status.kind === "upcoming" ? t("trips.untilDeparture")
              : status.kind === "today" ? t("trips.departsToday")
              : t("trips.savedOn", { date: new Date(trip.created_at).toLocaleDateString(locale, { month: "short", day: "numeric" }) })}
          </div>
        </div>

        {/* Barcode */}
        <div aria-hidden style={{
          width: isMobile ? 90 : "100%", height: 34, borderRadius: 3, opacity: 0.45,
          background: "repeating-linear-gradient(90deg, var(--white) 0 2px, transparent 2px 4px, var(--white) 4px 5px, transparent 5px 7px, var(--white) 7px 10px, transparent 10px 12px)",
        }} />

        {onDelete && <button
          className="pass-del"
          onClick={(e) => {
            e.stopPropagation();
            if (confirming) onDelete(); else { setConfirming(true); setTimeout(() => setConfirming(false), 3000); }
          }}
          onKeyDown={(e) => e.stopPropagation()}
          disabled={deleting}
          aria-label={t("trips.delete")}
          title={t("trips.delete")}
          style={{
            minHeight: 40, padding: "6px 14px", borderRadius: 999,
            border: `1px solid ${confirming ? "rgba(239,68,68,0.6)" : "var(--border-col)"}`,
            background: confirming ? "rgba(239,68,68,0.12)" : "transparent",
            color: confirming ? "#f87171" : "var(--text-muted)",
            fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
            ...(confirming && { opacity: 1 }),
          }}
        >
          {deleting ? "…" : confirming ? t("trips.confirmDelete") : t("trips.deleteShort")}
        </button>}
      </div>
    </motion.div>
  );
}

/** Hover and focus styles for the cards and the buttons around them. */
export function BoardingPassStyles() {
  return <style>{CSS}</style>;
}
