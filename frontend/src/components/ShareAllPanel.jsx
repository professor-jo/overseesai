import { useEffect, useState } from "react";
import api from "../api";
import { useT } from "../i18n/LanguageContext";

/** Create, copy and turn off the link that shows all of this account's trips. */
export default function ShareAllPanel({ btn, primary }) {
  const t = useT();
  const [token, setToken] = useState(undefined); // undefined: not known yet, null: off
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get("/trips/share-all")
      .then((res) => { if (!cancelled) setToken(res.data?.share_token ?? null); })
      .catch(() => { if (!cancelled) { setToken(null); setFailed(true); } });
    return () => { cancelled = true; };
  }, []);

  const url = token ? `${window.location.origin}/shared-trips/${token}` : "";

  async function run(action) {
    setBusy(true); setFailed(false);
    try { await action(); } catch { setFailed(true); } finally { setBusy(false); }
  }
  const create = () => run(async () => {
    const res = await api.post("/trips/share-all");
    if (!res.data?.share_token) throw new Error("no share token");
    setToken(res.data.share_token);
  });
  const stop = () => {
    if (!confirming) { setConfirming(true); setTimeout(() => setConfirming(false), 4000); return; }
    run(async () => { await api.delete("/trips/share-all"); setToken(null); setConfirming(false); });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); } catch { return; }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  const send = () => navigator.share({ title: t("shareAll.title"), url }).catch(() => { /* closed the share sheet */ });

  return (
    <section aria-label={t("shareAll.title")} style={{
      background: "var(--bg-card-solid)", border: "1px solid var(--cal-accent)", borderRadius: 18,
      padding: "18px 18px 16px", marginBottom: 20, color: "var(--white)",
    }}>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.1rem" }}>{t("shareAll.title")}</div>
      <p style={{ margin: "6px 0 14px", fontSize: "0.86rem", lineHeight: 1.55, color: "var(--text-muted)" }}>
        {t(token ? "shareAll.on" : "shareAll.off")}
      </p>
      {token === undefined ? (
        <div style={{ fontSize: "0.86rem", color: "var(--text-muted)" }}>{t("plan.loading")}</div>
      ) : token ? (
        <>
          <input readOnly value={url} aria-label={t("shareAll.link")} onFocus={(e) => e.target.select()} style={{
            width: "100%", boxSizing: "border-box", minHeight: 44, padding: "8px 12px", borderRadius: 10, marginBottom: 10,
            border: "1px solid var(--border-col)", background: "var(--bg-input)", color: "var(--white)", textOverflow: "ellipsis",
          }} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button className="trips-btn primary" style={primary} onClick={copy}>{copied ? t("plan.copied") : t("plan.copy")}</button>
            {typeof navigator.share === "function" && <button className="trips-btn" style={btn} onClick={send}>{t("shareAll.send")}</button>}
            <button className="trips-btn" disabled={busy} onClick={stop} style={{
              ...btn, color: confirming ? "#f87171" : "var(--text-muted)", ...(confirming && { borderColor: "rgba(239,68,68,0.6)" }),
            }}>{t(confirming ? "shareAll.confirmStop" : "shareAll.stop")}</button>
          </div>
        </>
      ) : (
        <button className="trips-btn primary" style={{ ...primary, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={create}>{t("shareAll.create")}</button>
      )}
      {failed && <div role="alert" style={{ marginTop: 10, fontSize: "0.84rem", color: "#f87171" }}>{t("shareAll.failed")}</div>}
    </section>
  );
}
