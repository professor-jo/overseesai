import { useEffect, useState, useSyncExternalStore } from "react";
import { getWakingSince, subscribeWaking } from "../api";
import { useT } from "../i18n/LanguageContext";

const SHOW_AFTER_S = 2.5; // an awake backend answers well before this
const TYPICAL_S = 60;

/** Explains the wait while a sleeping backend starts. Renders nothing otherwise. */
export default function WakingNotice({ style }) {
  const since = useSyncExternalStore(subscribeWaking, getWakingSince);
  return since ? <Notice key={since} since={since} style={style} /> : null;
}

function Notice({ since, style }) {
  const t = useT();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const tick = () => setElapsed((Date.now() - since) / 1000);
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 500);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [since]);

  if (elapsed < SHOW_AFTER_S) return null;
  const late = elapsed > TYPICAL_S;
  return (
    <div role="status" style={{
      boxSizing: "border-box", width: "100%", maxWidth: 420, margin: "0 auto",
      padding: "16px 18px", borderRadius: 16, textAlign: "center",
      background: "var(--bg-card-solid)", border: "1px solid var(--cal-accent)", color: "var(--white)",
      ...style,
    }}>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.05rem" }}>
        <span aria-hidden="true">😴 </span>{t("waking.title")}
      </div>
      <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", margin: "6px 0 12px", lineHeight: 1.5, wordBreak: "keep-all" }}>
        {t(late ? "waking.late" : "waking.body")}
      </div>
      <div aria-hidden="true" style={{ height: 6, borderRadius: 999, background: "var(--border-col)", overflow: "hidden" }}>
        <div style={{
          height: "100%", borderRadius: 999, background: "var(--cal-accent)", transition: "width 0.5s linear",
          width: `${Math.min(95, (elapsed / TYPICAL_S) * 95)}%`,
        }} />
      </div>
    </div>
  );
}
