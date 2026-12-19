import { useEffect, useRef, useState } from "react";

/**
 * A live preview of an animated chat character (boy, girl or elephant): the same drawing and idle
 * movement (blinking, looking around, breathing) the website chat button uses. It loads
 * /chroney-characters.js once; until then the still picture shows.
 */
type Characters = { avatarHtml: (kind: string) => string; injectCss: () => void };

let loading: Promise<Characters | null> | null = null;
function loadCharacters(): Promise<Characters | null> {
  const w = window as unknown as { HiChroneyCharacters?: Characters };
  if (w.HiChroneyCharacters) return Promise.resolve(w.HiChroneyCharacters);
  if (!loading) {
    loading = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "/chroney-characters.js?v=1";
      script.async = true;
      script.onload = () => resolve(w.HiChroneyCharacters ?? null);
      script.onerror = () => { loading = null; resolve(null); };
      document.head.appendChild(script);
    });
  }
  return loading;
}

export const ANIMATED_CHARACTERS = [
  { type: "animated-boy", kind: "boy", label: "Boy" },
  { type: "animated-girl", kind: "girl", label: "Girl" },
  { type: "animated-elephant", kind: "elephant", label: "Elephant" },
] as const;

export function AnimatedCharacter({ kind, size = 64 }: { kind: string; size?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    loadCharacters().then((chars) => {
      if (cancelled || !chars || !ref.current) return;
      chars.injectCss();
      ref.current.innerHTML = chars.avatarHtml(kind);
      setReady(true);
    });
    return () => { cancelled = true; };
  }, [kind]);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="block rounded-full overflow-hidden"
      style={{
        width: size,
        height: size,
        lineHeight: 0,
        background: ready ? undefined : `url(/avatars/avatar-animated-${kind}.png) center / cover no-repeat`,
      }}
    />
  );
}
