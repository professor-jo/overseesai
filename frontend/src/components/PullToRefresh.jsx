import { useEffect, useRef, useState } from "react";
import { useGeneration } from "../contexts/GenerationContext";
import { useT } from "../i18n/LanguageContext";

const TRIGGER = 70;  // indicator travel needed to reload; the finger moves twice this
const MAX_PULL = 100;
// Places where dragging down already means something else.
const OWN_GESTURE = "[data-map-zoom], .calendar-picker, input, textarea, select";

function canPullFrom(target) {
  if (!(target instanceof Element) || target.closest(OWN_GESTURE)) return false;
  for (let el = target; el; el = el.parentElement) if (el.scrollTop > 0) return false;
  return true;
}

/**
 * Swipe down from the top of any page to reload the app at the map. The browser's
 * own pull-to-refresh can't work here because the document itself never scrolls.
 */
export default function PullToRefresh() {
  const t = useT();
  const { isGenerating } = useGeneration();
  const [pull, setPull] = useState(0);
  const [reloading, setReloading] = useState(false);
  const busy = useRef(false);
  useEffect(() => { busy.current = isGenerating || reloading; }, [isGenerating, reloading]);

  useEffect(() => {
    let start = null; // { x, y } while a touch could still become a pull
    let pulling = false;
    let distance = 0;
    const reset = () => { start = null; pulling = false; distance = 0; setPull(0); };

    const onStart = (e) => {
      if (busy.current || e.touches.length !== 1 || !canPullFrom(e.target)) { reset(); return; }
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onMove = (e) => {
      if (!start) return;
      if (e.touches.length !== 1) { reset(); return; }
      const dx = Math.abs(e.touches[0].clientX - start.x);
      const dy = e.touches[0].clientY - start.y;
      if (!pulling) {
        if (Math.max(dx, Math.abs(dy)) < 10) return;            // undecided
        if (dy < dx * 1.5) { start = null; return; }            // sideways or upwards
        pulling = true;
      }
      if (e.cancelable) e.preventDefault();                     // no rubber-banding underneath
      distance = Math.max(0, Math.min(MAX_PULL, dy / 2));
      setPull(distance);
    };
    const onEnd = () => {
      if (pulling && distance >= TRIGGER) {
        start = null; pulling = false;
        setReloading(true);
        window.location.assign("/");
      } else if (start || pulling) reset();
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", reset);
    // Coming back with the Back button can restore this page mid-reload.
    const onShow = (e) => { if (e.persisted) { setReloading(false); reset(); } };
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", reset);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  if (!pull && !reloading) return null;
  const armed = reloading || pull >= TRIGGER;
  return (
    <div role="status" style={{
      position: "fixed", top: 0, left: "50%", zIndex: 10000, pointerEvents: "none",
      transform: `translate(-50%, ${Math.round(pull)}px)`, opacity: Math.min(1, pull / 40),
      display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", borderRadius: 999, whiteSpace: "nowrap",
      background: armed ? "var(--cal-accent)" : "var(--bg-card-solid)", color: armed ? "#fff" : "var(--white)",
      border: "1px solid var(--cal-accent)", boxShadow: "0 4px 16px rgba(0,0,0,0.18)",
      fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "0.9rem",
    }}>
      <span aria-hidden="true">{armed ? "🗺️" : "↓"}</span>
      {t(reloading ? "pull.loading" : armed ? "pull.release" : "pull.hint")}
    </div>
  );
}
