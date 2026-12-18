/**
 * Site names for "where the website chat really runs" (super admin Accounts list).
 * Shared by the server (what to record) and the client (does it match the website set on the account).
 */

/** "https://www.Shop.com:8080/a?b" → "shop.com"; null when it isn't a web address. */
export function siteHostOf(url: string | null | undefined): string | null {
  const raw = (url || "").trim();
  if (!raw) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

/**
 * Hosts that are not a real place the chat is embedded: local machines, bare IP addresses,
 * tunnels and page proxies (ngrok, Google Translate, web caches), and code playgrounds.
 * Our own portal and agency addresses are checked on the server.
 */
export function isTestOrProxyHost(host: string): boolean {
  if (!host.includes(".")) return true; // localhost, intranet names
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return true; // IPv4 / IPv6
  return /(^|\.)(localhost|local|test|example|invalid|internal|lan|home\.arpa)$/.test(host)
    || /(^|\.)(example\.(com|org|net)|ngrok\.io|ngrok-free\.app|ngrok\.app|ngrok\.dev|trycloudflare\.com|loca\.lt|localtunnel\.me|serveo\.net|translate\.goog|googleusercontent\.com|webcache\.googleusercontent\.com|archive\.org|archive\.ph|bingj\.com|codepen\.io|cdpn\.io|jsfiddle\.net|fiddle\.jshell\.net|codesandbox\.io|csb\.app|stackblitz\.com|webcontainer\.io|htmlpreview\.github\.io|replit\.dev|repl\.co|replit\.app)$/.test(host);
}

/** True when the two hosts are the same site, or one is a sub-domain of the other. */
export function isSameSite(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

export interface EmbedHostSeen {
  host: string;
  lastSeenAt: string;
  lastPageUrl: string | null;
}
