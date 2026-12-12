import { useEffect, useRef } from "react";

/**
 * Put inside a page's scroll container. On phones the top buttons have no bar
 * behind them, so they scroll away with the page instead of covering it.
 */
export default function TitleBarFollow() {
  const marker = useRef(null);
  useEffect(() => {
    const scroller = marker.current?.parentElement;
    if (!scroller) return;
    const root = document.documentElement;
    const follow = () => root.style.setProperty("--bar-shift", `${Math.min(80, Math.max(0, scroller.scrollTop))}px`);
    follow();
    scroller.addEventListener("scroll", follow, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", follow);
      root.style.removeProperty("--bar-shift");
    };
  }, []);
  return <span ref={marker} hidden />;
}
