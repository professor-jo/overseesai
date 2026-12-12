import TitleBarFollow from "../components/TitleBarFollow";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../contexts/AuthContext";
import api from "../api";
import { useLanguage } from "../i18n/LanguageContext";
import WakingNotice from "../components/WakingNotice";
import BoardingPass, { BoardingPassStyles } from "../components/BoardingPass";
import ShareAllPanel from "../components/ShareAllPanel";
import { useTranslatedStrings } from "../i18n/translateContent";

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
  const [sharing, setSharing] = useState(false);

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
      height: "calc(100dvh - var(--bar-space) + var(--toolbar-gap, 0px))",
      overflowY: "auto",
      WebkitOverflowScrolling: "touch",
      boxSizing: "border-box",
      background: "var(--bg-app)",
      padding: "calc(20px + var(--bar-pad)) clamp(16px, 4vw, 24px) calc(max(env(safe-area-inset-bottom, 0px) + 24px, 40px) + var(--toolbar-gap, 0px))",
    }}>
      <TitleBarFollow />
      <BoardingPassStyles />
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
              <button className="trips-btn" aria-expanded={sharing} style={{ ...btn, ...(sharing && { borderColor: "var(--cal-accent)", color: "var(--cal-accent-fg)" }) }} onClick={() => setSharing((v) => !v)}>{t("shareAll.button")}</button>
              <button className="trips-btn" style={{ ...btn, color: "var(--text-muted)" }} onClick={logout}>{t("trips.signOut")}</button>
            </div>
          </div>
        </div>

        {sharing && <ShareAllPanel btn={btn} primary={primary} />}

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
