import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  DEFAULT_EXPORT_COLUMNS, EXPORT_COLUMNS, EXPORT_COLUMN_LABEL, EXPORT_MAX_LEADS, READ_COURSES_MAX,
  type ExportColumn, type UnsyncedExportRequest,
} from "@shared/unsyncedLeadsExport";

/**
 * Unsynced leads → Download: which leads (the page's filters, all or the top N, hottest or newest
 * first), which columns in which order, PDF or Excel. Courses not read yet are read first (AI), then
 * the server makes the file. The choice is remembered in this browser.
 */

export interface DownloadRow {
  id: string;
  channel: "website" | "whatsapp";
  createdAt: string | null;
  /** The score shown on the page (refreshed or as listed). */
  score: number | null;
  /** The course was read from the chat by AI (on this visit or before). */
  courseRead: boolean;
}

type Order = "hottest" | "newest";
interface Saved { columns: { key: ExportColumn; on: boolean }[]; format: "pdf" | "csv"; howMany: "all" | "top"; top: number; order: Order }

const STORAGE_KEY = "unsyncedLeadsDownload";

function loadSaved(): Saved {
  const fallback: Saved = {
    columns: EXPORT_COLUMNS.map(c => ({ key: c.key, on: DEFAULT_EXPORT_COLUMNS.includes(c.key) })),
    format: "pdf", howMany: "top", top: 50, order: "hottest",
  };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as Partial<Saved> | null;
    if (!raw) return fallback;
    const known = (raw.columns ?? []).filter(c => EXPORT_COLUMNS.some(x => x.key === c?.key));
    // Columns added since the choice was saved go at the end, off.
    const columns = [...known, ...EXPORT_COLUMNS.filter(c => !known.some(k => k.key === c.key)).map(c => ({ key: c.key, on: false }))];
    return {
      columns,
      format: raw.format === "csv" ? "csv" : "pdf",
      howMany: raw.howMany === "all" ? "all" : "top",
      top: Number.isFinite(raw.top) && (raw.top as number) > 0 ? Math.min(raw.top as number, EXPORT_MAX_LEADS) : 50,
      order: raw.order === "newest" ? "newest" : "hottest",
    };
  } catch {
    return fallback;
  }
}

export function UnsyncedLeadsDownload({
  open, onClose, groupId, rows, from, to, filterText, readCourses,
}: {
  open: boolean;
  onClose: () => void;
  groupId: string;
  /** The leads matching the page's filters. */
  rows: DownloadRow[];
  from: string | null;
  to: string | null;
  /** The page's filters in words, e.g. "Last 7 days, Hot only". */
  filterText: string;
  /** Reads the course (AI) for these leads, calling back as each batch finishes. */
  readCourses: (leads: { channel: DownloadRow["channel"]; id: string }[], onDone: (n: number) => void) => Promise<void>;
}) {
  const { toast } = useToast();
  const [saved, setSaved] = useState<Saved>(loadSaved);
  const [readMissing, setReadMissing] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* storage blocked */ }
  }, [saved]);

  const picked = useMemo(() => {
    const ordered = saved.order === "hottest"
      ? [...rows].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
      : [...rows].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return saved.howMany === "top" ? ordered.slice(0, saved.top) : ordered.slice(0, EXPORT_MAX_LEADS);
  }, [rows, saved.order, saved.howMany, saved.top]);
  const whatsapp = picked.filter(r => r.channel === "whatsapp").length;
  const unread = picked.filter(r => !r.courseRead);
  const toRead = unread.slice(0, READ_COURSES_MAX);
  const columns = saved.columns.filter(c => c.on).map(c => c.key);

  const move = (i: number, by: -1 | 1) => setSaved(s => {
    const next = [...s.columns];
    const j = i + by;
    if (j < 0 || j >= next.length) return s;
    [next[i], next[j]] = [next[j], next[i]];
    return { ...s, columns: next };
  });

  const download = async () => {
    try {
      if (readMissing && toRead.length) {
        let done = 0;
        setBusy(`Reading chats… 0 of ${toRead.length}`);
        await readCourses(toRead.map(r => ({ channel: r.channel, id: r.id })), n => {
          done += n;
          setBusy(`Reading chats… ${Math.min(done, toRead.length)} of ${toRead.length}`);
        });
      }
      setBusy("Making the file…");
      const howMany = saved.howMany === "top" ? `Top ${saved.top}` : "All";
      const body: UnsyncedExportRequest = {
        format: saved.format,
        columns,
        leads: picked.map(r => ({ channel: r.channel, id: r.id })),
        from,
        to,
        description: [filterText, `${howMany}, ${saved.order === "hottest" ? "hottest first" : "newest first"}`].filter(Boolean).join(" - "),
      };
      const res = await fetch(`/api/super-admin/account-groups/${groupId}/unsynced-leads/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Could not make the file");
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || `unsynced-leads.${saved.format}`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      onClose();
    } catch (err: any) {
      toast({ title: "Download failed", description: err?.message || "Please try again.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] max-w-xl flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle>Download leads</DialogTitle>
          <DialogDescription>From the {rows.length} lead{rows.length === 1 ? "" : "s"} matching the filters on this page.</DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-gray-900">Which leads</h3>
            <RadioGroup value={saved.howMany} onValueChange={v => setSaved(s => ({ ...s, howMany: v as Saved["howMany"] }))} className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <RadioGroupItem value="top" id="dl-top" />
                <Label htmlFor="dl-top" className="font-normal">Top</Label>
                <Input
                  type="number" min={1} max={EXPORT_MAX_LEADS} value={saved.top}
                  onChange={e => setSaved(s => ({ ...s, howMany: "top", top: Math.max(1, Math.min(EXPORT_MAX_LEADS, parseInt(e.target.value, 10) || 1)) }))}
                  className="h-8 w-20" data-testid="download-top"
                />
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="all" id="dl-all" />
                <Label htmlFor="dl-all" className="font-normal">All</Label>
              </div>
              <Select value={saved.order} onValueChange={v => setSaved(s => ({ ...s, order: v as Order }))}>
                <SelectTrigger className="h-8 w-[150px]" data-testid="download-order"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="hottest">Hottest first</SelectItem>
                  <SelectItem value="newest">Newest first</SelectItem>
                </SelectContent>
              </Select>
            </RadioGroup>
            <p className="text-sm text-gray-600" data-testid="download-count">
              <span className="font-medium text-gray-900">{picked.length} lead{picked.length === 1 ? "" : "s"}</span>
              {picked.length > 0 && <> · {whatsapp} WhatsApp, {picked.length - whatsapp} website</>}
            </p>
            {unread.length > 0 && (
              <label className="flex items-start gap-2 text-sm text-gray-700">
                <Checkbox checked={readMissing} onCheckedChange={v => setReadMissing(v === true)} className="mt-0.5" />
                <span>
                  Read the course from the chat first for {toRead.length} lead{toRead.length === 1 ? "" : "s"} not read yet (AI)
                  {unread.length > toRead.length && <span className="text-gray-500">. The other {unread.length - toRead.length} keep the course found so far.</span>}
                </span>
              </label>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-900">Columns</h3>
            <p className="text-xs text-gray-500">Tick the ones you want; the arrows set the order.{saved.format === "pdf" && " About 10 columns fit well on a PDF page."}</p>
            <ul className="divide-y rounded-md border">
              {saved.columns.map((c, i) => (
                <li key={c.key} className="flex items-center gap-2 px-3 py-1.5">
                  <Checkbox
                    id={`dl-col-${c.key}`}
                    checked={c.on}
                    onCheckedChange={v => setSaved(s => ({ ...s, columns: s.columns.map(x => (x.key === c.key ? { ...x, on: v === true } : x)) }))}
                    data-testid={`download-col-${c.key}`}
                  />
                  <Label htmlFor={`dl-col-${c.key}`} className={`flex-1 font-normal ${c.on ? "text-gray-900" : "text-gray-500"}`}>{EXPORT_COLUMN_LABEL[c.key]}</Label>
                  <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${EXPORT_COLUMN_LABEL[c.key]} up`}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === saved.columns.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${EXPORT_COLUMN_LABEL[c.key]} down`}>
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-900">Format</h3>
            <RadioGroup value={saved.format} onValueChange={v => setSaved(s => ({ ...s, format: v as Saved["format"] }))} className="flex gap-5">
              <div className="flex items-center gap-2"><RadioGroupItem value="pdf" id="dl-pdf" /><Label htmlFor="dl-pdf" className="font-normal">PDF</Label></div>
              <div className="flex items-center gap-2"><RadioGroupItem value="csv" id="dl-csv" /><Label htmlFor="dl-csv" className="font-normal">Excel (CSV)</Label></div>
            </RadioGroup>
          </section>
        </div>

        <DialogFooter className="items-center gap-2 border-t px-5 py-3 sm:justify-between">
          <span className="text-sm text-gray-500">{busy}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={!!busy}>Cancel</Button>
            <Button onClick={download} disabled={!!busy || !columns.length || !picked.length} data-testid="download-go">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Download
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
