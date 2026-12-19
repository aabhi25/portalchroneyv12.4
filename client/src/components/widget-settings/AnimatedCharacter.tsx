import { useEffect, useRef, useState } from "react";

/**
 * A live preview of a 3D chat character (boy, girl or elephant): the same drawing and movement
 * the website chat button uses (blinking, looking around, now and then a short silent activity).
 * It loads /chroney-characters.js once; until then, or if the browser cannot draw 3D, the still
 * picture shows.
 */
type Characters = { attach: (canvas: HTMLCanvasElement, kind: string) => (() => void) | null };

let loading: Promise<Characters | null> | null = null;
function loadCharacters(): Promise<Characters | null> {
  const w = window as unknown as { HiChroneyCharacters?: Characters };
  if (w.HiChroneyCharacters) return Promise.resolve(w.HiChroneyCharacters);
  if (!loading) {
    loading = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "/chroney-characters.js?v=2";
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
  const ref = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | null = null;
    loadCharacters().then((chars) => {
      if (cancelled || !chars || !ref.current) return;
      stop = chars.attach(ref.current, kind);
      if (stop) setLive(true);
    });
    return () => { cancelled = true; stop?.(); setLive(false); };
  }, [kind]);
  return (
    <span
      aria-hidden="true"
      className="block rounded-full overflow-hidden"
      style={{
        width: size,
        height: size,
        lineHeight: 0,
        background: live ? undefined : `url(/avatars/avatar-animated-${kind}.png) center / cover no-repeat`,
      }}
    >
      <canvas ref={ref} style={{ width: size, height: size, display: "block" }} />
    </span>
  );
}
