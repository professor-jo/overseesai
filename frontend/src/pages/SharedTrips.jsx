import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../api";
import BoardingPass, { BoardingPassStyles } from "../components/BoardingPass";
import TitleBarFollow from "../components/TitleBarFollow";
import WakingNotice from "../components/WakingNotice";
import { useLanguage } from "../i18n/LanguageContext";
import { useTranslatedStrings } from "../i18n/translateContent";

/** A friend's trips, opened from their "share all" link. Read-only, no sign-in. */
export default function SharedTrips() {
  const { listToken } = useParams();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const [data, setData] = useState(null);
  const [error, setError] = useState(""); // translation key
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.get(`/shared-trips/${listToken}`)
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res.data?.trips)) setData(res.data); else setError("friend.invalid");
      })
      .catch((e) => { if (!cancelled) setError(e?.response?.status === 404 ? "friend.invalid" : "gen.unreachable"); });
    return () => { cancelled = true; };
  }, [listToken, attempt]);

  const trips = data?.trips ?? [];
  const tr = useTranslatedStrings(
    trips.flatMap((x) => [x.origin, ...(x.destination || "").split(" → ").map((s) => s.trim())]).filter(Boolean),
    lang,
  );
  const primary = {
    display: "inline-flex", alignItems: "center", minHeight: 44, padding: "10px 18px", borderRadius: 12,
    border: "1px solid var(--cal-accent)", background: "var(--cal-accent)", color: "#fff", cursor: "pointer",
    fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "0.92rem", boxShadow: "0 4px 16px var(--cal-accent-ring)",
  };

  return (
    <div style={{
      height: "calc(100dvh - var(--bar-space) + var(--toolbar-gap, 0px))", overflowY: "auto", WebkitOverflowScrolling: "touch",
      boxSizing: "border-box", background: "var(--bg-app)",
      padding: "calc(20px + var(--bar-pad)) clamp(16px, 4vw, 24px) calc(max(env(safe-area-inset-bottom, 0px) + 24px, 40px) + var(--toolbar-gap, 0px))",
    }}>
      <TitleBarFollow />
      <BoardingPassStyles />
      <div style={{ maxWidth: 780, margin: "0 auto" }}>
        {error ? (
          <div style={{ textAlign: "center", paddingTop: 70 }}>
            <div aria-hidden="true" style={{ fontSize: 48, marginBottom: 14 }}>🎫</div>
            <p style={{ color: "var(--white)", margin: "0 0 20px", lineHeight: 1.6 }}>{t(error)}</p>
            {error === "gen.unreachable"
              ? <button className="trips-btn primary" style={primary} onClick={() => { setError(""); setAttempt((n) => n + 1); }}>{t("trips.retry")}</button>
              : <button className="trips-btn primary" style={primary} onClick={() => navigate("/")}>{t("plan.planNew")}</button>}
          </div>
        ) : !data ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <WakingNotice />
            {[0, 1].map((i) => <div key={i} style={{ height: 190, borderRadius: 18, background: "var(--bg-card)", border: "1px solid var(--border-col)", opacity: 0.6 }} />)}
          </div>
        ) : (
          <>
            <header style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 28 }}>
              <div style={{ minWidth: 0 }}>
                <h1 style={{ margin: 0, fontSize: "clamp(24px, 6vw, 34px)", fontWeight: 800, color: "var(--white)", fontFamily: "var(--font-display)", overflowWrap: "anywhere" }}>
                  {t("friend.title", { name: data.owner })}
                </h1>
                <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 6 }}>{t("friend.count", { n: trips.length })}</div>
              </div>
              <button className="trips-btn primary" style={primary} onClick={() => navigate("/")}>{t("plan.planOwn")}</button>
            </header>
            {trips.length === 0 && <p style={{ textAlign: "center", color: "var(--text-muted)", paddingTop: 40 }}>{t("friend.empty")}</p>}
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {trips.map((trip, i) => (
                <BoardingPass key={trip.id} trip={trip} index={i} tr={tr} onOpen={() => navigate(`/shared-trips/${listToken}/${trip.id}`)} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
