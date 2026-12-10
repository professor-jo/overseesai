import { useState, useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useIsDarkMode } from "../contexts/ThemeContext";
import { useAuth } from "../contexts/AuthContext";
import { useIsMobile } from "../hooks/useIsMobile";
import api from "../api";
import { useLanguage, useT } from "../i18n/LanguageContext";
import { strings } from "../i18n/strings";

const CURRENT_PLAN_KEY = "currentPlan";
const CURRENT_PREFS_KEY = "currentPrefs";
const PENDING_SAVE_KEY = "pendingSave";

function readSession(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const ACCOMMODATION_TAB_LABELS = { hotel: "Hotels", airbnb: "Stays", hostel: "Hostels", mixed: "Stays" };

function getTabs(nights, hotelLabel = "Hotels") {
  const scheduleTab = nights > 7 ? "Weekly Plan" : "Itinerary";
  return ["Overview", hotelLabel, "Experiences", "Food", "Transportation", scheduleTab, "Budget"];
}

// Inject custom scrollbar styles once
const scrollbarCSS = `
  .trip-scroll::-webkit-scrollbar {
    width: 6px;
  }
  .trip-scroll::-webkit-scrollbar-track {
    background: rgba(255,255,255,0.04);
    border-radius: 99px;
    margin: 12px 0;
  }
  .trip-scroll::-webkit-scrollbar-thumb {
    background: linear-gradient(180deg, #0d9488 0%, #8b5cf6 100%);
    border-radius: 99px;
    min-height: 40px;
  }
  .trip-scroll::-webkit-scrollbar-thumb:hover {
    background: linear-gradient(180deg, #14b8a6 0%, #a78bfa 100%);
  }
  .trip-scroll {
    scrollbar-width: thin;
    scrollbar-color: #0d9488 rgba(255,255,255,0.04);
  }
  .trip-tab-btn:focus,
  .trip-tab-btn:focus-visible,
  .trip-tab-btn:active {
    outline: none !important;
    box-shadow: none !important;
  }
  @media (max-width: 639px) {
    .trip-tab-btn {
      font-size: 0.82rem !important;
      padding: 10px 10px !important;
      min-width: max-content;
    }
  }
`;

export default function TripPlan() {
  const { t, locale } = useLanguage();
  const loc = useLocation();
  const nav = useNavigate();
  const { token } = useParams();
  const isSharedView = !!token;

  // The plan arrives in router state. It is also kept in sessionStorage for the
  // rest of the tab's session so it survives the sign-in/register round trip and
  // page refreshes. It used to be removed on first read, which lost the plan
  // whenever the page mounted twice (StrictMode, remounts, refresh after login).
  const [locPlan] = useState(() => loc.state?.plan ?? readSession(CURRENT_PLAN_KEY));
  const [locPrefs] = useState(() => loc.state?.preferences ?? readSession(CURRENT_PREFS_KEY));
  useEffect(() => {
    if (!locPlan) return;
    try {
      sessionStorage.setItem(CURRENT_PLAN_KEY, JSON.stringify(locPlan));
      if (locPrefs) sessionStorage.setItem(CURRENT_PREFS_KEY, JSON.stringify(locPrefs));
    } catch { /* storage full or unavailable — router state still works */ }
  }, [locPlan, locPrefs]);

  const [sharedPlan, setSharedPlan] = useState(null);
  const [sharedPrefs, setSharedPrefs] = useState(null);
  const [sharedLoading, setSharedLoading] = useState(isSharedView);
  const [sharedError, setSharedError] = useState(""); // translation key

  useEffect(() => {
    if (!token) return;
    setSharedLoading(true);
    api.get(`/shared/${token}`)
      .then(res => { setSharedPlan(res.data.plan); setSharedPrefs(res.data.prefs); })
      .catch(() => setSharedError("plan.invalidLink"))
      .finally(() => setSharedLoading(false));
  }, [token]);

  const plan = isSharedView ? sharedPlan : locPlan;
  const prefs = isSharedView ? sharedPrefs : locPrefs;

  const isDarkMode = useIsDarkMode();
  const isMobile = useIsMobile();

  const nights = (() => {
    try {
      const d1 = new Date(prefs?.start_date);
      const d2 = new Date(prefs?.end_date);
      return Math.max(1, Math.round((d2 - d1) / 86400000));
    } catch { return 1; }
  })();
  const hotelTabLabel = ACCOMMODATION_TAB_LABELS[prefs?.accommodation_type] || "Hotels";
  const TABS = getTabs(nights, hotelTabLabel);
  const [activeTab, setActiveTab] = useState("Overview");
  const tabAnchorRef = useRef(null);
  const scrollRef = useRef(null);

  // On phones the tab bar is sticky and horizontally scrollable: keep the
  // chosen tab visible, and if the reader had scrolled down into a long tab,
  // bring the new tab's content back to the top instead of leaving them mid-page.
  const selectTab = (tab, btn) => {
    setActiveTab(tab);
    btn?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    const scroller = scrollRef.current, anchor = tabAnchorRef.current;
    if (!scroller || !anchor) return;
    // anchor is a zero-height marker just above the (sticky) tab bar, so its
    // position is the bar's natural, un-stuck position.
    const anchorTop = anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const target = anchorTop;
    if (scroller.scrollTop > target) scroller.scrollTo({ top: target, behavior: "smooth" });
  };
  const { isLoggedIn } = useAuth();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedTripId, setSavedTripId] = useState(null);
  const [saveErr, setSaveErr] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [showSharePopover, setShowSharePopover] = useState(false);
  const [copied, setCopied] = useState(false);
  const sharePopoverRef = useRef(null);
  const shareBtnRef = useRef(null);

  useEffect(() => {
    if (!showSharePopover) return;
    function handleClick(e) {
      if (
        sharePopoverRef.current && !sharePopoverRef.current.contains(e.target) &&
        shareBtnRef.current && !shareBtnRef.current.contains(e.target)
      ) {
        setShowSharePopover(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [showSharePopover]);

  function tripPayload() {
    const dest = prefs?.destination || "Trip";
    const origin = prefs?.origin || "";
    return {
      title: `${origin ? origin + " → " : ""}${dest}`,
      origin,
      destination: dest,
      start_date: prefs?.start_date || "",
      end_date: prefs?.end_date || "",
      plan,
      prefs: prefs || {},
    };
  }

  async function doSave() {
    const res = await api.post("/trips", tripPayload());
    setSavedTripId(res.data.id);
    setSaved(true);
    return res.data.id;
  }

  function navToAuth(action = "save") {
    // Remember what the user was doing, so it completes once they're back.
    try { sessionStorage.setItem(PENDING_SAVE_KEY, action); } catch { /* ignore */ }
    nav("/auth", { state: { returnTo: "/plan" } });
  }

  async function handleSave() {
    if (!isLoggedIn) { navToAuth(); return; }
    setSaving(true);
    setSaveErr("");
    try {
      await doSave();
    } catch (e) {
      if (e?.response?.status !== 401) {
        setSaveErr(e?.response?.data?.detail || t("plan.saveFailed"));
      }
      // 401: auth:expired event in api.js already redirects to /auth
    } finally {
      setSaving(false);
    }
  }

  // Finish a save that was interrupted by the sign-in / register step.
  const resumedSave = useRef(false);
  useEffect(() => {
    if (!isLoggedIn || !plan || isSharedView || resumedSave.current) return;
    let pending = null;
    try { pending = sessionStorage.getItem(PENDING_SAVE_KEY); } catch { /* ignore */ }
    if (!pending) return;
    resumedSave.current = true;
    try { sessionStorage.removeItem(PENDING_SAVE_KEY); } catch { /* ignore */ }
    if (pending === "share") handleShare(); else handleSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, plan, isSharedView]);

  async function handleShare() {
    // Re-open the existing link instead of minting a new one on every click.
    if (shareUrl) { setShowSharePopover(true); return; }
    setSharing(true);
    setSaveErr("");
    try {
      let shareToken;
      if (isLoggedIn) {
        // Signed in: the trip is saved to their account and shared from there.
        let tripId = savedTripId;
        if (!tripId) tripId = await doSave();
        shareToken = (await api.post(`/trips/${tripId}/share`)).data.share_token;
      } else {
        // No account needed to share a link.
        // If that isn't available (a backend that predates anonymous sharing),
        // fall back to signing in; the trip is kept and the share completes after.
        // The api client retries other base URLs on 404, so the error that comes
        // back isn't reliably a 404: treat any failure or missing token the same.
        try {
          shareToken = (await api.post("/share", tripPayload()))?.data?.share_token;
        } catch (e) {
          if (e?.response?.status === 413) throw e;
        }
        if (typeof shareToken !== "string" || !shareToken) { navToAuth("share"); return; }
      }
      setShareUrl(`${window.location.origin}/shared/${shareToken}`);
      setShowSharePopover(true);
    } catch (e) {
      if (e?.response?.status !== 401) {
        setSaveErr(e?.response?.data?.detail || t("plan.shareFailed"));
      }
      // 401: auth:expired event in api.js already redirects to /auth
    } finally {
      setSharing(false);
    }
  }

  async function handleCopyLink() {
    try { await navigator.clipboard.writeText(shareUrl); } catch { /* ignore */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (isSharedView && sharedLoading) {
    return (
      <div style={styles.empty}>
        <div style={{ ...styles.emptyText, fontSize: "1rem", opacity: 0.6 }}>{t("plan.loading")}</div>
      </div>
    );
  }

  if (isSharedView && sharedError) {
    return (
      <div style={styles.empty}>
        <div style={styles.emptyText}>{t(sharedError)}</div>
        <button style={styles.backBtn} onClick={() => nav("/")}>{t("plan.planNew")}</button>
      </div>
    );
  }

  if (!plan) {
    return (
      <div style={styles.empty}>
        <div style={styles.emptyText}>{t("plan.notFound")}</div>
        <button style={styles.backBtn} onClick={() => nav("/")}>{t("plan.planNew")}</button>
      </div>
    );
  }

  return (
    <>
      <style>{scrollbarCSS}</style>
      <div className="trip-scroll" style={styles.wrap} ref={scrollRef}>
        <div style={styles.content}>

          {/* Header */}
          <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} style={styles.header}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <button style={{ ...styles.newTripBtn, minHeight: 44 }} onClick={() => nav("/")}>{t("plan.newTrip")}</button>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", position: "relative" }}>
                {isLoggedIn && !isSharedView && (
                  <button style={{ ...styles.newTripBtn, color: "var(--text-muted)", minHeight: 44 }} onClick={() => nav("/my-trips")}>
                    {t("plan.myTrips")}
                  </button>
                )}
                {/* Share button */}
                {!isSharedView && (
                  <div style={{ position: "relative" }}>
                    <button
                      ref={shareBtnRef}
                      style={{
                        ...styles.newTripBtn,
                        minHeight: 44,
                        background: showSharePopover ? "rgba(139,92,246,0.15)" : "transparent",
                        border: showSharePopover ? "1px solid rgba(139,92,246,0.5)" : "1px solid var(--border)",
                        color: showSharePopover ? "#8b5cf6" : "var(--text-muted)",
                        opacity: sharing ? 0.6 : 1,
                        cursor: sharing ? "not-allowed" : "pointer",
                        display: "flex", alignItems: "center", gap: 6,
                      }}
                      onClick={handleShare}
                      disabled={sharing}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                      </svg>
                      {sharing ? t("plan.sharing") : t("plan.share")}
                    </button>

                    {/* Share popover */}
                    <AnimatePresence>
                      {showSharePopover && (
                        <motion.div
                          ref={sharePopoverRef}
                          initial={{ opacity: 0, y: -6, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -6, scale: 0.97 }}
                          transition={{ duration: 0.15 }}
                          style={{
                            position: "absolute",
                            top: "calc(100% + 8px)",
                            right: 0,
                            width: isMobile ? "min(320px, 90vw)" : 340,
                            background: isDarkMode ? "rgba(18,18,28,0.98)" : "rgba(255,252,248,0.99)",
                            border: isDarkMode ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(168,207,223,0.5)",
                            borderRadius: 14,
                            padding: "14px 14px 12px",
                            boxShadow: "0 8px 32px rgba(0,0,0,0.3)",
                            backdropFilter: "blur(16px)",
                            zIndex: 1000,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                            <span style={{ fontWeight: 700, fontSize: "0.88rem", color: isDarkMode ? "#fff" : "#334455" }}>
                              {t("plan.shareTitle")}
                            </span>
                            <button onClick={() => setShowSharePopover(false)} style={{ background: "none", border: "none", cursor: "pointer", color: isDarkMode ? "rgba(255,255,255,0.4)" : "rgba(100,120,140,0.6)", fontSize: "1.1rem", lineHeight: 1, padding: 0 }}>×</button>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <input
                              readOnly
                              value={shareUrl}
                              onFocus={e => e.target.select()}
                              style={{
                                flex: 1,
                                padding: "7px 10px",
                                borderRadius: 8,
                                border: isDarkMode ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(168,207,223,0.5)",
                                background: isDarkMode ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
                                color: isDarkMode ? "rgba(220,235,255,0.8)" : "#445566",
                                fontSize: "0.75rem",
                                outline: "none",
                                fontFamily: "monospace",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            />
                            <button
                              onClick={handleCopyLink}
                              style={{
                                padding: "7px 14px",
                                borderRadius: 8,
                                border: "none",
                                background: copied ? "rgba(13,148,136,0.85)" : "#8b5cf6",
                                color: "#fff",
                                fontSize: "0.8rem",
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                                transition: "background 0.15s",
                              }}
                            >
                              {copied ? t("plan.copied") : t("plan.copy")}
                            </button>
                          </div>
                          <div style={{ marginTop: 8, fontSize: "0.72rem", color: isDarkMode ? "rgba(255,255,255,0.35)" : "rgba(100,120,140,0.6)" }}>
                            {t("plan.shareNote")}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                {!isSharedView && (
                  <button
                    style={{
                      ...styles.newTripBtn,
                      background: saved ? "rgba(13,148,136,0.15)" : "var(--cal-accent)",
                      border: saved ? "1px solid var(--cal-accent)" : "none",
                      color: "#fff",
                      opacity: saving ? 0.6 : 1,
                      cursor: saving ? "not-allowed" : "pointer",
                      minHeight: 44,
                    }}
                    onClick={handleSave}
                    disabled={saving || saved}
                  >
                    {saved ? t("plan.saved") : saving ? t("plan.saving") : t("plan.save")}
                  </button>
                )}

                {isSharedView && (
                  <button
                    style={{ ...styles.newTripBtn, background: "var(--cal-accent)", border: "none", color: "#fff", minHeight: 44 }}
                    onClick={() => nav("/")}
                  >
                    {t("plan.planOwn")}
                  </button>
                )}
              </div>
            </div>
            {saveErr && (
              <div style={{ fontSize: 12, color: "#f87171", marginBottom: 6 }}>{saveErr}</div>
            )}
            <div style={{
              ...styles.destination,
              fontSize: "clamp(1.6rem, 5.5vw, 2.4rem)",
            }}>
              {prefs?.destination || t("plan.yourTrip")}
            </div>
            {prefs?.origin && (
              <div style={{ fontSize: "0.88rem", color: "var(--text-muted)", marginTop: -2, marginBottom: 2 }}>
                ✈️ {prefs.origin.split(",")[0]} → {prefs.destination?.split(" → ")[0]}
              </div>
            )}
            <div style={{ ...styles.dateRow, flexWrap: "wrap", lineHeight: 1.8 }}>
              {(() => {
                const fmt = (iso) => {
                  const [y, m, d] = iso.split("-");
                  return new Date(+y, +m - 1, +d).toLocaleDateString(locale, { month: "short", day: "numeric" });
                };
                const s = prefs?.start_date; const e = prefs?.end_date;
                const year = s ? s.split("-")[0] : "";
                return s && e ? t("plan.dateRange", { start: fmt(s), end: fmt(e), year }) : "";
              })()} · {t("plan.travelers", { n: prefs?.group_size })} · {prefs?.budget?.toLocaleString()} {prefs?.currency}
              <span style={{
                marginLeft: 6,
                padding: "2px 8px",
                borderRadius: 999,
                fontSize: "0.72rem",
                fontWeight: 700,
                background: prefs?.budget_type === "per_person" ? "rgba(13,148,136,0.15)" : "rgba(139,92,246,0.15)",
                color: prefs?.budget_type === "per_person" ? "#0d9488" : "#8b5cf6",
                border: `1px solid ${prefs?.budget_type === "per_person" ? "rgba(13,148,136,0.35)" : "rgba(139,92,246,0.35)"}`,
                verticalAlign: "middle",
                display: "inline-block",
              }}>
                {prefs?.budget_type === "per_person" ? t("plan.perPerson") : t("plan.total")}
              </span>
            </div>
          </motion.div>


          <div style={styles.pricingWarning}>
            <span style={styles.pricingWarningIcon}>⚠️</span>
            <span style={styles.pricingWarningText}>
              {t("plan.pricingWarning")}
            </span>
          </div>



          {/* Tab Bar — scrolls horizontally on mobile, invisible scrollbar */}
          <div ref={tabAnchorRef} aria-hidden="true" style={{ height: 0, width: "100%", marginBottom: -16 /* cancel flex gap */ }} />
          <div style={{
            ...styles.tabBar,
            justifyContent: isMobile ? "flex-start" : "space-between",
            ...(isMobile && styles.tabBarSticky),
          }}>
            {TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                className="trip-tab-btn"
                onClick={(e) => selectTab(tab, e.currentTarget)}
                style={{
                  ...styles.tabBtn,
                  borderBottom: activeTab === tab ? "2px solid var(--cal-accent)" : "2px solid transparent",
                  color: activeTab === tab
                    ? (isDarkMode ? "#ffffff" : "#0f172a")
                    : (isDarkMode ? "rgba(255,255,255,0.35)" : "rgba(15,23,42,0.35)"),
                  fontWeight: activeTab === tab ? 700 : 400,
                  ...(isMobile && { flex: "0 0 auto" }),
                }}
              >
                {t(`tab.${tab}`)}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
              style={{ width: "100%" }}
            >
              {activeTab === "Overview"    && <TabOverview plan={plan} prefs={prefs} />}
              {activeTab === hotelTabLabel && <TabHotels hotels={plan.hotels || []} currency={prefs?.currency} cities={prefs?.destinations} accommodationType={prefs?.accommodation_type || "hotel"} />}
              {activeTab === "Experiences"  && <TabActivities activities={plan.activities || []} currency={prefs?.currency} cities={prefs?.destinations} />}
              {activeTab === "Food"        && <TabFood foodSpots={plan.food_spots || []} destination={prefs?.destination} cities={prefs?.destinations} />}
              {activeTab === "Transportation" && <TabTransportation options={plan.transportation_options || []} currency={prefs?.currency} origin={prefs?.origin} destination={prefs?.destination} overrideNote={plan._transport_override} groupSize={prefs?.group_size ?? 1} />}
              {activeTab === "Itinerary"   && <TabItinerary itinerary={plan.itinerary || []} currency={prefs?.currency} />}
              {activeTab === "Weekly Plan" && <TabWeeklyPlan weeklyPlan={plan.weekly_plan || []} destination={prefs?.destination} />}
              {activeTab === "Budget"      && <TabBudget budget={plan.budget_breakdown} prefs={prefs} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </>
  );
}

function placeCategoryStyle(category = "") {
  const c = category.toLowerCase();
  if (c.includes("park") || c.includes("nature") || c.includes("garden") || c.includes("hike") || /공원|자연|정원|하이킹|산/.test(c))
    return { color: "#4ade80", bg: "rgba(74,222,128,0.1)", border: "rgba(74,222,128,0.3)" };
  if (c.includes("museum") || c.includes("gallery") || c.includes("art") || c.includes("cultural") || c.includes("culture") || /박물관|미술관|갤러리|예술|문화/.test(c))
    return { color: "#a78bfa", bg: "rgba(167,139,250,0.1)", border: "rgba(167,139,250,0.3)" };
  if (c.includes("market") || c.includes("shop") || c.includes("bazaar") || /시장|쇼핑|상점/.test(c))
    return { color: "#fbbf24", bg: "rgba(251,191,36,0.1)", border: "rgba(251,191,36,0.3)" };
  if (c.includes("beach") || c.includes("waterfront") || c.includes("harbour") || c.includes("lake") || /해변|해안|호수|항구|바다/.test(c))
    return { color: "#38bdf8", bg: "rgba(56,189,248,0.1)", border: "rgba(56,189,248,0.3)" };
  if (c.includes("view") || c.includes("lookout") || c.includes("observation") || /전망|뷰/.test(c))
    return { color: "#0d9488", bg: "rgba(13,148,136,0.1)", border: "rgba(13,148,136,0.3)" };
  if (c.includes("night") || c.includes("bar") || c.includes("entertainment") || c.includes("club") || /나이트|바|클럽|유흥|엔터/.test(c))
    return { color: "#f472b6", bg: "rgba(244,114,182,0.1)", border: "rgba(244,114,182,0.3)" };
  if (c.includes("historic") || c.includes("monument") || c.includes("temple") || c.includes("castle") || /역사|기념|사원|절|성|궁/.test(c))
    return { color: "#fb923c", bg: "rgba(251,146,60,0.1)", border: "rgba(251,146,60,0.3)" };
  return { color: "var(--text-muted)", bg: "rgba(255,255,255,0.06)", border: "rgba(255,255,255,0.15)" };
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────
function TabOverview({ plan, prefs }) {
  const t = useT();
  const destination = prefs?.destination || "";
  const mapsSearch = (q) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

  return (
    <div style={styles.tabContent}>

      {plan.recommended_places?.length > 0 && (
        <Card title={t("overview.places")}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(220px, 100%), 1fr))", gap: 10 }}>
            {plan.recommended_places.map((p, i) => {
              const { color, bg, border } = placeCategoryStyle(p.category);
              return (
                <a
                  key={i}
                  href={mapsSearch(`${p.name} ${destination}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "flex", flexDirection: "column", gap: 6,
                    padding: "12px 14px", borderRadius: 12,
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid var(--border-col)",
                    textDecoration: "none", cursor: "pointer",
                    transition: "background 0.15s",
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.08)"}
                  onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.04)"}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ color: "var(--text-primary)", fontWeight: 700, fontSize: "0.9rem" }}>{p.name}</span>
                    {p.category && (
                      <span style={{
                        fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase",
                        letterSpacing: "0.05em", padding: "2px 8px", borderRadius: 999,
                        background: bg, border: `1px solid ${border}`, color, flexShrink: 0,
                      }}>{p.category}</span>
                    )}
                  </div>
                  {p.why && (
                    <span style={{ color: "var(--text-muted)", fontSize: "0.78rem", lineHeight: 1.45 }}>{p.why}</span>
                  )}
                  <span style={{ color: "#0d9488", fontSize: "0.7rem", fontWeight: 600, letterSpacing: "0.02em" }}>
                    {t("overview.findOnMaps")}
                  </span>
                </a>
              );
            })}
          </div>
        </Card>
      )}


      {plan.local_tips?.length > 0 && (
        <Card title={t("overview.tips")}>
          <ul style={styles.tipList}>
            {plan.local_tips.map((tip, i) => (
              <li key={i} style={styles.tipItem}>{tip}</li>
            ))}
          </ul>
        </Card>
      )}



      {prefs?.additional_notes && (
        <Card title={t("overview.notes")}>
          <p style={styles.noteText}>
            {t("overview.notesBody")}
          </p>
          <p style={{ ...styles.noteText, marginTop: 8, fontStyle: "italic" }}>“{prefs.additional_notes}”</p>
        </Card>
      )}

      {plan.weather_note && (
        <Card title={t("overview.weather")}>
          <ul style={{ margin: 0, padding: "0 0 0 18px", display: "flex", flexDirection: "column", gap: 6 }}>
            {plan.weather_note
              .split(/(?<=[.!?])\s+/)
              .map(s => s.trim())
              .filter(Boolean)
              .map((s, i) => (
                <li key={i} style={{ color: "var(--white)", fontSize: "0.9rem", lineHeight: 1.6 }}>{s}</li>
              ))}
          </ul>
        </Card>
      )}

      {plan.currency_note && (
        <div style={{
          display: "flex", alignItems: "flex-start", gap: 10,
          padding: "10px 14px", borderRadius: 10,
          background: "rgba(56,189,248,0.08)",
          border: "1px solid rgba(56,189,248,0.25)",
          width: "100%", boxSizing: "border-box",
        }}>
          <span style={{ fontSize: "1rem", lineHeight: 1.4, flexShrink: 0 }}>💱</span>
          <span style={{ color: "var(--white)", fontSize: "0.84rem", lineHeight: 1.55 }}>{plan.currency_note}</span>
        </div>
      )}
    </div>
  );
}

function buildSearchUrl(name, location = "") {
  const query = encodeURIComponent([name, location].filter(Boolean).join(" "));
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

function normalizeResourceUrl(url, fallbackName, fallbackLocation) {
  if (typeof url === "string" && /^https?:\/\//i.test(url.trim())) return url.trim();
  return buildSearchUrl(fallbackName, fallbackLocation);
}

function ResourceLink({ href, label }) {
  const t = useT();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" style={styles.linkBtn}>
      🔗 {label ?? t("link.open")}
    </a>
  );
}

// ─── Hotels Tab ───────────────────────────────────────────────────────────────
function groupByCity(items, cities) {
  if (!cities?.length) return null;
  const trimmed = cities.map((c) => c.trim());
  const lcMap = {};
  trimmed.forEach((c) => { lcMap[c.toLowerCase()] = c; });
  const groups = {};
  trimmed.forEach((c) => { groups[c] = []; });

  // Returns canonical city name if text contains or matches any known city
  const findMatch = (text) => {
    if (!text || typeof text !== "string") return null;
    const lc = text.toLowerCase().trim();
    if (lcMap[lc]) return lcMap[lc];
    const k = Object.keys(lcMap).find((k) => lc.includes(k) || k.includes(lc));
    return k ? lcMap[k] : null;
  };

  items.forEach((item) => {
    // Try explicit city field → neighborhood → location (hotels) as fallback
    const matched =
      findMatch(item.city) ||
      findMatch(item.neighborhood) ||
      findMatch(item.location);

    if (matched) { groups[matched].push(item); return; }
    // Truly unknown city — own group
    const raw = typeof item.city === "string" ? item.city.trim() : null;
    if (raw) { groups[raw] = groups[raw] || []; groups[raw].push(item); return; }
    // No city info at all — fall to first city
    groups[trimmed[0]].push(item);
  });

  return Object.entries(groups).filter(([, v]) => v.length > 0);
}

function CityHeader({ name }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 10,
      margin: "8px 0 4px", paddingBottom: 8,
      borderBottom: "1px solid var(--border-col)",
    }}>
      <span style={{ fontSize: "1.1rem" }}>📍</span>
      <span style={{
        fontFamily: "var(--font-display)",
        fontSize: "1.05rem", fontWeight: 700,
        color: "var(--cal-accent)",
      }}>{name}</span>
    </div>
  );
}

const ACCOM_META = {
  hotel:  { icon: "🏨", linkKey: "link.maps",        buildLink: (name, loc) => buildSearchUrl(name, loc) },
  airbnb: { icon: "🏠", linkKey: "link.airbnb",      buildLink: (name, loc) => `https://www.airbnb.com/s/${encodeURIComponent(loc || name)}/homes` },
  hostel: { icon: "🛏️", linkKey: "link.hostelworld", buildLink: (name, loc) => `https://www.hostelworld.com/findabed.php/ChosenCity.${encodeURIComponent(loc || name)}` },
  mixed:  { icon: "🏠", linkKey: "link.maps",        buildLink: (name, loc) => buildSearchUrl(name, loc) },
};

function TabHotels({ hotels, currency, cities, accommodationType = "hotel" }) {
  const t = useT();
  const meta = ACCOM_META[accommodationType] || ACCOM_META.hotel;
  if (!hotels.length) return <EmptyState>{t(`hotels.empty.${ACCOM_META[accommodationType] ? accommodationType : "hotel"}`)}</EmptyState>;
  const groups = groupByCity(hotels, cities);
  const renderHotel = (h, i) => {
    const typeIcon = accommodationType === "airbnb" ? "🏠"
      : accommodationType === "hostel" ? "🛏️"
      : "🏨";
    return (
      <Card key={i}>
        <div style={styles.hotelHeader}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={styles.hotelName}>{typeIcon} {h.name}</div>
            <div style={styles.hotelType}>{h.type}</div>
          </div>
          <div style={styles.priceTag}>
            <div style={styles.priceAmount}>{currency} {h.price_per_night?.toLocaleString?.() ?? h.price_per_night}</div>
            <div style={styles.priceLabel}>{t("hotels.perNight")}</div>
          </div>
        </div>
        {accommodationType === "hotel" && h.stars && <Stars count={h.stars} />}
        <div style={styles.hotelLocation}>📍 {h.location}</div>
        <p style={styles.hotelWhy}>{h.why}</p>
        <div style={{ marginTop: 10 }}>
          <ResourceLink href={meta.buildLink(h.name, h.location)} label={t(meta.linkKey)} />
        </div>
        {h.amenities?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {h.amenities.map((a, j) => <Pill key={j} small>{a}</Pill>)}
          </div>
        )}
      </Card>
    );
  };
  return (
    <div style={styles.tabContent}>
      {groups
        ? groups.map(([city, items]) => (
            <div key={city}>
              <CityHeader name={city} />
              {items.map(renderHotel)}
            </div>
          ))
        : hotels.map(renderHotel)}
    </div>
  );
}

// ─── Activities Tab ───────────────────────────────────────────────────────────
function TabActivities({ activities, currency, cities }) {
  const t = useT();
  if (!activities.length) return <EmptyState>{t("activities.empty")}</EmptyState>;
  const groups = groupByCity(activities, cities);
  const renderActivity = (a, i) => (
    <Card key={i}>
      <div style={styles.activityHeader}>
        <div style={styles.activityName}>{a.name}</div>
        <Pill accent>{a.category}</Pill>
      </div>
      <p style={styles.activityDesc}>{a.description}</p>
      <div style={styles.activityMeta}>
        <span>⏱️ {a.duration}</span>
        <span>💰 {a.cost_per_person > 0 ? t("activities.perPerson", { amount: `${currency} ${a.cost_per_person?.toLocaleString?.() ?? a.cost_per_person}` }) : t("activities.free")}</span>
        <span>🕐 {t("activities.best", { time: a.best_time })}</span>
      </div>
      <div style={{ marginTop: 10 }}>
        <ResourceLink href={buildSearchUrl(a.name)} label={t("link.maps")} />
      </div>
      {a.tags?.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {a.tags.map((t, j) => <Pill key={j} small>{t}</Pill>)}
        </div>
      )}
    </Card>
  );
  return (
    <div style={styles.tabContent}>
      {groups
        ? groups.map(([city, items]) => (
            <div key={city}>
              <CityHeader name={city} />
              {items.map(renderActivity)}
            </div>
          ))
        : activities.map(renderActivity)}
    </div>
  );
}


// ─── Food Tab ─────────────────────────────────────────────────────────────────
function TabFood({ foodSpots, destination, cities }) {
  const t = useT();
  if (!foodSpots.length) return <EmptyState>{t("food.empty")}</EmptyState>;

  const renderFoodSpot = (spot, i) => {
    const price = spot.avg_price || spot.price_level || null;
    const mapsUrl = buildSearchUrl(spot.name, spot.neighborhood || destination);
    return (
      <Card key={i}>
        {/* Name + price */}
        <div style={styles.activityHeader}>
          <div style={styles.activityName}>{spot.name}</div>
          {price && (
            <span style={{
              fontSize: "0.78rem", fontWeight: 700, color: "#0d9488",
              whiteSpace: "nowrap", background: "rgba(13,148,136,0.12)",
              border: "1px solid rgba(13,148,136,0.28)",
              borderRadius: 999, padding: "3px 10px", flexShrink: 0,
            }}>
              {price}
            </span>
          )}
        </div>

        {/* Popular dish highlight */}
        {spot.popular_dish && (
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            maxWidth: "100%", boxSizing: "border-box",
            margin: "6px 0 10px",
            padding: "5px 12px", borderRadius: 8,
            background: "rgba(139,92,246,0.1)",
            border: "1px solid rgba(139,92,246,0.25)",
          }}>
            <span style={{ fontSize: "0.78rem", color: "rgba(167,139,250,0.7)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap", flexShrink: 0 }}>{t("food.mustOrder")}</span>
            <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "#a78bfa" }}>🍴 {spot.popular_dish}</span>
          </div>
        )}

        {/* Description */}
        <p style={styles.activityDesc}>{spot.why_popular}</p>

        {/* Critic quote */}
        {spot.review_summary && (
          <p style={{
            margin: "8px 0 12px", fontStyle: "italic",
            fontSize: "0.84rem", color: "var(--text-secondary)",
            borderLeft: "2px solid rgba(13,148,136,0.45)", paddingLeft: 10,
          }}>
            "{spot.review_summary}"
          </p>
        )}

        {/* Meta row */}
        <div style={styles.activityMeta}>
          <span>🍽️ {spot.cuisine}</span>
          <span>📍 {spot.neighborhood}</span>
        </div>

        <div style={{ marginTop: 10 }}>
          <ResourceLink href={mapsUrl} label={t("link.maps")} />
        </div>
      </Card>
    );
  };

  const groups = groupByCity(foodSpots, cities);

  return (
    <div style={styles.tabContent}>
      {groups
        ? groups.map(([city, items]) => (
            <div key={city}>
              <CityHeader name={city} />
              {items.map(renderFoodSpot)}
            </div>
          ))
        : foodSpots.map(renderFoodSpot)}
    </div>
  );
}



// ─── Transportation Tab ───────────────────────────────────────────────────────
function TabTransportation({ options, currency, origin, destination, overrideNote, groupSize = 1 }) {
  const t = useT();
  if (!options.length) return <EmptyState>{t("transport.empty")}</EmptyState>;
  return (
    <div style={styles.tabContent}>
      {overrideNote && (
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 14px", borderRadius: 10,
          background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.3)", marginBottom: 4 }}>
          <span style={{ fontSize: "1rem", flexShrink: 0 }}>⚠️</span>
          <span style={{ fontSize: "0.85rem", color: "var(--white)", lineHeight: 1.5 }}>{overrideNote}</span>
        </div>
      )}
      {(origin || destination) && (
        <Card>
          <p style={styles.noteText}>{t("transport.fromTo", { from: origin || t("transport.yourLocation"), to: destination || t("transport.yourDestination") })}</p>
        </Card>
      )}
      {options.map((opt, i) => {
        const typeStr = opt.type || opt.mode || "";
        const cabinStr = opt.cabin || opt.class || "";
        const modeIcon = /train|rail|euro|shinkansen|기차|열차|철도|신칸센|KTX/i.test(typeStr) ? "🚄"
          : /bus|coach|버스/i.test(typeStr) ? "🚌"
          : /car|drive|rental|자동차|렌터카|차량|운전/i.test(typeStr) ? "🚗"
          : /ferry|boat|ship|페리|배|선박/i.test(typeStr) ? "⛴️"
          : "✈️";
        const cabinColor = /first|퍼스트|일등석/i.test(cabinStr) ? "#f59e0b"
          : /business|비즈니스/i.test(cabinStr) ? "#8b5cf6"
          : /premium|프리미엄/i.test(cabinStr) ? "#3b82f6"
          : "var(--text-muted)";

        // Support both new structured priceEstimate and legacy estimated_cost_per_group
        const pe = opt.priceEstimate;
        const priceCurrency = pe?.currency || currency;
        const priceDisplay = pe
          ? `${priceCurrency} ${Math.round(pe.min / groupSize).toLocaleString()} – ${Math.round(pe.max / groupSize).toLocaleString()}`
          : opt.estimated_cost_per_group != null
            ? `${currency} ${Math.round(Number(opt.estimated_cost_per_group) / groupSize).toLocaleString()}`
            : null;
        const confidence = pe?.confidence;
        const confidenceColor = confidence === "high" ? "#4ade80"
          : confidence === "medium" ? "#f59e0b"
          : "#f87171";

        const notesList = Array.isArray(opt.notes)
          ? opt.notes
          : opt.notes ? [opt.notes] : [];

        return (
          <Card key={i}>
            {/* Header: type + price range */}
            <div style={styles.activityHeader}>
              <div style={styles.activityName}>{modeIcon} {typeStr}</div>
              {priceDisplay && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                  <span style={{
                    fontSize: "0.85rem", fontWeight: 700, padding: "4px 12px", borderRadius: 999,
                    background: "rgba(13,148,136,0.12)", border: "1px solid rgba(13,148,136,0.35)",
                    color: "var(--cal-accent)", whiteSpace: "nowrap",
                  }}>
                    {t("transport.est", { price: priceDisplay })}
                  </span>
                  <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", paddingRight: 4 }}>
                    {t("transport.perPerson")}
                  </span>
                </div>
              )}
            </div>

            {/* Cabin badge + duration + confidence */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              {cabinStr && (
                <span style={{
                  fontSize: "0.78rem", fontWeight: 700, padding: "3px 10px", borderRadius: 999,
                  background: `${cabinColor}18`, border: `1px solid ${cabinColor}55`, color: cabinColor,
                }}>
                  {cabinStr}
                </span>
              )}
              {(opt.durationEstimate || opt.duration) && (
                <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                  ⏱️ {opt.durationEstimate || opt.duration}
                </span>
              )}
              {confidence && (
                <span style={{ fontSize: "0.75rem", color: confidenceColor, fontWeight: 600 }}>
                  ● {t(`transport.confidence.${confidence}`)}
                </span>
              )}
            </div>

            {/* Why */}
            {opt.why && <p style={{ ...styles.activityDesc, marginBottom: 8 }}>{opt.why}</p>}

            {/* Notes list */}
            {notesList.length > 0 && (
              <ul style={{ margin: 0, padding: "0 0 0 16px", display: "flex", flexDirection: "column", gap: 3 }}>
                {notesList.map((n, j) => (
                  <li key={j} style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontStyle: "italic", lineHeight: 1.5 }}>
                    {n}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
    </div>
  );
}




// ─── Weekly Plan Tab ──────────────────────────────────────────────────────────
function TabWeeklyPlan({ weeklyPlan, destination }) {
  const t = useT();
  if (!weeklyPlan.length) return <EmptyState>{t("weekly.empty")}</EmptyState>;
  const mapsSearch = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q + " " + (destination || ""))}`;
  const weekColors = ["#0d9488", "#8b5cf6", "#f59e0b", "#3b82f6", "#ec4899", "#4ade80", "#fb923c", "#38bdf8"];

  return (
    <div style={styles.tabContent}>
      {weeklyPlan.map((week, i) => {
        const accent = weekColors[i % weekColors.length];
        return (
          <div key={i} style={{
            ...styles.card,
            borderLeft: `3px solid ${accent}`,
          }}>
            {/* Week header */}
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                  <span style={{
                    fontSize: "0.72rem", fontWeight: 800, textTransform: "uppercase",
                    letterSpacing: "0.08em", color: accent,
                    background: `${accent}18`, border: `1px solid ${accent}44`,
                    borderRadius: 999, padding: "3px 10px",
                  }}>
                    {t("weekly.week", { n: week.week })}
                  </span>
                  {week.dates && (
                    <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      {week.dates}
                    </span>
                  )}
                </div>
                <div style={{
                  fontSize: "1.1rem", fontWeight: 700,
                  fontFamily: "var(--font-display)",
                  color: "var(--white)",
                }}>
                  {week.theme}
                </div>
              </div>
            </div>

            {/* Focus */}
            {week.focus && (
              <p style={{ margin: "0 0 12px", fontSize: "0.88rem", color: "var(--white)", lineHeight: 1.6 }}>
                {week.focus}
              </p>
            )}

            {/* Highlights */}
            {week.highlights?.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)", marginBottom: 8 }}>
                  {t("weekly.highlights")}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {week.highlights.map((h, j) => (
                    <a
                      key={j}
                      href={mapsSearch(h)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "flex", alignItems: "flex-start", gap: 8,
                        padding: "7px 10px", borderRadius: 8,
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid var(--border-col)",
                        textDecoration: "none",
                        transition: "background 0.15s",
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.08)"}
                      onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.04)"}
                    >
                      <span style={{ color: accent, fontSize: "0.78rem", flexShrink: 0, marginTop: 1 }}>▸</span>
                      <span style={{ fontSize: "0.88rem", color: "var(--white)", lineHeight: 1.45 }}>{h}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Excursions */}
            {week.suggested_excursions?.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)", marginBottom: 8 }}>
                  {t("weekly.excursions")}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                  {week.suggested_excursions.map((ex, j) => (
                    <a
                      key={j}
                      href={mapsSearch(ex)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex", alignItems: "center", gap: 5,
                        padding: "5px 12px", borderRadius: 999,
                        background: `${accent}12`, border: `1px solid ${accent}44`,
                        fontSize: "0.82rem", color: accent, textDecoration: "none",
                        fontWeight: 600, transition: "background 0.15s",
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = `${accent}22`}
                      onMouseLeave={e => e.currentTarget.style.background = `${accent}12`}
                    >
                      🗺️ {ex}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Pacing note */}
            {week.pacing_note && (
              <div style={{
                display: "flex", alignItems: "flex-start", gap: 8,
                padding: "8px 12px", borderRadius: 8,
                background: "rgba(56,189,248,0.06)",
                border: "1px solid rgba(56,189,248,0.18)",
              }}>
                <span style={{ fontSize: "0.78rem", flexShrink: 0 }}>💡</span>
                <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", lineHeight: 1.5 }}>{week.pacing_note}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Itinerary Tab ────────────────────────────────────────────────────────────
function TabItinerary({ itinerary, currency }) {
  const t = useT();
  const [openDay, setOpenDay] = useState(0);
  if (!itinerary.length) return <EmptyState>{t("itinerary.empty")}</EmptyState>;
  return (
    <div style={styles.tabContent}>
      {itinerary.map((day, i) => (
        <div key={i} style={styles.dayCard}>
          <button
            type="button"
            style={styles.dayHeader}
            onClick={() => setOpenDay(openDay === i ? -1 : i)}
          >
            <div style={styles.dayNum}>{t("itinerary.day", { n: day.day })}</div>
            <div style={styles.dayTheme}>{day.theme}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              {day.estimated_daily_cost != null && (
                <span style={styles.dayCost}>~{currency} {day.estimated_daily_cost?.toLocaleString?.() ?? day.estimated_daily_cost}</span>
              )}
              <span style={styles.dayChevron}>{openDay === i ? "▲" : "▼"}</span>
            </div>
          </button>

          <AnimatePresence initial={false}>
            {openDay === i && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25 }}
                style={{ overflow: "hidden" }}
              >
                <div style={styles.dayBody}>
                  {day.date && <div style={styles.dayDate}>{day.date}</div>}
                  {[
                    { time: t("itinerary.morning"),   text: day.morning },
                    { time: t("itinerary.afternoon"), text: day.afternoon },
                    { time: t("itinerary.evening"),   text: day.evening },
                  ].map(({ time, text }) => text && (
                    <div key={time} style={styles.daySlot}>
                      <div style={styles.daySlotLabel}>{time}</div>
                      <div style={styles.daySlotText}>{text}</div>
                    </div>
                  ))}
                  {day.meals && (
                    <div style={styles.mealsRow}>
                      {[
                        [t("itinerary.breakfast"), day.meals.breakfast],
                        [t("itinerary.lunch"),    day.meals.lunch],
                        [t("itinerary.dinner"),   day.meals.dinner],
                      ].filter(([, v]) => v).map(([label, val]) => (
                        <div key={label} style={styles.mealItem}>
                          <div style={styles.mealLabel}>{label}</div>
                          <div style={styles.mealText}>{val}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}

// ─── Budget Tab ───────────────────────────────────────────────────────────────
function budgetMathNote(key, value, currency, nights, groupSize, t) {
  const fmt = (n) => Math.round(n).toLocaleString();
  const g = groupSize || 1;
  const n = nights || 1;
  const perPerson = value / g;
  switch (key) {
    case "hotels":
      return t("budget.math.hotels", { amount: `${currency} ${fmt(perPerson / n)}`, n, g });
    case "activities":
      return t("budget.math.activities", { amount: `${currency} ${fmt(perPerson)}`, g });
    case "food":
      return t("budget.math.food", { amount: `${currency} ${fmt(perPerson / n)}`, n, g });
    case "transport":
      return t("budget.math.transport", { amount: `${currency} ${fmt(perPerson)}`, g });
    case "shopping":
      return t("budget.math.shopping", { amount: `${currency} ${fmt(perPerson / n)}`, n, g });
    default: return null;
  }
}

function BudgetRow({ item, total, currency, nights, groupSize, perPersonMode, transportModes = ["flight"] }) {
  const t = useT();
  const [hovered, setHovered] = useState(false);
  const pct = item.pct ?? Math.round((item.value / total) * 100);
  const perPersonVal = Math.round(item.value / groupSize);
  // transport uses pre-divided displayValue; other items divide here
  const primaryVal = item.displayValue != null ? item.displayValue : (perPersonMode ? perPersonVal : item.value);
  const mathNote = budgetMathNote(item.key, item.value, currency, nights, groupSize, t);

  const hasRange = item.range?.min != null && item.range?.max != null && item.range.min !== item.range.max;
  // range and breakdown are already pre-divided to the correct mode in TabBudget
  const dispRangeMin = hasRange ? item.range.min : null;
  const dispRangeMax = hasRange ? item.range.max : null;
  const bd = item.breakdown;

  // For transport, build tooltip from pre-processed per-person breakdown values
  const transportNote = item.key === "transport" && bd?.international
    ? (() => {
        const flMin = bd.international.min;
        const flMax = bd.international.max;
        const loc = bd.local || 0;
        return t("budget.transportNote", {
          flights: `${currency} ${flMin.toLocaleString()}–${flMax.toLocaleString()}`,
          local: loc > 0 ? `${currency} ${loc.toLocaleString()}` : "",
          perPerson: perPersonMode,
        });
      })()
    : null;

  return (
    <div
      style={{ ...styles.budgetRow, position: "relative" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => setHovered((h) => !h) /* touch screens have no hover: tap toggles the note */}
    >
      <div style={styles.budgetRowLabel}>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {item.label}
          {(transportNote || mathNote) && <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", opacity: 0.6 }}>ⓘ</span>}
        </span>
        <div style={{ textAlign: "right" }}>
          {hasRange ? (
            <>
              <div style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
                {currency} {dispRangeMin.toLocaleString()} – {dispRangeMax.toLocaleString()}
                {perPersonMode && <span style={{ fontSize: "0.72rem", opacity: 0.65, marginLeft: 3 }}>{t("budget.perPersonSuffix")}</span>}
              </div>
            </>
          ) : (
            <div style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
              {currency} {primaryVal.toLocaleString()}
              {perPersonMode && <span style={{ fontSize: "0.72rem", opacity: 0.65, marginLeft: 3 }}>{t("budget.perPersonSuffix")}</span>}
            </div>
          )}
        </div>
      </div>
      <div style={styles.barTrack}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          style={{ ...styles.barFill, background: item.color }}
        />
      </div>
      <div style={styles.barPct}>{pct}%</div>
      {hovered && (transportNote || mathNote) && (
        <div style={{
          position: "absolute", left: 0, top: "100%", zIndex: 20,
          maxWidth: "100%", boxSizing: "border-box",
          background: "var(--bg-card-solid)", border: "1px solid var(--border-col)",
          borderRadius: 8, padding: "6px 12px",
          fontSize: "0.78rem", color: "var(--text-muted)",
          whiteSpace: "normal", marginTop: 4,
          boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
          pointerEvents: "none",
        }}>
          {transportNote || mathNote}
        </div>
      )}
      {hasRange && bd && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
          {bd.international?.min != null && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--text-muted)" }}>
              <span>
                {(() => {
                  const primary = transportModes[0] ?? "flight";
                  const primaryLabel =
                    primary === "own_car"    ? t("budget.mode.fuel") :
                    primary === "car_rental" ? t("budget.mode.rental") :
                    primary === "bus_train"  ? t("budget.mode.busTrain")  :
                    t("budget.mode.flights");
                  const extras = transportModes.slice(1).map((m) =>
                    m === "car_rental" ? t("budget.mode.plusRental") :
                    m === "bus_train"  ? t("budget.mode.plusTransit") :
                    m === "own_car"    ? t("budget.mode.plusOwnCar") :
                    t("budget.mode.plusFlight")
                  );
                  return [primaryLabel, ...extras].join(" ");
                })()}{perPersonMode ? t("budget.scope.perPerson") : t("budget.scope.total")}
              </span>
              <span>{currency} {bd.international.min.toLocaleString()} – {bd.international.max.toLocaleString()}</span>
            </div>
          )}
          {bd.local > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--text-muted)" }}>
              <span>{t("budget.localTransport")}</span>
              <span>{currency} {bd.local.toLocaleString()}</span>
            </div>
          )}
          {bd.international?.note && (
            <div style={{
              marginTop: 2, padding: "5px 9px", borderRadius: 6,
              background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)",
              fontSize: "0.74rem", color: "var(--text-muted)", lineHeight: 1.45,
            }}>
              💡 {bd.international.note}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TabBudget({ budget, prefs }) {
  const t = useT();
  if (!budget) return <EmptyState>{t("budget.empty")}</EmptyState>;

  const nights = (() => {
    try {
      const d1 = new Date(prefs?.start_date);
      const d2 = new Date(prefs?.end_date);
      return Math.max(1, Math.round((d2 - d1) / 86400000));
    } catch { return 1; }
  })();
  const groupSize = prefs?.group_size ?? 1;

  const perPersonMode = prefs?.budget_type === "per_person";

  // Recompute transport total/range from breakdown.
  // international.min/max = TOTAL cost for the group. local = group total.
  let transportTotal = budget.transport_total || 0;  // always group total, used for grandTotal %
  let transportRange = null;
  let transportBreakdown = null;
  const tbd = budget.transport_breakdown;
  if (tbd?.international?.min != null && tbd?.international?.max != null) {
    const local = tbd.local || 0;
    const groupMin = Math.round(tbd.international.min + local);
    const groupMax = Math.round(tbd.international.max + local);
    transportTotal = Math.round((tbd.international.min + tbd.international.max) / 2 + local);
    // Pre-divide to correct display mode so BudgetRow doesn't need to
    const scale = perPersonMode ? 1 / groupSize : 1;
    transportRange = { min: Math.round(groupMin * scale), max: Math.round(groupMax * scale) };
    transportBreakdown = {
      international: {
        min: Math.round(tbd.international.min * scale),
        max: Math.round(tbd.international.max * scale),
        note: tbd.international.note,
      },
      local: Math.round(local * scale),
    };
  }

  const grandTotal = (budget.hotels_total || 0) + (budget.activities_total || 0) +
    (budget.food_total || 0) + transportTotal + (budget.shopping_misc_total || 0) || budget.grand_total || 0;
  const total = grandTotal || 1;
  const grandPerPerson = Math.round(grandTotal / groupSize);

  // Build per-category ranges and sum them for the grand range
  const scale = perPersonMode ? 1 / groupSize : 1;
  function catRange(rangeField, totalField) {
    const r = budget[rangeField];
    const t = budget[totalField] || 0;
    if (r?.min != null && r?.max != null && r.min !== r.max) {
      return { min: Math.round(r.min * scale), max: Math.round(r.max * scale) };
    }
    // Fallback: ±15% of total if range not provided
    const pp = Math.round(t * scale);
    return { min: Math.round(pp * 0.85), max: Math.round(pp * 1.15) };
  }
  const hotelsRange     = catRange("hotels_range",      "hotels_total");
  const activitiesRange = catRange("activities_range",  "activities_total");
  const foodRange       = catRange("food_range",        "food_total");
  const shoppingRange   = catRange("shopping_misc_range","shopping_misc_total");
  // Transport range already computed above (transportRange)
  const tRangeMin = transportRange ? transportRange.min : Math.round(Math.round(transportTotal * scale) * 0.9);
  const tRangeMax = transportRange ? transportRange.max : Math.round(Math.round(transportTotal * scale) * 1.1);

  const rangeMinPP = hotelsRange.min + activitiesRange.min + foodRange.min + tRangeMin + shoppingRange.min;
  const rangeMaxPP = hotelsRange.max + activitiesRange.max + foodRange.max + tRangeMax + shoppingRange.max;
  const rangeMin = perPersonMode ? rangeMinPP * groupSize : rangeMinPP;
  const rangeMax = perPersonMode ? rangeMaxPP * groupSize : rangeMaxPP;

  const enteredTotal = prefs?.budget
    ? (perPersonMode ? prefs.budget * groupSize : prefs.budget)
    : null;
  // Within budget if user's budget falls inside the summed category range
  const isWithinBudget = enteredTotal != null
    ? enteredTotal >= rangeMin && enteredTotal <= rangeMax
    : true;
  const isOverBudget = enteredTotal != null && enteredTotal < rangeMin;

  const accomIcon = { hotel: "🏨", airbnb: "🏠", hostel: "🛏️", mixed: "🏠" }[prefs?.accommodation_type] || "🏨";
  const accomLabel = t(`tab.${ACCOMMODATION_TAB_LABELS[prefs?.accommodation_type] || "Hotels"}`);

  const items = [
    { key: "hotels",   label: `${accomIcon} ${accomLabel}`,  value: budget.hotels_total,
      displayValue: Math.round((budget.hotels_total || 0) * scale), range: hotelsRange, color: "#0d9488" },
    { key: "activities", label: t("budget.item.activities"), value: budget.activities_total,
      displayValue: Math.round((budget.activities_total || 0) * scale), range: activitiesRange, color: "#8b5cf6" },
    { key: "food",     label: t("budget.item.food"),            value: budget.food_total,
      displayValue: Math.round((budget.food_total || 0) * scale), range: foodRange, color: "#f59e0b" },
    { key: "transport",label: t("budget.item.transport"),   value: transportTotal,             color: "#3b82f6",
      displayValue: perPersonMode ? Math.round(transportTotal / groupSize) : transportTotal,
      range: transportRange ?? { min: tRangeMin, max: tRangeMax }, breakdown: transportBreakdown },
    { key: "shopping", label: t("budget.item.shopping"), value: budget.shopping_misc_total || 0,
      displayValue: Math.round((budget.shopping_misc_total || 0) * scale), range: shoppingRange, color: "#ec4899", alwaysShow: true },
  ].filter((i) => i.value > 0 || i.alwaysShow);

  // Compute bar percentages from displayed range midpoints so bars match the visible numbers
  const rangeMidSum = items.reduce((sum, item) => {
    const mid = item.range?.min != null ? (item.range.min + item.range.max) / 2 : (item.displayValue || 0);
    return sum + mid;
  }, 0) || 1;
  items.forEach(item => {
    const mid = item.range?.min != null ? (item.range.min + item.range.max) / 2 : (item.displayValue || 0);
    item.pct = Math.round(mid / rangeMidSum * 100);
  });

  const PRIORITY_LABELS = {
    hotels: "🏨 Hotels", activities: "🎭 Experiences & Attractions", food: "🍽️ Food & Dining",
    transport: "🚗 Transportation", shopping: "🛍️ Shopping", entertainment: "🎵 Entertainment",
  };
  const ACTIVITY_LABELS = {
    outdoor: "🏔️ Outdoor", cultural: "🏛️ Cultural", food_tours: "🍜 Food Tours",
    nightlife: "🎵 Nightlife", wellness: "🧘 Wellness", art: "🎨 Art & Museums",
    beach: "🏖️ Beach", nature: "🌿 Nature", adventure: "🏄 Adventure",
    sightseeing: "📸 Sightseeing", shopping: "🛒 Shopping", family: "👨‍👩‍👧 Family Friendly",
  };

  const hasPriorities = prefs?.budget_priorities?.length > 0;
  const hasActivityPrefs = prefs?.activity_preferences?.length > 0;

  return (
    <div style={styles.tabContent}>

      {(hasPriorities || hasActivityPrefs) && (
        <Card title={t("budget.yourPrefs")}>
          {hasPriorities && (
            <div style={{ marginBottom: hasActivityPrefs ? 14 : 0 }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
                {t("budget.investPriorities")}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {prefs.budget_priorities.map((p, i) => {
                  const rankColors = ["#0d9488","#8b5cf6","#f59e0b","#3b82f6","#ec4899","#94a3b8"];
                  const col = rankColors[i] ?? "#94a3b8";
                  return (
                    <div key={i} style={{
                      display: "flex", alignItems: "center", gap: 6,
                      padding: "5px 12px", borderRadius: 999,
                      background: `${col}18`,
                      border: `1px solid ${col}55`,
                    }}>
                      <span style={{ fontSize: "0.7rem", fontWeight: 800, color: col }}>#{i + 1}</span>
                      <span style={{ fontSize: "0.82rem", color: "var(--white)", fontWeight: 600 }}>
                        {strings.en[`budget.priority.${p}`] ? t(`budget.priority.${p}`) : p}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {hasActivityPrefs && (
            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
                {t("budget.activityPrefs")}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {prefs.activity_preferences.map((a, i) => (
                  <span key={i} style={{
                    fontSize: "0.8rem", padding: "4px 12px", borderRadius: 999,
                    background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.3)",
                    color: "#fbbf24", fontWeight: 500,
                  }}>{strings.en[`budget.activity.${a}`] ? t(`budget.activity.${a}`) : a}</span>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      <Card title={t("budget.breakdown")}>
        <div style={styles.budgetSummary}>
          <div style={{ display: "flex", gap: 24, alignItems: "flex-end", flexWrap: "wrap" }}>
            {perPersonMode ? (
              <div>
                <div style={styles.budgetTotal}>{prefs?.currency} {rangeMinPP.toLocaleString()} – {rangeMaxPP.toLocaleString()}</div>
                <div style={styles.budgetLabel}>{t("budget.estPerPerson")}</div>
              </div>
            ) : (
              <div>
                <div style={styles.budgetTotal}>{prefs?.currency} {rangeMin.toLocaleString()} – {rangeMax.toLocaleString()}</div>
                <div style={styles.budgetLabel}>{t("budget.estTotal", { n: groupSize })}</div>
              </div>
            )}
          </div>
          <div style={{
            ...styles.budgetBadge,
            background: isWithinBudget ? "rgba(13,148,136,0.15)" : "rgba(239,68,68,0.15)",
            border: `1px solid ${isWithinBudget ? "var(--cal-accent)" : "#ef4444"}`,
            color: isWithinBudget ? "var(--cal-accent-fg)" : "#fca5a5",
          }}>
            {isWithinBudget ? t("budget.within") : isOverBudget ? t("budget.over") : t("budget.under")}
          </div>
        </div>

        {items.map((item) => (
          <BudgetRow key={item.key} item={item} total={total} currency={prefs?.currency} nights={nights} groupSize={groupSize} perPersonMode={perPersonMode} transportModes={prefs?.transport_modes ?? [prefs?.transport_mode ?? "flight"]} />
        ))}

        {budget.savings_tip && (
          <div style={styles.savingsTip}>
            <span style={{ fontWeight: 700 }}>{t("budget.tip")}</span>{budget.savings_tip}
          </div>
        )}
      </Card>

      {prefs?.budget && (() => {
        const gs = prefs.group_size ?? 1;
        const entTotal = prefs.budget_type === "per_person" ? prefs.budget * gs : prefs.budget;
        const perPersonPerDay = entTotal / gs / Math.max(nights, 1);
        const estimateTotal = budget.grand_total ?? 0;
        const severely = estimateTotal > 0 && entTotal < estimateTotal * 0.5;
        const tooLow = perPersonPerDay < 30;
        if (!severely && !tooLow) return null;
        return (
          <div style={{
            padding: "14px 18px", borderRadius: 12,
            background: "rgba(239,68,68,0.1)",
            border: "1.5px solid rgba(239,68,68,0.5)",
            fontSize: "0.88rem", color: "var(--white)", lineHeight: 1.6,
          }}>
            <div style={{ fontWeight: 800, color: "#f87171", marginBottom: 6, fontSize: "0.95rem" }}>
              {t("budget.warning")}
            </div>
            {tooLow && (
              <div>{t("budget.tooLow", { amount: `${prefs.currency} ${Math.round(perPersonPerDay)}` })}</div>
            )}
            {!tooLow && severely && (
              <div>{t("budget.severely", { entered: `${prefs.currency} ${entTotal.toLocaleString()}`, estimate: `${prefs.currency} ${estimateTotal.toLocaleString()}` })}</div>
            )}
          </div>
        );
      })()}

      {prefs?.budget && (
        <Card title={t("budget.vsEstimate")}>
          {(() => {
            const groupSize = prefs.group_size ?? 1;
            const enteredTotal = prefs.budget_type === "per_person"
              ? prefs.budget * groupSize
              : prefs.budget;
            const enteredPerPerson = prefs.budget_type === "per_person"
              ? prefs.budget
              : prefs.budget / groupSize;
            const estColor = isWithinBudget ? "#10b981" : "#ef4444";
            return (
              <div style={styles.budgetCompare}>
                {perPersonMode ? (
                  <>
                    <CompareRow label={t("budget.yourBudgetPP")} value={Math.round(enteredPerPerson)} currency={prefs.currency} color="var(--cal-accent)" />
                    <div style={styles.divider} />
                    <CompareRow label={t("budget.estimatePP")} valueRange={[rangeMinPP, rangeMaxPP]} currency={prefs.currency} color={estColor} />
                  </>
                ) : (
                  <>
                    <CompareRow label={t("budget.yourBudgetTotal")} value={enteredTotal} currency={prefs.currency} color="var(--cal-accent)" />
                    <div style={styles.divider} />
                    <CompareRow label={t("budget.estimateTotal")} valueRange={[rangeMin, rangeMax]} currency={prefs.currency} color={estColor} />
                  </>
                )}
              </div>
            );
          })()}
          {(() => {
            if (!prefs.budget) return null;
            const enteredBudgetPP = perPersonMode ? prefs.budget : prefs.budget / groupSize;

            if (enteredBudgetPP >= rangeMinPP && enteredBudgetPP <= rangeMaxPP) {
              return (
                <div style={{
                  marginTop: 14, padding: "10px 14px", borderRadius: 10,
                  background: "rgba(16,185,129,0.08)",
                  border: "1px solid rgba(16,185,129,0.3)",
                  fontSize: "0.84rem", color: "var(--white)", lineHeight: 1.55,
                }}>
                  <span style={{ fontWeight: 700, color: "#10b981" }}>✅ </span>
                  {t("budget.onTrack")}
                </div>
              );
            }

            const isUnder = enteredBudgetPP < rangeMinPP;
            const diffPP = isUnder ? Math.round(rangeMinPP - enteredBudgetPP) : Math.round(enteredBudgetPP - rangeMaxPP);
            const diffTotal = Math.round(diffPP * groupSize);
            const diffLabel = perPersonMode
              ? t("budget.diffPerPerson", { amount: `${prefs.currency} ${diffPP.toLocaleString()}` })
              : `${prefs.currency} ${diffTotal.toLocaleString()}`;

            return (
              <div style={{
                marginTop: 14, padding: "10px 14px", borderRadius: 10,
                background: isUnder ? "rgba(239,68,68,0.08)" : "rgba(56,189,248,0.08)",
                border: `1px solid ${isUnder ? "rgba(239,68,68,0.3)" : "rgba(56,189,248,0.3)"}`,
                fontSize: "0.84rem", color: "var(--white)", lineHeight: 1.55,
              }}>
                {isUnder ? (
                  <>
                    <span style={{ fontWeight: 700, color: "#f87171" }}>⚠️ </span>
                    {t("budget.underBy", { diff: diffLabel })}
                  </>
                ) : (
                  <>
                    <span style={{ fontWeight: 700, color: "#38bdf8" }}>ℹ️ </span>
                    {t("budget.overBy", { diff: diffLabel })}
                  </>
                )}
              </div>
            );
          })()}
        </Card>
      )}
    </div>
  );
}

// ─── Small Reusable Components ────────────────────────────────────────────────
function Card({ title, children }) {
  return (
    <div style={styles.card}>
      {title && <div style={styles.cardTitle}>{title}</div>}
      {children}
    </div>
  );
}

function SectionRow({ children }) {
  return <div style={styles.sectionRow}>{children}</div>;
}

function Pill({ children, accent, small }) {
  return (
    <span style={{
      ...styles.pill,
      fontSize: small ? "0.75rem" : "0.85rem",
      padding: small ? "3px 10px" : "5px 12px",
      background: accent ? "rgba(13,148,136,0.18)" : "var(--bg-card)",
      border: `1px solid ${accent ? "var(--cal-accent)" : "var(--border-col)"}`,
      color: accent ? "var(--cal-accent-fg)" : "var(--white)",
    }}>
      {children}
    </span>
  );
}

function Stars({ count }) {
  return (
    <div style={{ fontSize: "1rem", marginBottom: 4 }}>
      {"★".repeat(Math.round(count))}{"☆".repeat(Math.max(0, 5 - Math.round(count)))}
      <span style={{ color: "var(--text-muted)", fontSize: "0.8rem", marginLeft: 6 }}>{count} stars</span>
    </div>
  );
}

function EmptyState({ children }) {
  return <div style={styles.emptyState}>{children}</div>;
}

function CompareRow({ label, value, valueRange, currency, color, dim }) {
  const display = valueRange
    ? `${currency} ${valueRange[0].toLocaleString()} – ${valueRange[1].toLocaleString()}`
    : `${currency} ${value?.toLocaleString?.() ?? value}`;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: dim ? "3px 0" : "6px 0", opacity: dim ? 0.65 : 1 }}>
      <span style={{ color: "var(--text-muted)", fontSize: dim ? "0.8rem" : "0.9rem" }}>{label}</span>
      <span style={{ color, fontWeight: dim ? 500 : 800, fontVariantNumeric: "tabular-nums", fontSize: dim ? "0.85rem" : "1rem" }}>
        {display}
      </span>
    </div>
  );
}

const styles = {
  wrap: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    height: "calc(100dvh - 56px)",
    width: "100%",
    padding: "16px 16px max(env(safe-area-inset-bottom, 0px) + 16px, 40px)",
    boxSizing: "border-box",
    overflowY: "scroll",
    overflowX: "hidden",
},
  content: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    width: "100%",
    maxWidth: 860,
    gap: 16,
  },
  header: {
    width: "100%",
    textAlign: "center",
  },
  newTripBtn: {
    padding: "8px 16px",
    border: "1px solid var(--border-col)",
    borderRadius: 8,
    background: "transparent",
    color: "var(--white)",
    cursor: "pointer",
    fontSize: "0.85rem",
    marginBottom: 0,
  },
  destination: {
    fontSize: "2.4rem",
    fontWeight: 900,
    fontFamily: "var(--font-display)",
    color: "var(--white)",
  },
  dateRow: {
    fontSize: "0.85rem",
    color: "var(--text-muted)",
    marginTop: 4,
  },
  pricingWarning: {
    width: "100%",
    display: "flex",
    alignItems: "flex-start",
    gap: 8,
    padding: "10px 12px",
    borderRadius: 10,
    border: "1px solid rgba(154, 100, 7, 0.5)",
    background: "rgba(245, 158, 11, 0.12)",
    color: "#90710f",
    boxSizing: "border-box",
  },
  pricingWarningIcon: {
    lineHeight: 1.2,
    marginTop: 1,
  },
  pricingWarningText: {
    fontSize: "0.84rem",
    lineHeight: 1.45,
  },
  tabBarSticky: {
    position: "sticky",
    top: -16, // the scroll container has 16px top padding; stick flush to its edge
    zIndex: 20,
    background: "var(--bg-app)",
    scrollbarWidth: "none",
  },
  tabBar: {
    display: "flex",
    justifyContent: "space-between",
    width: "100%",
    overflowX: "auto",
    WebkitOverflowScrolling: "touch",
    borderBottom: "1px solid var(--border-col)",
  },
  tabBtn: {
    flex: 1,
    padding: "12px 8px",
    background: "transparent",
    border: "none",
    borderRadius: 0,
    cursor: "pointer",
    fontFamily: "var(--font-display)",
    fontSize: "1.05rem",
    letterSpacing: "0.03em",
    transition: "color 0.2s, border-color 0.2s",
    outline: "none",
    boxShadow: "none",
    whiteSpace: "nowrap",
    textAlign: "center",
    minHeight: 44,
},
  tabContent: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
    width: "100%",
    paddingTop: 4,
  },
  card: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-col)",
    borderRadius: 14,
    padding: "18px 20px",
    width: "100%",
    boxSizing: "border-box",
  },
  cardTitle: {
    fontSize: "1rem",
    fontWeight: 700,
    fontFamily: "var(--font-display)",
    color: "var(--white)",
    marginBottom: 12,
  },
  sectionRow: {
    display: "flex",
    gap: 14,
    width: "100%",
    flexWrap: "wrap",
  },
  pill: {
    borderRadius: 20,
    display: "inline-block",
    lineHeight: 1.4,
  },
  linkBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: "0.82rem",
    color: "var(--cal-accent-fg)",
    textDecoration: "none",
    border: "1px solid var(--cal-accent)",
    borderRadius: 999,
    padding: "5px 10px",
  },
  overviewText: {
    color: "var(--white)",
    lineHeight: 1.7,
    fontSize: "0.95rem",
    margin: 0,
  },
  tipList: {
    margin: 0,
    padding: "0 0 0 18px",
  },
  tipItem: {
    color: "var(--white)",
    fontSize: "0.9rem",
    lineHeight: 1.7,
    marginBottom: 4,
  },
  noteText: {
    color: "var(--white)",
    fontSize: "0.9rem",
    lineHeight: 1.6,
    margin: 0,
  },
  hotelHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 6,
    gap: 12,
  },
  hotelName: {
    fontSize: "1.1rem",
    fontWeight: 700,
    fontFamily: "var(--font-display)",
    color: "var(--white)",
  },
  hotelType: {
    fontSize: "0.8rem",
    color: "var(--text-muted)",
    marginTop: 2,
    textTransform: "capitalize",
  },
  priceTag: {
    textAlign: "right",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  priceAmount: {
    fontSize: "0.92rem",
    fontWeight: 500,
    color: "var(--text-secondary)",
  },
  priceLabel: {
    fontSize: "0.72rem",
    color: "var(--text-muted)",
  },
  hotelLocation: {
    fontSize: "0.85rem",
    color: "var(--text-muted)",
    marginBottom: 6,
  },
  hotelWhy: {
    fontSize: "0.9rem",
    color: "var(--white)",
    lineHeight: 1.6,
    margin: 0,
  },
  activityHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
    gap: 8,
    flexWrap: "wrap",
  },
  activityName: {
    fontSize: "1.05rem",
    fontWeight: 700,
    fontFamily: "var(--font-display)",
    color: "var(--white)",
  },
  activityDesc: {
    fontSize: "0.9rem",
    color: "var(--white)",
    lineHeight: 1.6,
    margin: "0 0 10px",
  },
  activityMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    fontSize: "0.82rem",
    color: "var(--text-muted)",
  },
  dayCard: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-col)",
    borderRadius: 14,
    overflow: "hidden",
    width: "100%",
  },
  dayHeader: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    width: "100%",
    padding: "14px 18px",
    background: "transparent",
    border: "none",
    borderRadius: 0,
    cursor: "pointer",
    color: "var(--white)",
    textAlign: "left",
  },
  dayNum: {
    fontSize: "0.75rem",
    fontWeight: 700,
    color: "var(--cal-accent)",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    flexShrink: 0,
    minWidth: 40,
  },
  dayTheme: {
    fontSize: "1rem",
    fontWeight: 700,
    fontFamily: "var(--font-display)",
    flex: 1,
    color: "var(--white)",
  },
  dayCost: {
    fontSize: "0.8rem",
    color: "var(--text-muted)",
  },
  dayChevron: {
    fontSize: "0.7rem",
    color: "var(--text-muted)",
  },
  dayBody: {
    padding: "4px 18px 16px",
    borderTop: "1px solid var(--border-col)",
  },
  dayDate: {
    fontSize: "0.8rem",
    color: "var(--text-muted)",
    marginBottom: 10,
    marginTop: 10,
  },
  daySlot: {
    marginBottom: 12,
  },
  daySlotLabel: {
    fontSize: "0.78rem",
    fontWeight: 700,
    color: "var(--cal-accent)",
    marginBottom: 4,
  },
  daySlotText: {
    fontSize: "0.9rem",
    color: "var(--white)",
    lineHeight: 1.6,
  },
  mealsRow: {
    display: "flex",
    gap: 10,
    flexWrap: "wrap",
    marginTop: 12,
    paddingTop: 12,
    borderTop: "1px solid var(--border-col)",
  },
  mealItem: {
    flex: "1 1 120px",
    background: "rgba(255,255,255,0.04)",
    borderRadius: 8,
    padding: "8px 12px",
  },
  mealLabel: {
    fontSize: "0.72rem",
    fontWeight: 700,
    color: "var(--text-muted)",
    marginBottom: 3,
  },
  mealText: {
    fontSize: "0.85rem",
    color: "var(--white)",
    lineHeight: 1.4,
  },
  budgetSummary: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 20,
  },
  // Money figures use the body font: the pixel display font makes digits
  // like 5/8 and C/O hard to tell apart at a glance.
  budgetTotal: {
    fontSize: "clamp(1.35rem, 6vw, 1.8rem)",
    fontWeight: 800,
    fontVariantNumeric: "tabular-nums",
    letterSpacing: "-0.01em",
    color: "var(--white)",
  },
  budgetLabel: {
    fontSize: "0.78rem",
    color: "var(--text-muted)",
    marginTop: 2,
  },
  budgetBadge: {
    padding: "8px 14px",
    borderRadius: 20,
    fontSize: "0.85rem",
    fontWeight: 700,
  },
  budgetRow: {
    marginBottom: 14,
  },
  budgetRowLabel: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "0.88rem",
    color: "var(--white)",
    marginBottom: 5,
  },
  barTrack: {
    height: 8,
    background: "rgba(255,255,255,0.08)",
    borderRadius: 4,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 4,
  },
  barPct: {
    fontSize: "0.72rem",
    color: "var(--text-muted)",
    textAlign: "right",
    marginTop: 2,
  },
  savingsTip: {
    marginTop: 14,
    padding: "10px 14px",
    background: "rgba(13,148,136,0.1)",
    border: "1px solid var(--cal-accent)",
    borderRadius: 8,
    fontSize: "0.88rem",
    color: "var(--white)",
    lineHeight: 1.6,
  },
  budgetCompare: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
  },
  divider: {
    height: 1,
    background: "var(--border-col)",
    margin: "4px 0",
  },
  empty: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100dvh",
    gap: 16,
  },
  emptyText: {
    color: "var(--text-muted)",
    fontSize: "1.1rem",
  },
  emptyState: {
    padding: "32px 16px",
    textAlign: "center",
    color: "var(--text-muted)",
    fontSize: "0.95rem",
  },
  backBtn: {
    padding: "12px 24px",
    border: "1px solid var(--border-col)",
    borderRadius: 10,
    background: "transparent",
    color: "var(--white)",
    cursor: "pointer",
    fontFamily: "var(--font-display)",
    fontSize: "1rem",
  },
};