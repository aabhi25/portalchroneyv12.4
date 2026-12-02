import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Loader2 } from "lucide-react";
import {
  AI_JOB_INFO, AI_JOB_MODELS, AI_JOB_ORDER, MODEL_NOTE, closingDayLabel, effectiveModel, modelClosed, recommendedModel,
  type AiJob, type ModelMoveSettings,
} from "@shared/aiModelMove";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

const URL = "/api/super-admin/model-move";

interface KeyCheck { ready: number; missing: { name: string; models: string[] }[]; refused: string[]; withoutKey: number }

/** "gpt-6-luna · recommended", "gpt-4o-mini · closes 14 Jan 2027". */
function modelLabel(job: AiJob, model: string) {
  const parts = [model];
  if (model === recommendedModel(job)) parts.push("recommended");
  else if (MODEL_NOTE[model]) parts.push(MODEL_NOTE[model]);
  const closes = closingDayLabel(model);
  if (closes) parts.push(modelClosed(model) ? "closed" : `closes ${closes}`);
  return parts.join(" · ");
}

/** Super admin › AI providers: the OpenAI model each AI job uses. */
export function ModelMoveCard() {
  const { toast } = useToast();
  const [saving, setSaving] = useState<AiJob | null>(null);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<KeyCheck | null>(null);
  const { data, isError } = useQuery<{ settings: ModelMoveSettings }>({ queryKey: [URL], queryFn: () => apiRequest("GET", URL) });

  const save = async (job: AiJob, model: string) => {
    setSaving(job);
    try {
      const saved = await apiRequest<{ settings: ModelMoveSettings }>("PUT", URL, { settings: { [job]: { model } } });
      queryClient.setQueryData([URL], saved);
      toast({ title: `${AI_JOB_INFO[job].label}: ${model}`, description: "In use within half a minute." });
    } catch (e: any) {
      toast({ title: "Not saved", description: e.message, variant: "destructive" });
    } finally {
      setSaving(null);
    }
  };

  const runCheck = async () => {
    setChecking(true);
    try {
      setCheck(await apiRequest<KeyCheck>("POST", `${URL}/key-check`));
    } catch (e: any) {
      toast({ title: "Keys not checked", description: e.message, variant: "destructive" });
    } finally {
      setChecking(false);
    }
  };

  return (
    <Card data-testid="model-move-card">
      <CardHeader>
        <CardTitle className="text-base">AI models</CardTitle>
        <CardDescription>
          The OpenAI model each job uses, whoever's key pays. A change is in use within half a minute.
          If a key can't use the chosen model, the job's next model answers.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {isError && <p className="text-sm text-destructive">The models could not be loaded.</p>}
        {data && AI_JOB_ORDER.map((job) => {
          const info = AI_JOB_INFO[job];
          const chosen = data.settings[job].model;
          const answering = effectiveModel(data.settings, job);
          const closes = closingDayLabel(chosen);
          return (
            <div key={job} className="grid grid-cols-1 gap-2 border-b py-3 last:border-0 sm:grid-cols-[1fr_260px]" data-testid={`model-move-${job}`}>
              <div className="min-w-0">
                <p className="text-sm font-medium">{info.label}</p>
                <p className="text-xs text-muted-foreground">{info.what}</p>
                {answering !== chosen ? (
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{chosen} has closed: {answering} answers.</p>
                ) : closes ? (
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">OpenAI closes {chosen} on {closes}; then {recommendedModel(job)} answers.</p>
                ) : null}
              </div>
              <Select value={chosen} onValueChange={(v) => save(job, v)} disabled={saving !== null}>
                <SelectTrigger data-testid={`model-move-model-${job}`}>
                  {saving === job ? <Loader2 className="h-4 w-4 animate-spin" /> : <SelectValue />}
                </SelectTrigger>
                <SelectContent>
                  {AI_JOB_MODELS[job].map((m) => (
                    <SelectItem key={m} value={m} disabled={modelClosed(m)}>{modelLabel(job, m)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          );
        })}
        <div className="pt-3">
          <Button variant="outline" size="sm" onClick={runCheck} disabled={checking} data-testid="model-move-check">
            {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
            {checking ? "Checking keys…" : "Check every account's key can use these models"}
          </Button>
          {check && (
            <div className="mt-3 space-y-1 text-sm" data-testid="model-move-check-result">
              <p>{check.ready} {check.ready === 1 ? "account" : "accounts"} ready{check.withoutKey ? `, ${check.withoutKey} without an OpenAI key` : ""}.</p>
              {check.missing.length > 0 && <p className="text-amber-700 dark:text-amber-300">Can't use a chosen model yet: {check.missing.map((m) => `${m.name} (${m.models.join(", ")})`).join("; ")}</p>}
              {check.refused.length > 0 && <p className="text-amber-700 dark:text-amber-300">Key not accepted by OpenAI: {check.refused.join(", ")}</p>}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
