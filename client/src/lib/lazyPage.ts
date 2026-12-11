import { lazy, type ComponentType } from "react";

/**
 * Pages load on demand (their own file), so a refresh only downloads the page being opened.
 *
 * After a deploy the old page files are gone: a tab opened before it would fail to load a page.
 * Then the page reloads once to pick up the new version (not again within a minute, so a real
 * outage shows the error instead of reloading forever).
 */
const RELOAD_KEY = "chroney:newVersionReloadAt";

export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((err) => {
      if (reloadForNewVersion()) return new Promise<{ default: T }>(() => {});
      throw err;
    }),
  );
}

/** For a file that exports several pages: lazyNamed(() => import("./x"), "PageName"). */
export function lazyNamed<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazyPage(() => load().then((m) => ({ default: m[name] as unknown as ComponentType<any> })));
}
