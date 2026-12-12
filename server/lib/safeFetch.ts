import dns from "dns/promises";
import net from "net";

/**
 * fetch() for addresses that come from outside (webhook payloads, user settings).
 *
 * Refuses the server's own network: localhost, private ranges and the cloud metadata
 * address (169.254.169.254, which hands out the server's AWS credentials). Redirects are
 * followed one hop at a time and every hop is checked again, so a public address can't
 * bounce the request inward.
 *
 * Known gap: the name is looked up here and again by fetch, so a host that changes its
 * answer between the two lookups (DNS rebinding) isn't caught.
 */

export class UnsafeUrlError extends Error {}

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    // IPv4 inside IPv6 (::ffff:a.b.c.d, the hex form ::ffff:a9fe:a9fe that URL parsing produces,
    // and the old ::a.b.c.d form): judge the IPv4 address inside.
    const dotted = lower.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
    if (dotted) return isPrivateAddress(dotted[1]);
    const hex = lower.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16);
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    // NAT64 (64:ff9b::a.b.c.d) also wraps an IPv4 address.
    const nat64 = lower.match(/^64:ff9b::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (nat64) {
      const hi = parseInt(nat64[1], 16), lo = parseInt(nat64[2], 16);
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return lower === "::" || lower === "::1" || lower.startsWith("fe8") || lower.startsWith("fe9")
      || lower.startsWith("fea") || lower.startsWith("feb") || lower.startsWith("fc") || lower.startsWith("fd")
      || lower.startsWith("ff");
  }
  return false;
}

/** Throws UnsafeUrlError unless the URL is http(s) on a public address. */
export async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UnsafeUrlError("Only web addresses are allowed");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new UnsafeUrlError("That address isn't allowed");
  }
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new UnsafeUrlError("That address isn't allowed");
    return;
  }
  let addresses: string[] = [];
  try {
    addresses = (await dns.lookup(host, { all: true })).map((a) => a.address);
  } catch {
    // Unknown name: fetch can't reach it either, so there's nothing to protect here.
    return;
  }
  if (addresses.some(isPrivateAddress)) throw new UnsafeUrlError("That address isn't allowed");
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxRedirects?: number;
}

/** Like fetch(), but only to public addresses (checked on every redirect). Throws UnsafeUrlError. */
export async function safeFetch(input: string | URL, init: RequestInit = {}, opts: SafeFetchOptions = {}): Promise<Response> {
  const maxRedirects = opts.maxRedirects ?? 3;
  const signal = init.signal ?? AbortSignal.timeout(opts.timeoutMs ?? 30_000);
  let url = new URL(String(input));
  for (let hop = 0; ; hop++) {
    await assertPublicUrl(url);
    const res = await fetch(url, { ...init, redirect: "manual", signal });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= maxRedirects) throw new UnsafeUrlError("Too many redirects");
      await res.body?.cancel().catch(() => {});
      url = new URL(location, url);
      continue;
    }
    return res;
  }
}

/** Reads a response body, refusing anything larger than maxBytes. */
export async function readBodyCapped(res: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new UnsafeUrlError(`File is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
  }
  if (!res.body) return Buffer.from(await res.arrayBuffer());
  const chunks: Buffer[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new UnsafeUrlError(`File is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}
