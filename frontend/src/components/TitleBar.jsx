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
      <style>{`
        .titlebar-pill { transition: transform 0.15s, border-color 0.15s, filter 0.15s; }
        .titlebar-pill:hover { transform: translateY(-1px); border-color: var(--cal-accent); }
        .titlebar-pill:focus-visible { outline: 2px solid var(--cal-accent); outline-offset: 2px; }
      `}</style>
      <div style={{
        ...styles.bar,
        height: barHeight,
        WebkitAppRegion: hasElectronWindowControls ? "drag" : "initial",
        // On phones the buttons scroll away with the page (TitleBarFollow.jsx).
        ...(isMobile && { transform: "translateY(calc(-1 * var(--bar-shift, 0px)))" }),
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
            <button
              type="button"
              className="titlebar-pill"
              onClick={() => navigate("/my-trips")}
              title={t("titlebar.myTrips")}
              aria-label={t("titlebar.myTrips")}
              style={{
                ...styles.themeBtn,
                padding: isMobile ? 5 : "5px 14px 5px 5px",
                gap: 8,
                ...(location.pathname === "/my-trips" && { borderColor: "var(--cal-accent)" }),
              }}
            >
              <span aria-hidden="true" style={styles.avatar}>
                {user?.username?.slice(0, 1).toUpperCase() || "U"}
              </span>
              {!isMobile && <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{t("titlebar.myTrips")}</span>}
            </button>
          ) : (
            <button type="button" onClick={() => {
              // TripPlan keeps the open plan in sessionStorage, so returning to
              // the same page after signing in brings it back.
              navigate("/auth", { state: { returnTo: location.pathname } });
            }} className="titlebar-pill" style={{
              ...styles.themeBtn,
              ...styles.signInBtn,
              padding: isMobile ? "10px 14px" : "10px 18px",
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
      {/* iPhone Safari colours the clock area from what is fixed to the top edge.
          The key replaces the element on a theme change so it looks again. */}
      {isMobile && (
        <div key={isDark ? "dark" : "light"} aria-hidden="true" style={{
          position: "fixed", top: 0, left: 0, right: 0, height: 4, zIndex: 9998,
          pointerEvents: "none", backgroundColor: "var(--page-edge, var(--bg-app))",
        }} />
      )}
      <div style={{ height: "var(--bar-space)", flexShrink: 0 }} aria-hidden="true" />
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
  // Initial badge inside the account pill, in the app's pixel font.
  avatar: {
    width: 32, height: 32,
    borderRadius: "50%",
    background: "var(--cal-accent)",
    color: "#fff",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "var(--font-display)",
    fontSize: 15,
    fontWeight: 700,
    boxShadow: "inset 0 -2px 0 rgba(0,0,0,0.18)",
    flexShrink: 0,
  },
  signInBtn: {
    background: "var(--cal-accent)",
    border: "1px solid var(--cal-accent)",
    color: "#fff",
    fontSize: "0.88rem",
    fontWeight: 700,
    letterSpacing: "0.02em",
    boxShadow: "0 2px 10px var(--cal-accent-ring)",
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
