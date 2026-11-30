/**
 * How group Insights counts leads against LeadSquared, per channel (website / WhatsApp):
 * sent, or not sent and why. Shared by the server (counting) and the page / PDF (wording).
 */

export const NOT_SENT_REASONS = ["waiting", "invalid_number", "failed", "not_qualified", "not_tried", "deleted_unknown"] as const;
export type NotSentReason = (typeof NOT_SENT_REASONS)[number];
export type SyncBucket = "sent" | NotSentReason;

export const NOT_SENT_LABEL: Record<NotSentReason, string> = {
  waiting: "Waiting for details",
  invalid_number: "Number looks invalid",
  failed: "Failed to send",
  not_qualified: "Not qualified",
  not_tried: "Not sent yet",
  deleted_unknown: "Deleted before the reason was kept",
};

/**
 * A person can have several website leads; the best one decides (sent beats waiting beats
 * failed …). This order is also the SQL rank used to pick it (lower = better).
 */
export const BUCKET_RANK: SyncBucket[] = ["sent", "waiting", "invalid_number", "failed", "not_qualified", "not_tried"];

/** One LeadSquared status → its bucket. */
export function lsqBucket(status: string | null | undefined): SyncBucket {
  switch (status) {
    case "synced": return "sent";
    case "pending":
    case "waiting":
    case "waiting_journey": return "waiting";
    case "invalid_phone": return "invalid_number";
    case "failed":
    case "permanently_failed":
    case "needs_attention": return "failed";
    case "disqualified": return "not_qualified";
    default: return "not_tried";
  }
}

/** A lead removed by auto-delete: its recorded status, else only "was it synced" (older rows). */
export function deletedLeadBucket(lsqStatus: string | null | undefined, synced: boolean): SyncBucket {
  if (lsqStatus) return lsqBucket(lsqStatus);
  return synced ? "sent" : "deleted_unknown";
}

export type NotSentCounts = Record<NotSentReason, number>;

/** One channel of one account (or the group total). */
export interface ChannelSync {
  /** Every lead of the channel in the period (deleted ones included). */
  leads: number;
  /** Of those, sent to LeadSquared. */
  sent: number;
  /** The rest, by reason. Only meaningful when LeadSquared is connected. */
  notSent: NotSentCounts;
  /** LeadSquared is connected for this channel (or leads were sent to it in the period). */
  lsqConnected: boolean;
}

/** Group totals of one channel: everything, and the part on accounts with LeadSquared. */
export interface ChannelSyncTotals {
  leads: number;
  sent: number;
  /** Leads of accounts with LeadSquared on this channel: the base of the "sent" percentage. */
  leadsOnLsq: number;
  /** Why leads of those accounts weren't sent. */
  notSent: NotSentCounts;
  /** Leads of accounts without LeadSquared on this channel (never sent, not a failure). */
  noLsqLeads: number;
  /** How many accounts have LeadSquared on this channel. */
  lsqAccounts: number;
}

export function emptyNotSent(): NotSentCounts {
  return { waiting: 0, invalid_number: 0, failed: 0, not_qualified: 0, not_tried: 0, deleted_unknown: 0 };
}

/** Counts per bucket → one channel's figures. */
export function channelFromBuckets(counts: Partial<Record<SyncBucket, number>>, lsqOn: boolean): ChannelSync {
  const notSent = emptyNotSent();
  for (const r of NOT_SENT_REASONS) notSent[r] = counts[r] ?? 0;
  const sent = counts.sent ?? 0;
  const leads = sent + NOT_SENT_REASONS.reduce((n, r) => n + notSent[r], 0);
  return { leads, sent, notSent, lsqConnected: lsqOn || sent > 0 };
}

/** Adds accounts' channel figures into group totals. */
export function sumChannel(channels: ChannelSync[]): ChannelSyncTotals {
  const t: ChannelSyncTotals = { leads: 0, sent: 0, leadsOnLsq: 0, notSent: emptyNotSent(), noLsqLeads: 0, lsqAccounts: 0 };
  for (const c of channels) {
    t.leads += c.leads;
    t.sent += c.sent;
    if (c.lsqConnected) {
      t.lsqAccounts++;
      t.leadsOnLsq += c.leads;
      for (const r of NOT_SENT_REASONS) t.notSent[r] += c.notSent[r];
    } else {
      t.noLsqLeads += c.leads;
    }
  }
  return t;
}

/** "60%", or "—" when there is nothing to divide by. */
export function percentOf(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}
