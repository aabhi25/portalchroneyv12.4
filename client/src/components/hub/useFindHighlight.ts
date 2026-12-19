import { useEffect } from "react";
import { useLocation, useSearch } from "wouter";

const RING = ["ring-2", "ring-purple-400", "ring-offset-2", "rounded-xl", "transition-shadow"];

/**
 * ?find=<id> on a settings screen: once the card marked data-find="<id>" is on screen (screens
 * load their settings first), scroll to it and ring it for 2 seconds.
 * Marks: data-find="<id>", or data-find-also="<id> <id>" on a card that holds hidden ones.
 */
export function useFindHighlight() {
  const [location] = useLocation();
  const search = useSearch();
  useEffect(() => {
    const find = new URLSearchParams(search).get("find");
    if (!find) return;
    let tries = 0;
    let ringTimer: ReturnType<typeof setTimeout> | undefined;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const poll = setInterval(() => {
      const id = CSS.escape(find);
      // A card that is not on screen (e.g. Chat messages while the Simple bubble is chosen) falls
      // back to the card that holds it, marked data-find-also.
      const el = document.querySelector<HTMLElement>(`[data-find="${id}"]`)
        ?? (tries >= 10 ? document.querySelector<HTMLElement>(`[data-find-also~="${id}"]`) : null);
      if (!el && ++tries < 40) return;
      clearInterval(poll);
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      el.classList.add(...RING);
      // Again once the rest of the screen has loaded, in case it pushed the card down.
      settleTimer = setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 600);
      ringTimer = setTimeout(() => el.classList.remove(...RING), 2000);
    }, 150);
    return () => { clearInterval(poll); clearTimeout(ringTimer); clearTimeout(settleTimer); };
  }, [location, search]);
}
