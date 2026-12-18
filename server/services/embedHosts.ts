import type { Request } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { widgetEmbedHosts } from "@shared/schema";
import { isTestOrProxyHost, siteHostOf, type EmbedHostSeen } from "@shared/embedHosts";
import { agencyForHost, isPlatformDomain, requestHost } from "./agencyBrandService";

/**
 * Where each account's website chat really runs (widget_embed_hosts).
 *
 * The widget reports the page address when it loads (/api/widget/page-visit). The site is taken
 * from the browser's Origin header when it disagrees with the reported address, so a made-up
 * address can't add a site. Each account + site is written at most once every 15 minutes.
 * Only the address without its query string is kept.
 */

const WRITE_EVERY_MS = 15 * 60_000;
const lastWrite = new Map<string, number>();

function pageWithoutQuery(pageUrl: string | null | undefined): string | null {
  try {
    const u = new URL(String(pageUrl));
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return `${u.origin}${u.pathname}`.slice(0, 500);
  } catch {
    return null;
  }
}

/** The site the widget is running on for this request, or null when it is ours / a test page. */
export function embedHostOfRequest(req: Request, pageUrl: string | null | undefined): { host: string; page: string | null } | null {
  const origin = req.headers.origin;
  const originHost = origin && origin !== "null" ? siteHostOf(origin) : null;
  const pageHost = siteHostOf(pageUrl);
  let host = pageHost;
  let page = pageWithoutQuery(pageUrl);
  if (originHost && originHost !== pageHost) { host = originHost; page = null; }
  if (!host) return null;
  if (isTestOrProxyHost(host) || isPlatformDomain(host)) return null;
  const ownHost = siteHostOf(requestHost(req));
  if (ownHost && host === ownHost) return null; // our portal (or an agency's portal address) itself
  return { host: host.slice(0, 253), page };
}

/** Remembers that the chat ran on this site (fire-and-forget; never throws). */
export async function recordEmbedHost(businessAccountId: string, req: Request, pageUrl: string | null | undefined): Promise<void> {
  try {
    const seen = embedHostOfRequest(req, pageUrl);
    if (!seen) return;
    const key = `${businessAccountId}|${seen.host}`;
    const now = Date.now();
    if (now - (lastWrite.get(key) ?? 0) < WRITE_EVERY_MS) return;
    if (lastWrite.size > 50_000) lastWrite.clear();
    lastWrite.set(key, now);
    if (await agencyForHost(seen.host)) return; // an agency's own portal address
    await db.insert(widgetEmbedHosts)
      .values({ businessAccountId, host: seen.host, lastPageUrl: seen.page })
      .onConflictDoUpdate({
        target: [widgetEmbedHosts.businessAccountId, widgetEmbedHosts.host],
        set: { lastSeenAt: sql`now()`, lastPageUrl: sql`coalesce(excluded.last_page_url, ${widgetEmbedHosts.lastPageUrl})` },
      });
  } catch (err: any) {
    // An account deleted meanwhile, or a short database hiccup: just not recorded this time.
    if (!/foreign key/i.test(String(err?.message))) console.warn("[Embed hosts] not recorded:", err?.message);
  }
}

/** Sites per account, newest first, all in one query (at most `perAccount` each, plus the total). */
export async function getEmbedHosts(businessAccountIds: string[], perAccount = 20): Promise<Map<string, { hosts: EmbedHostSeen[]; total: number }>> {
  const out = new Map<string, { hosts: EmbedHostSeen[]; total: number }>();
  if (businessAccountIds.length === 0) return out;
  const ids = sql.join(businessAccountIds.map((id) => sql`${id}`), sql`, `);
  const result: any = await db.execute(sql`
    SELECT business_account_id, host, last_seen_at, last_page_url
    FROM widget_embed_hosts
    WHERE business_account_id IN (${ids})
    ORDER BY business_account_id, last_seen_at DESC
  `);
  for (const row of result.rows ?? []) {
    const entry = out.get(row.business_account_id) ?? { hosts: [], total: 0 };
    entry.total++;
    if (entry.hosts.length < perAccount) {
      entry.hosts.push({ host: row.host, lastSeenAt: new Date(row.last_seen_at).toISOString(), lastPageUrl: row.last_page_url ?? null });
    }
    out.set(row.business_account_id, entry);
  }
  return out;
}
