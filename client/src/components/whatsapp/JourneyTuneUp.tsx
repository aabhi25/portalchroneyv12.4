/**
 * "Tune up journey" on the WhatsApp journey page: lists the changes that let documents fill in
 * more answers (fewer questions for staff), applies them in one click, and can undo them.
 * Shows nothing when the journey has nothing to tune up and no tune-up to undo.
 */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Sparkles, Undo2, CheckCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface TuneUpChange { id: string; title: string; detail: string }
interface TuneUpState {
  changes: TuneUpChange[];
  lastApplied: { id: string; appliedAt: string; appliedBy: string | null; changes: TuneUpChange[] } | null;
}

export function JourneyTuneUp({ flowId, onChanged }: { flowId: string; onChanged: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState<"apply" | "undo" | null>(null);
  const key = [`/api/whatsapp/flows/${flowId}/tune-up`];
  const { data } = useQuery<TuneUpState>({ queryKey: key });

  const done = (title: string) => {
    setOpen(null);
    queryClient.invalidateQueries({ queryKey: key });
    onChanged();
    toast({ title });
  };
  // On a failure the journey may still have changed (or changed elsewhere): show it as it is now.
  const failed = (title: string, e: any) => {
    setOpen(null);
    queryClient.invalidateQueries({ queryKey: key });
    onChanged();
    toast({ title, description: e?.message, variant: "destructive" });
  };
  const apply = useMutation({
    // apiRequest already returns the parsed reply.
    mutationFn: () => apiRequest("POST", `/api/whatsapp/flows/${flowId}/tune-up/apply`),
    onSuccess: () => done("Journey tuned up"),
    onError: (e: any) => failed("Couldn't tune up the journey", e),
  });
  const undo = useMutation({
    mutationFn: () => apiRequest("POST", `/api/whatsapp/flows/${flowId}/tune-up/undo`),
    onSuccess: () => done("Tune-up undone"),
    onError: (e: any) => failed("Couldn't undo the tune-up", e),
  });

  const changes = data?.changes ?? [];
  const last = data?.lastApplied;
  if (!data || (changes.length === 0 && !last)) return null;
  const busy = apply.isPending || undo.isPending;

  return (
    <>
      <div className="mb-4 rounded-md border border-purple-200 bg-purple-50 px-3 py-2 text-sm text-purple-900 flex items-center justify-between gap-3" data-testid="wa-journey-tune-up">
        <span className="flex items-center gap-1.5">
          {changes.length > 0 ? (
            <><Sparkles className="h-4 w-4 shrink-0" />
              {changes.length === 1 ? "1 way" : `${changes.length} ways`} to ask staff fewer questions</>
          ) : (
            <><CheckCircle className="h-4 w-4 shrink-0" />
              Tuned up on {new Date(last!.appliedAt).toLocaleString()}{last!.appliedBy ? ` by ${last!.appliedBy}` : ""}</>
          )}
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {last && (
            <Button size="sm" variant="ghost" onClick={() => setOpen("undo")} disabled={busy} data-testid="wa-tune-up-undo">
              <Undo2 className="h-4 w-4 mr-1" /> Undo
            </Button>
          )}
          {changes.length > 0 && (
            <Button size="sm" onClick={() => setOpen("apply")} disabled={busy} data-testid="wa-tune-up-open">
              <Sparkles className="h-4 w-4 mr-1" /> Tune up journey
            </Button>
          )}
        </span>
      </div>

      <Dialog open={open !== null} onOpenChange={(o) => !o && !busy && setOpen(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{open === "undo" ? "Undo the tune-up?" : "Tune up this journey"}</DialogTitle>
            <DialogDescription>
              {open === "undo"
                ? "These settings go back to how they were before the tune-up. Edits made to the same steps since then are replaced too."
                : "These changes are made together. Chats already in progress carry on; you can undo all of it here."}
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 text-sm max-h-[50vh] overflow-y-auto">
            {(open === "undo" ? last?.changes ?? [] : changes).map((c, i) => (
              <li key={c.id} className="flex gap-2">
                <span className="font-semibold text-purple-700">{i + 1}.</span>
                <span>
                  <span className="font-medium">{c.title}</span>
                  <span className="block text-gray-600 mt-0.5">{c.detail}</span>
                </span>
              </li>
            ))}
          </ol>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(null)} disabled={busy}>Cancel</Button>
            {open === "undo" ? (
              <Button variant="destructive" onClick={() => undo.mutate()} disabled={busy} data-testid="wa-tune-up-undo-confirm">
                {undo.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Undo tune-up
              </Button>
            ) : (
              <Button onClick={() => apply.mutate()} disabled={busy} data-testid="wa-tune-up-apply">
                {apply.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Apply {changes.length === 1 ? "change" : `all ${changes.length}`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
