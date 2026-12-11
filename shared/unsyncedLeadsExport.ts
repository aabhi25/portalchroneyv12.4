/**
 * Super admin → account group → Unsynced leads → Download: the columns a PDF / Excel file can have
 * (server/services/unsyncedLeadsExport.ts builds the file, client GroupUnsyncedLeads picks them).
 */

export const EXPORT_COLUMNS = [
  { key: "name", label: "Name" },
  { key: "mobile", label: "Mobile" },
  { key: "whatsapp", label: "WhatsApp number" },
  { key: "email", label: "Email" },
  { key: "course", label: "Course" },
  { key: "score", label: "Score" },
  { key: "temperature", label: "Hot / warm / cold" },
  { key: "why", label: "Why this score" },
  { key: "summary", label: "AI summary" },
  { key: "nextStep", label: "Next step" },
  { key: "account", label: "Account" },
  { key: "channel", label: "Channel" },
  { key: "date", label: "Date" },
  { key: "status", label: "Status" },
  { key: "error", label: "Error" },
  { key: "topics", label: "Chat topics" },
] as const;

export type ExportColumn = typeof EXPORT_COLUMNS[number]["key"];

export const DEFAULT_EXPORT_COLUMNS: ExportColumn[] = ["name", "mobile", "email", "course", "temperature", "score", "account", "date"];

export const EXPORT_COLUMN_LABEL: Record<ExportColumn, string> =
  Object.fromEntries(EXPORT_COLUMNS.map(c => [c.key, c.label])) as Record<ExportColumn, string>;

export const isExportColumn = (v: unknown): v is ExportColumn => EXPORT_COLUMNS.some(c => c.key === v);

/** At most this many leads in one file; the courses not read yet are read for at most READ_COURSES_MAX. */
export const EXPORT_MAX_LEADS = 3000;
export const READ_COURSES_MAX = 200;

export interface UnsyncedExportRequest {
  format: "pdf" | "csv";
  columns: ExportColumn[];
  /** The leads in the order they go in the file (the page applies the filters, order and top N). */
  leads: { channel: "website" | "whatsapp"; id: string }[];
  /** Same time window as the page, so the server finds the same rows. ISO times or null. */
  from: string | null;
  to: string | null;
  /** Lines printed under the PDF title, e.g. "Last 7 days · Hot only · Top 50, hottest first". */
  description: string;
}

/** Why a lead isn't in LeadSquared (server/services/groupUnsyncedLeads.ts reasonFor). */
export type UnsyncedReason = "not_sent" | "failed" | "sending" | "waiting_journey" | "invalid_phone" | "not_qualified" | "no_crm";
export const UNSYNCED_REASON_LABEL: Record<UnsyncedReason, string> = {
  not_sent: "Not sent yet",
  failed: "Failed",
  sending: "Sending",
  waiting_journey: "Waiting for journey step",
  invalid_phone: "Mobile looks wrong",
  not_qualified: "Not qualified",
  no_crm: "LeadSquared not set up",
};
