// "Re-read documents" pop-up for a WhatsApp lead: reads the document photos stored for the lead
// again, shows what was found and which empty lead fields it fills, then (on the staff's OK)
// fills them and sends the lead to the CRM. Values already on the lead are never changed.
import { useEffect, useRef, useState } from "react";
import { Loader2, ScanSearch, CheckCircle, XCircle, AlertTriangle, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { queryClient } from "@/lib/queryClient";

interface RereadPhoto {
  attachmentId: string;
  fileName: string | null;
  documentType: string | null;
  documentLabel: string | null;
  side: string | null;
  fieldsRead: string[];
  fieldsUnreadable: string[];
  problem?: string;
  wasUntagged: boolean;
}
interface RereadChange {
  leadField: string;
  label: string;
  value: string;
  status: "fill" | "same" | "differs";
  current?: string;
  fromDocument: string;
}
interface RereadPreview {
  leadId: string;
  photos: RereadPhoto[];
  changes: RereadChange[];
  skippedFiles: number;
}
type JobView =
  | { status: "none" | "running" }
  | { status: "done"; preview: RereadPreview }
  | { status: "failed"; error: string };

type Outcome =
  | { kind: "sent"; filled: number }
  | { kind: "filled"; filled: number; note?: string }
  | { kind: "sendFailed"; filled: number; error: string };

export interface RereadLead {
  id: string;
  displayName: string;
  /** "synced" leads are not sent to the CRM again. */
  crmStatus: string | null | undefined;
}

export function RereadDocumentsDialog({
  lead,
  crmEnabled,
  onClose,
  formatSyncError,
}: {
  lead: RereadLead | null;
  crmEnabled: boolean;
  onClose: () => void;
  formatSyncError: (error: string) => string;
}) {
  const [job, setJob] = useState<JobView>({ status: "none" });
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current) window.clearTimeout(pollRef.current);
    pollRef.current = null;
  };

  useEffect(() => {
    if (!lead) return;
    setJob({ status: "running" });
    setOutcome(null);
    setError(null);
    let cancelled = false;
    const url = `/api/whatsapp/leads/${encodeURIComponent(lead.id)}/reread-documents`;
    const poll = async () => {
      try {
        const res = await fetch(url, { credentials: "include" });
        const data = (await res.json()) as JobView & { error?: string };
        if (cancelled) return;
        if (!res.ok) { setJob({ status: "failed", error: data.error || "Couldn't re-read the documents." }); return; }
        if (data.status === "running") { pollRef.current = window.setTimeout(poll, 2000); return; }
        if (data.status === "none") { setJob({ status: "failed", error: "The read stopped (the server may have restarted). Please try again." }); return; }
        setJob(data);
      } catch {
        if (!cancelled) pollRef.current = window.setTimeout(poll, 4000);
      }
    };
    (async () => {
      try {
        const res = await fetch(url, { method: "POST", credentials: "include" });
        const data = (await res.json()) as JobView & { error?: string };
        if (cancelled) return;
        if (!res.ok) { setJob({ status: "failed", error: data.error || "Couldn't re-read the documents." }); return; }
        if (data.status === "done" || data.status === "failed") setJob(data);
        else pollRef.current = window.setTimeout(poll, 2000);
      } catch {
        if (!cancelled) setJob({ status: "failed", error: "Couldn't reach the server. Please try again." });
      }
    })();
    return () => { cancelled = true; stopPolling(); };
  }, [lead?.id]);

  if (!lead) return null;

  const preview = job.status === "done" ? job.preview : null;
  const fills = preview?.changes.filter(c => c.status === "fill") || [];
  const differs = preview?.changes.filter(c => c.status === "differs") || [];
  const same = preview?.changes.filter(c => c.status === "same") || [];
  const newlyTagged = preview?.photos.filter(p => p.wasUntagged && p.documentType && !p.problem).length || 0;
  const alreadySynced = lead.crmStatus === "synced";
  const willSend = crmEnabled && !alreadySynced;

  const primaryLabel = willSend
    ? (fills.length > 0 ? `Fill ${fills.length} field${fills.length === 1 ? "" : "s"} & send to CRM` : "Send to CRM")
    : `Fill ${fills.length} field${fills.length === 1 ? "" : "s"}`;
  const canApply = !!preview && (willSend || fills.length > 0 || newlyTagged > 0);

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/whatsapp/leads/${encodeURIComponent(lead.id)}/reread-documents/apply`, { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't fill the lead");
      const filled = (data.filled || []).length as number;
      if (!willSend) {
        setOutcome({ kind: "filled", filled, note: alreadySynced ? "This lead is already in the CRM, so it was not sent again." : undefined });
      } else {
        const syncRes = await fetch(`/api/custom-crm/sync-lead/${encodeURIComponent(lead.id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ leadType: "whatsapp" }),
        });
        const syncData = await syncRes.json();
        if (syncRes.ok) setOutcome({ kind: "sent", filled });
        else setOutcome({ kind: "sendFailed", filled, error: formatSyncError(syncData.error || "Sync failed") });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/whatsapp/leads"] });
    } catch (err: any) {
      setError(err?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!lead} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto" data-testid="dialog-reread-documents">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanSearch className="h-5 w-5 text-blue-600" />
            Re-read documents
          </DialogTitle>
          <DialogDescription>{lead.displayName}</DialogDescription>
        </DialogHeader>

        {job.status === "running" && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
            <p className="text-sm text-slate-600">Reading the photos in this chat again…</p>
            <p className="text-xs text-slate-400">This can take up to a minute. Nothing is sent to the customer.</p>
          </div>
        )}

        {job.status === "failed" && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            {job.error}
          </div>
        )}

        {preview && !outcome && (
          <div className="space-y-5 text-sm">
            <section>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Photos read</h4>
              {preview.photos.length === 0 ? (
                <p className="text-slate-500">No document photos are stored for this lead.</p>
              ) : (
                <ul className="space-y-2">
                  {preview.photos.map((p) => (
                    <li key={p.attachmentId} className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5">
                      <FileText className={`mt-0.5 h-4 w-4 flex-shrink-0 ${p.problem ? "text-slate-300" : "text-blue-500"}`} />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-700">
                          {p.documentLabel || "Photo"}{p.side ? ` · ${p.side}` : ""}
                          {p.wasUntagged && p.documentType && !p.problem && (
                            <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-normal text-blue-700">not in Uploaded Documents yet</span>
                          )}
                        </p>
                        {p.problem ? (
                          <p className="text-xs text-slate-500">{p.problem}</p>
                        ) : (
                          <p className="text-xs text-slate-500">Read: {p.fieldsRead.join(", ")}</p>
                        )}
                        {p.fieldsUnreadable.length > 0 && (
                          <p className="text-xs text-amber-700">Couldn't read: {p.fieldsUnreadable.join(", ")}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {preview.skippedFiles > 0 && (
                <p className="mt-2 text-xs text-slate-400">{preview.skippedFiles} PDF or other file{preview.skippedFiles === 1 ? "" : "s"} not read again.</p>
              )}
            </section>

            <section>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Will be filled on the lead</h4>
              {fills.length === 0 ? (
                <p className="text-slate-500">Nothing new — the lead already has every field these photos give.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                  {fills.map((c) => (
                    <li key={c.leadField} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="text-slate-500">{c.label}</span>
                      <span className="text-right font-medium text-slate-800">{c.value}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {differs.length > 0 && (
              <section>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
                  <AlertTriangle className="h-3.5 w-3.5" /> Different from the lead — kept as is
                </h4>
                <ul className="divide-y divide-amber-100 rounded-lg border border-amber-100 bg-amber-50/40">
                  {differs.map((c) => (
                    <li key={c.leadField} className="px-3 py-2">
                      <p className="text-slate-600">{c.label}</p>
                      <p className="text-xs text-slate-500">On the lead: <span className="text-slate-800">{c.current}</span> · Photo ({c.fromDocument}): <span className="text-slate-800">{c.value}</span></p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {same.length > 0 && (
              <p className="text-xs text-slate-400">Already on the lead and matching: {same.map(c => c.label).join(", ")}.</p>
            )}
            {newlyTagged > 0 && (
              <p className="text-xs text-slate-500">{newlyTagged} photo{newlyTagged === 1 ? "" : "s"} will be added to Uploaded Documents.</p>
            )}
            {alreadySynced && crmEnabled && (
              <p className="text-xs text-slate-500">This lead is already in the CRM, so it won't be sent again.</p>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        )}

        {outcome && (
          <div className="space-y-2 py-2 text-sm">
            {outcome.kind === "sent" && (
              <div className="flex items-start gap-2 rounded-lg bg-green-50 p-3 text-green-800">
                <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                {outcome.filled > 0 ? `Filled ${outcome.filled} field${outcome.filled === 1 ? "" : "s"} and sent the lead to the CRM.` : "Sent the lead to the CRM."}
              </div>
            )}
            {outcome.kind === "filled" && (
              <div className="flex items-start gap-2 rounded-lg bg-green-50 p-3 text-green-800">
                <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <div>
                  {outcome.filled > 0 ? `Filled ${outcome.filled} field${outcome.filled === 1 ? "" : "s"} on the lead.` : "The lead is up to date."}
                  {outcome.note && <p className="mt-1 text-xs text-green-700">{outcome.note}</p>}
                </div>
              </div>
            )}
            {outcome.kind === "sendFailed" && (
              <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-red-700">
                <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <div>
                  {outcome.filled > 0 && <p className="mb-1 text-red-800">Filled {outcome.filled} field{outcome.filled === 1 ? "" : "s"} on the lead, but the CRM refused it:</p>}
                  {!outcome.filled && <p className="mb-1 text-red-800">The CRM refused the lead:</p>}
                  {outcome.error}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {outcome || job.status === "failed" ? (
            <Button onClick={onClose} data-testid="button-reread-close">Close</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button onClick={apply} disabled={!canApply || busy} data-testid="button-reread-apply">
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {preview ? primaryLabel : willSend ? "Fill & send to CRM" : "Fill fields"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
