import WakingNotice from "../components/WakingNotice";
import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../contexts/AuthContext";
import api from "../api";
import { useLanguage } from "../i18n/LanguageContext";
import { loadGoogle } from "../lib/google";

/** Google's own "Sign in with Google" button. */
function GoogleButton({ onUnavailable }) {
  const ref = useRef(null);
  const { lang } = useLanguage();
  useEffect(() => {
    let cancelled = false;
    loadGoogle().then((google) => {
      if (cancelled) return;
      if (!google || !ref.current) { onUnavailable(); return; }
      ref.current.innerHTML = "";
      google.accounts.id.renderButton(ref.current, {
        type: "standard", theme: "filled_blue", size: "large", shape: "pill",
        text: "continue_with", width: 300, locale: lang === "ko" ? "ko" : "en",
      });
    });
    return () => { cancelled = true; };
  }, [lang, onUnavailable]);
  return <div ref={ref} style={{ display: "flex", justifyContent: "center", minHeight: 44 }} />;
}

export default function Auth() {
  const { login, isLoggedIn, getSavedUsername, googleError } = useAuth();
  const navigate = useNavigate();
  const { t: tr } = useLanguage();
  const location = useLocation();
  const returnTo = location.state?.returnTo || "/";
  const tab = "login"; // new accounts come from Google; this form is for existing ones
  const [googleUnavailable, setGoogleUnavailable] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const markGoogleUnavailable = useRef(() => setGoogleUnavailable(true)).current;
  const [form, setForm] = useState({ username: "", email: "", password: "", remember: true });
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isLoggedIn) navigate(returnTo, { replace: true });
  }, [isLoggedIn]);

  useEffect(() => {
    const saved = getSavedUsername();
    if (saved) setForm((f) => ({ ...f, username: saved }));
  }, []);

  function set(field, val) {
    setForm((f) => ({ ...f, [field]: val }));
    setErr("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      const endpoint = tab === "login" ? "/auth/login" : "/auth/register";
      const body = tab === "login"
        ? { username: form.username, password: form.password }
        : { username: form.username, email: form.email, password: form.password };

      const res = await api.post(endpoint, body);
      login(res.data.access_token, { username: res.data.username, email: res.data.email }, form.remember);
      navigate(returnTo, { replace: true });
    } catch (e) {
      setErr(e?.response?.data?.detail || tr("auth.genericError"));
    } finally {
      setLoading(false);
    }
  }

  const inputStyle = {
    width: "100%",
    padding: "12px 14px",
    minHeight: 44,
    borderRadius: 10,
    border: "1px solid var(--border-col)",
    background: "var(--bg-card)",
    color: "var(--white)",
    fontSize: 15,
    outline: "none",
    boxSizing: "border-box",
  };

  const labelStyle = { fontSize: 13, color: "var(--text-muted)", marginBottom: 4, display: "block" };

  return (
    <div style={{
      height: "calc(100dvh - var(--bar-space))",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "var(--bg-app)",
    }}>
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        style={{
          background: "var(--bg-card-solid)",
          border: "1px solid var(--border-col)",
          borderRadius: 20,
          padding: "clamp(24px, 7vw, 36px) clamp(18px, 6vw, 40px)",
          width: 380,
          maxWidth: "calc(100vw - 32px)",
          boxSizing: "border-box",
        }}
      >
        {/* Logo / brand */}
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ fontSize: 32, marginBottom: 6 }}>✈️</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: "var(--white)" }}>{tr("auth.appName")}</div>
          <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 2 }}>{tr("auth.tagline")}</div>
        </div>

        {/* Google sign-in */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 20 }}>
          <div style={{ fontSize: 14, color: "var(--white)", textAlign: "center", lineHeight: 1.5 }}>
            {tr("auth.googleIntro")}
          </div>
          {googleUnavailable
            ? <div style={{ fontSize: 13, color: "var(--text-muted)", textAlign: "center" }}>{tr("auth.googleUnavailable")}</div>
            : <GoogleButton onUnavailable={markGoogleUnavailable} />}
          <WakingNotice />
          {googleError && (
            <div style={{
              background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)",
              borderRadius: 8, padding: "8px 12px", fontSize: 13, color: "#f87171",
            }}>{googleError}</div>
          )}
        </div>

        {!(showPassword || googleUnavailable) && (
          <button type="button" onClick={() => setShowPassword(true)} style={{
            display: "block", margin: "0 auto", background: "none", border: "none",
            color: "var(--text-muted)", fontSize: 13, textDecoration: "underline", cursor: "pointer",
          }}>{tr("auth.usePassword")}</button>
        )}

        {(showPassword || googleUnavailable) && (
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, x: tab === "login" ? -12 : 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              style={{ display: "flex", flexDirection: "column", gap: 16 }}
            >
              <div>
                <label style={labelStyle}>{tr("auth.username")}</label>
                <input
                  style={inputStyle}
                  value={form.username}
                  onChange={(e) => set("username", e.target.value)}
                  placeholder="your_username"
                  autoComplete="username"
                  required
                />
              </div>

              {tab === "register" && (
                <div>
                  <label style={labelStyle}>{tr("auth.email")}</label>
                  <input
                    style={inputStyle}
                    type="email"
                    value={form.email}
                    onChange={(e) => set("email", e.target.value)}
                    placeholder="you@email.com"
                    autoComplete="email"
                    required
                  />
                </div>
              )}

              <div>
                <label style={labelStyle}>{tr("auth.password")}</label>
                <input
                  style={inputStyle}
                  type="password"
                  value={form.password}
                  onChange={(e) => set("password", e.target.value)}
                  placeholder={tab === "register" ? tr("auth.passwordHint") : "••••••••"}
                  autoComplete={tab === "login" ? "current-password" : "new-password"}
                  required
                />
              </div>
            </motion.div>
          </AnimatePresence>

          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, color: "var(--text-muted)" }}>
            <input
              type="checkbox"
              checked={form.remember}
              onChange={(e) => set("remember", e.target.checked)}
              style={{ accentColor: "var(--cal-accent)", width: 15, height: 15 }}
            />
            {tr("auth.rememberMe")}
          </label>

          {err && (
            <div style={{
              background: "rgba(239,68,68,0.12)",
              border: "1px solid rgba(239,68,68,0.35)",
              borderRadius: 8,
              padding: "8px 12px",
              fontSize: 13,
              color: "#f87171",
            }}>
              {err}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              padding: "11px 0",
              borderRadius: 12,
              border: "none",
              background: loading ? "rgba(13,148,136,0.5)" : "var(--cal-accent)",
              color: "#fff",
              fontWeight: 700,
              fontSize: 15,
              cursor: loading ? "not-allowed" : "pointer",
              transition: "opacity 0.2s",
              marginTop: 4,
            }}
          >
            {loading ? tr("auth.wait") : tab === "login" ? tr("auth.signIn") : tr("auth.createAccount")}
          </button>
        </form>
        )}
      </motion.div>
    </div>
  );
}
