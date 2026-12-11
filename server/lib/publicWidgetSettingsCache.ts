/**
 * Short-lived cache for GET /api/widget-settings/public.
 *
 * Every visitor on every customer website loads this when the chat widget opens, and
 * building it takes ~10 database lookups; under load it was the slowest public call.
 * Answers are kept for TTL_MS per account, and visitors who arrive together share one build.
 *
 * Saving widget settings clears the account at once (storage.upsertWidgetSettings), and any
 * agency change clears everything (clearAgencyHostCache).
 * Other inputs (feature switches, OTP, WhatsApp number, language...) show on the
 * website within TTL_MS. The app runs as one process, so an in-memory map is enough.
 */

const TTL_MS = 15_000;
const MAX_ACCOUNTS = 2_000;

interface Entry<T> { at: number; value: Promise<T> }

const entries = new Map<string, Entry<any>>();

export const publicWidgetSettingsCache = {
  get<T>(businessAccountId: string, build: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = entries.get(businessAccountId);
    if (hit && now - hit.at < TTL_MS) return hit.value;

    const value = build();
    entries.delete(businessAccountId);
    entries.set(businessAccountId, { at: now, value });
    // A failed build isn't kept: the next visitor tries again.
    value.catch(() => {
      if (entries.get(businessAccountId)?.value === value) entries.delete(businessAccountId);
    });
    if (entries.size > MAX_ACCOUNTS) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    return value;
  },

  invalidate(businessAccountId: string): void {
    entries.delete(businessAccountId);
  },

  /** Every account at once (an agency's branding reaches all its clients). */
  clear(): void {
    entries.clear();
  },
};
