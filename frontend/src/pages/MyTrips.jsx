import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../contexts/AuthContext";
import api from "../api";
import { useLanguage } from "../i18n/LanguageContext";
import { useMoney } from "../i18n/money";
import WakingNotice from "../components/WakingNotice";
import { useIsMobile } from "../hooks/useIsMobile";
import { useTranslatedStrings } from "../i18n/translateContent";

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

const css = `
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
function BoardingPass({ trip, index, onOpen, onDelete, deleting, tr }) {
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

        <button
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
        </button>
      </div>
    </motion.div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function MyTrips() {
  const { isLoggedIn, user, logout } = useAuth();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const [trips, setTrips] = useState([]);
  // Place names were saved in the language they were picked in.
  const tr = useTranslatedStrings(
    trips.flatMap((x) => [x.origin, ...(x.destination || "").split(" → ").map((s) => s.trim())]).filter(Boolean),
    lang,
  );
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(null);
  const [err, setErr] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) { navigate("/auth", { replace: true }); return; }
    fetchTrips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn]);

  async function fetchTrips() {
    setLoading(true);
    setLoadFailed(false);
    setErr("");
    try {
      const res = await api.get("/trips");
      setTrips(res.data);
    } catch (e) {
      setLoadFailed(true);
      setErr(t(e?.response ? "trips.loadFailed" : "gen.unreachable"));
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id) {
    setDeleting(id);
    try {
      await api.delete(`/trips/${id}`);
      setTrips((list) => list.filter((x) => x.id !== id));
    } catch {
      setErr(t("trips.deleteFailed"));
    } finally {
      setDeleting(null);
    }
  }

  async function handleOpen(id) {
    try {
      const res = await api.get(`/trips/${id}`);
      navigate("/plan", { state: { plan: res.data.plan, preferences: res.data.prefs } });
    } catch {
      setErr(t("trips.openFailed"));
    }
  }

  const btn = {
    display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "10px 18px",
    borderRadius: 12, border: "1px solid var(--border-col)", background: "var(--bg-card)",
    color: "var(--white)", cursor: "pointer", fontFamily: "var(--font-display)", fontWeight: 700,
    fontSize: "0.92rem", letterSpacing: "0.02em",
  };
  const primary = { ...btn, background: "var(--cal-accent)", border: "1px solid var(--cal-accent)", color: "#fff", boxShadow: "0 4px 16px var(--cal-accent-ring)" };

  return (
    // The app locks page scrolling (for the map), so this page scrolls itself.
    <div style={{
      height: "calc(100dvh + var(--toolbar-gap, 0px))",
      overflowY: "auto",
      WebkitOverflowScrolling: "touch",
      boxSizing: "border-box",
      background: "var(--bg-app)",
      padding: "76px clamp(16px, 4vw, 24px) calc(max(env(safe-area-inset-bottom, 0px) + 24px, 40px) + var(--toolbar-gap, 0px))",
    }}>
      <style>{css}</style>
      <div style={{ maxWidth: 780, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ marginBottom: 28 }}>
          <button
            className="trips-btn"
            onClick={() => navigate(-1)}
            style={{ ...btn, minHeight: 40, padding: "8px 16px", marginBottom: 18, borderRadius: 999, fontSize: "0.95rem" }}
          >
            <span aria-hidden="true">←</span>
            <span>{t("trips.back").replace(/^←\s*/, "")}</span>
          </button>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: "clamp(26px, 6vw, 34px)", fontWeight: 800, color: "var(--white)", fontFamily: "var(--font-display)" }}>
                {t("trips.title")}
              </h1>
              <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 6 }}>
                {loading || loadFailed ? " " : t("trips.summary", { name: user?.username || "", n: trips.length })}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="trips-btn primary" style={primary} onClick={() => navigate("/")}>{t("trips.newTrip")}</button>
              <button className="trips-btn" style={{ ...btn, color: "var(--text-muted)" }} onClick={logout}>{t("trips.signOut")}</button>
            </div>
          </div>
        </div>

        {err && (
          <div style={{
            background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)", borderRadius: 10,
            padding: "10px 14px", color: "#f87171", fontSize: 13, marginBottom: 20,
          }}>
            {err}
          </div>
        )}

        {loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <WakingNotice />
            {[0, 1].map((i) => (
              <div key={i} style={{ height: 190, borderRadius: 18, background: "var(--bg-card)", border: "1px solid var(--border-col)", opacity: 0.6 }} />
            ))}
          </div>
        ) : loadFailed ? (
          // Not "no saved trips": they exist, we just couldn't fetch them.
          <button className="trips-btn primary" style={primary} onClick={fetchTrips}>{t("trips.retry")}</button>
        ) : trips.length === 0 ? (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} style={{ textAlign: "center", paddingTop: 70, color: "var(--text-muted)" }}>
            <div style={{ fontSize: 52, marginBottom: 14 }}>🎫</div>
            <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 8, color: "var(--white)", fontFamily: "var(--font-display)" }}>{t("trips.emptyTitle")}</div>
            <div style={{ fontSize: 14, marginBottom: 24 }}>{t("trips.emptyBody")}</div>
            <button className="trips-btn primary" style={primary} onClick={() => navigate("/")}>{t("trips.planTrip")}</button>
          </motion.div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <AnimatePresence mode="popLayout">
              {trips.map((trip, i) => (
                <BoardingPass
                  key={trip.id}
                  trip={trip}
                  index={i}
                  deleting={deleting === trip.id}
                  onOpen={() => handleOpen(trip.id)}
                  onDelete={() => handleDelete(trip.id)}
                  tr={tr}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
