import closeIcon from "../assets/close-icon.png";
import shrinkIcon from "../assets/shrink-icon.png";
import { useTheme } from "../contexts/ThemeContext";
import { useAuth } from "../contexts/AuthContext";
import { useNavigate, useLocation } from "react-router-dom";
import { useIsMobile } from "../hooks/useIsMobile";
import { useLanguage } from "../i18n/LanguageContext";

export default function TitleBar() {
  const { isDark, toggle } = useTheme();
  const { isLoggedIn, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const { t, toggle: toggleLang } = useLanguage();
  const hasElectronWindowControls = typeof window !== "undefined" && Boolean(window.electron);

  const handleMinimize = () => { if (hasElectronWindowControls) window.electron.minimize(); };
  const handleClose    = () => { if (hasElectronWindowControls) window.electron.close(); };

  const barHeight = 56;
  const noDrag = { WebkitAppRegion: "no-drag", flexShrink: 0, zIndex: 1 };

  return (
    <>
      <div style={{
        ...styles.bar,
        height: barHeight,
        WebkitAppRegion: hasElectronWindowControls ? "drag" : "initial",
        // On phones, page content scrolls under the fixed bar; give it a frosted
        // backdrop so text doesn't show through between the buttons.
        ...(isMobile && styles.barMobile),
      }}>

        {/* Left: theme toggle */}
        <div style={{ ...noDrag, paddingLeft: 12, display: "flex", gap: 8 }}>
          <button
            type="button"
            onClick={toggle}
            title={isDark ? t("titlebar.toLight") : t("titlebar.toDark")}
            aria-label={isDark ? t("titlebar.toLight") : t("titlebar.toDark")}
            style={{
              ...styles.themeBtn,
              padding: isMobile ? "10px 10px" : "10px 14px",
              gap: isMobile ? 4 : 6,
              minHeight: 44,
            }}
          >
            {isDark ? "☀️" : "🌙"}
            {!isMobile && (
              <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{isDark ? t("titlebar.light") : t("titlebar.dark")}</span>
            )}
          </button>
          {/* Language toggle — labelled with the language you'd switch TO */}
          <button
            type="button"
            onClick={toggleLang}
            title={t("titlebar.langSwitch")}
            aria-label={t("titlebar.langSwitch")}
            style={{
              ...styles.themeBtn,
              padding: isMobile ? "10px 12px" : "10px 14px",
              gap: 6,
              minHeight: 44,
            }}
          >
            <span aria-hidden="true">🌐</span>
            <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{t("titlebar.langShort")}</span>
          </button>
        </div>

        {/* Middle: drag region */}
        <div style={{ flex: 1, alignSelf: "stretch", WebkitAppRegion: hasElectronWindowControls ? "drag" : "initial" }} />

        {/* Right: auth + window controls */}
        <div style={{ ...noDrag, display: "flex", alignItems: "center", gap: 8, paddingRight: 8 }}>
          {isLoggedIn ? (
            <button type="button" onClick={() => navigate("/my-trips")} style={{ ...styles.authBtn, width: isMobile ? 44 : 36, height: isMobile ? 44 : 36 }} title={t("titlebar.myTrips")} aria-label={t("titlebar.myTrips")}>
              {user?.username?.slice(0, 1).toUpperCase() || "U"}
            </button>
          ) : (
            <button type="button" onClick={() => {
              // TripPlan keeps the open plan in sessionStorage, so returning to
              // the same page after signing in brings it back.
              navigate("/auth", { state: { returnTo: location.pathname } });
            }} style={{
              ...styles.authBtnOutline,
              padding: isMobile ? "6px 14px" : "6px 18px",
              fontSize: isMobile ? 13 : 14,
            }}>
              {t("titlebar.signIn")}
            </button>
          )}

          {hasElectronWindowControls ? (
            <div style={{ display: "flex", alignItems: "stretch" }}>
              <button type="button" style={styles.winBtn} onClick={handleMinimize} title={t("titlebar.minimize")} aria-label={t("titlebar.minimize")}>
                <img src={shrinkIcon} alt="" style={styles.icon} />
              </button>
              <button type="button" style={styles.winBtn} onClick={handleClose} title={t("titlebar.close")} aria-label={t("titlebar.close")}>
                <img src={closeIcon} alt="" style={styles.icon} />
              </button>
            </div>
          ) : (
            <div style={{ width: 8 }} />
          )}
        </div>
      </div>
      <div style={{ height: barHeight, flexShrink: 0 }} aria-hidden="true" />
    </>
  );
}

const styles = {
  bar: {
    position: "fixed",
    top: 0, left: 0, right: 0,
    display: "flex",
    alignItems: "center",
    background: "transparent",
    zIndex: 9999,
  },
  barMobile: {
    background: "color-mix(in srgb, var(--bg-app) 78%, transparent)",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    borderBottom: "1px solid var(--border-col)",
  },
  themeBtn: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "10px 14px",
    minHeight: 44,
    minWidth: 44,
    borderRadius: 999,
    border: "1px solid var(--border-col)",
    background: "var(--bg-card)",
    backdropFilter: "blur(8px)",
    WebkitBackdropFilter: "blur(8px)",
    color: "var(--white)",
    cursor: "pointer",
    fontSize: "1rem",
    fontFamily: "var(--font-display)",
    fontWeight: 600,
    whiteSpace: "nowrap",
    boxShadow: "0 2px 8px rgba(0,0,0,0.18)",
    transition: "background 0.2s, border 0.2s",
  },
  authBtn: {
    width: 30, height: 30,
    borderRadius: "50%",
    background: "var(--cal-accent)",
    color: "#fff",
    border: "none",
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  authBtnOutline: {
    padding: "6px 18px",
    borderRadius: 999,
    border: "1.5px solid #0d9488",
    background: "#0d9488",
    backdropFilter: "blur(8px)",
    WebkitBackdropFilter: "blur(8px)",
    color: "#fff",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "var(--font-display)",
    letterSpacing: "0.02em",
    boxShadow: "0 2px 10px rgba(13,148,136,0.35)",
    transition: "background 0.2s, box-shadow 0.2s",
  },
  winBtn: {
    width: 44, height: 44,
    padding: 0,
    border: "none",
    background: "transparent",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    width: 24, height: 24,
    objectFit: "contain",
  },
};
