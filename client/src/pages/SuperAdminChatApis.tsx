import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Eye, EyeOff, Save, AlertCircle, CheckCircle2, Loader2, Wifi, KeyRound, LifeBuoy, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { ModelMoveCard } from "@/components/superadmin/ModelMoveCard";
import { effectiveModel, type ModelMoveSettings } from "@shared/aiModelMove";

/** Backup models: Gemini (recommended first) or a current OpenAI one on another key. */
const BACKUP_MODELS: Record<string, { value: string; label: string }[]> = {
  gemini: [
    { value: "gemini-2.5-flash", label: "gemini-2.5-flash · recommended" },
    { value: "gemini-2.5-flash-lite", label: "gemini-2.5-flash-lite · cheaper" },
    { value: "gemini-2.5-pro", label: "gemini-2.5-pro · slower, more careful" },
    { value: "gemini-3-flash-preview", label: "gemini-3-flash-preview · preview" },
  ],
  openai: [
    { value: "gpt-6-luna", label: "gpt-6-luna · recommended" },
    { value: "gpt-5.6-luna", label: "gpt-5.6-luna" },
    { value: "gpt-5.4-mini", label: "gpt-5.4-mini" },
  ],
};

type KeyMode = "own" | "missing" | "all";

interface MasterAiSettings {
  primaryApiKey: string | null;
  fallbackProvider: string;
  fallbackApiKey: string | null;
  fallbackModel: string;
  keyMode: KeyMode;
  fallbackEnabled: boolean;
  hasPrimaryKey: boolean;
  hasFallbackKey: boolean;
}

interface TestResult {
  success: boolean;
  message: string;
  latencyMs?: number;
}

const URL = "/api/super-admin/master-ai-settings";

const KEY_MODE_OPTIONS: { value: KeyMode; label: string; help: string }[] = [
  { value: "own", label: "Each account's own key", help: "An account without its own key uses the server's key." },
  { value: "missing", label: "Master key for accounts without their own key", help: "Accounts with a key keep paying for themselves." },
  { value: "all", label: "Master key for every account", help: "Overrides every account's own key while it's on. Their keys stay saved and are used again when you switch back." },
];

const PAYS: Record<KeyMode, string> = {
  own: "each account's own key",
  missing: "own keys, master key for accounts without one",
  all: "the master key for every account",
};

/** A key field: dots for a saved key (click to replace), show/hide, and a connection test. */
function KeyField({ label, placeholder, hasKey, value, onChange, onTest, testing, result, testId }: {
  label: string;
  placeholder: string;
  hasKey: boolean;
  value: string;
  onChange: (v: string) => void;
  onTest: () => void;
  testing: boolean;
  result: TestResult | null;
  testId: string;
}) {
  const [showKey, setShowKey] = useState(false);
  const [editing, setEditing] = useState(false);
  const showingDots = hasKey && !editing && !value;
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="relative">
        <Input
          type={showKey ? "text" : "password"}
          value={showingDots ? "••••••••••••••••••••••••••••••••" : value}
          readOnly={showingDots}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => { if (hasKey && !value) setEditing(true); }}
          onBlur={() => { if (!value) setEditing(false); }}
          placeholder={placeholder}
          className={cn("pr-10", showingDots && "cursor-pointer")}
          data-testid={`${testId}-key`}
        />
        <button
          type="button"
          onClick={() => (showingDots ? setEditing(true) : setShowKey(!showKey))}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          aria-label={showKey ? "Hide key" : "Show key"}
        >
          {showKey && !showingDots ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {hasKey && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <CheckCircle2 className="h-3 w-3 text-green-500" />
          {editing || value ? "Saving will replace the saved key" : "Key saved — click to replace"}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onTest} disabled={testing || !(hasKey || value)} className="gap-2" data-testid={`${testId}-test`}>
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
          {testing ? "Testing…" : "Test connection"}
        </Button>
        {result && (
          <span className={cn(
            "flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium",
            result.success ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
          )}>
            {result.success ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
            {result.success ? `Connected${result.latencyMs !== undefined ? ` (${result.latencyMs}ms)` : ""}` : result.message}
          </span>
        )}
      </div>
    </div>
  );
}

function SectionTitle({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5">{icon}</span>
      <div>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </div>
    </div>
  );
}

/**
 * Super admin › AI providers › Chat: whose OpenAI key pays, the backup for chat replies, and the
 * model each AI job uses.
 */
export default function SuperAdminChatApis() {
  const { toast } = useToast();
  const { data: settings, isLoading } = useQuery<MasterAiSettings>({ queryKey: [URL], queryFn: () => apiRequest<MasterAiSettings>("GET", URL) });
  const { data: models } = useQuery<{ settings: ModelMoveSettings }>({ queryKey: ["/api/super-admin/model-move"], queryFn: () => apiRequest("GET", "/api/super-admin/model-move") });

  const [masterKey, setMasterKey] = useState("");
  const [backupProvider, setBackupProvider] = useState("");
  const [backupKey, setBackupKey] = useState("");
  const [backupModel, setBackupModel] = useState("");
  const [saving, setSaving] = useState<null | "mode" | "master" | "backup" | "backupSwitch">(null);
  const [testing, setTesting] = useState<null | "primary" | "fallback">(null);
  const [testResult, setTestResult] = useState<Record<string, TestResult | null>>({});

  const keyMode = settings?.keyMode ?? "own";
  const hasMaster = !!settings?.hasPrimaryKey;
  const hasBackupKey = !!settings?.hasFallbackKey;
  const provider = backupProvider || settings?.fallbackProvider || "gemini";
  const backupModels = BACKUP_MODELS[provider] ?? BACKUP_MODELS.gemini;
  const model = backupModel || (settings?.fallbackProvider === provider ? settings?.fallbackModel : "") || backupModels[0].value;
  const chatModel = models ? effectiveModel(models.settings, "chat") : null;

  const save = async (payload: Record<string, unknown>) => {
    const data = await apiRequest<MasterAiSettings>("PUT", URL, payload);
    queryClient.setQueryData([URL], data);
    return data;
  };

  const run = async (what: NonNullable<typeof saving>, payload: Record<string, unknown>, done: string, after?: () => void) => {
    setSaving(what);
    try {
      await save(payload);
      after?.();
      toast({ title: done, description: "In use within half a minute." });
    } catch (e: any) {
      toast({ title: "Not saved", description: e.message, variant: "destructive" });
    } finally {
      setSaving(null);
    }
  };

  const changeMode = async (next: KeyMode) => {
    if (next === keyMode) return;
    if (next === "all" && !(await confirmDialog({
      title: "Use the master key for every account?",
      text: "Every account's AI (chats, WhatsApp, voice, phone calls, documents…) will be paid by the master key instead of its own. Their keys stay saved and are used again when you switch back.",
      confirmLabel: "Use the master key",
    }))) return;
    await run("mode", { keyMode: next }, `Now paying with ${PAYS[next]}`);
  };

  const saveMaster = () => run("master", { primaryApiKey: masterKey }, "Master key saved", () => setMasterKey(""));

  const saveBackup = () => run("backup", {
    fallbackProvider: provider,
    fallbackModel: model,
    ...(backupKey ? { fallbackApiKey: backupKey } : {}),
  }, "Backup saved", () => { setBackupKey(""); setBackupProvider(""); setBackupModel(""); });

  const test = async (side: "primary" | "fallback") => {
    setTesting(side);
    setTestResult((r) => ({ ...r, [side]: null }));
    try {
      const result = await apiRequest<TestResult>("POST", `${URL}/test`, side === "primary"
        ? { side, provider: "openai", model: chatModel || "gpt-6-luna", ...(masterKey ? { apiKey: masterKey } : {}) }
        : { side, provider, model, ...(backupKey ? { apiKey: backupKey } : {}) });
      setTestResult((r) => ({ ...r, [side]: result }));
    } catch (e: any) {
      setTestResult((r) => ({ ...r, [side]: { success: false, message: e.message || "Request failed" } }));
    } finally {
      setTesting(null);
      setTimeout(() => setTestResult((r) => ({ ...r, [side]: null })), 8000);
    }
  };

  if (isLoading || !settings) {
    return <div className="flex items-center justify-center p-6 text-muted-foreground">Loading…</div>;
  }

  const backupLine = settings.fallbackEnabled
    ? `${settings.fallbackProvider === "openai" ? "OpenAI" : "Gemini"} ${settings.fallbackModel}`
    : hasBackupKey ? "off" : "off (no key saved)";

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-start gap-2 rounded-lg border border-black/[0.07] bg-white px-4 py-3 text-sm dark:bg-card" data-testid="ai-now-answering">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
        <p className="text-gray-700 dark:text-gray-200">
          <span className="font-medium">Now answering:</span> chat replies on <span className="font-medium">{chatModel ?? "…"}</span>, paid by {PAYS[keyMode]}.{" "}
          Backup: <span className={cn("font-medium", !settings.fallbackEnabled && "text-amber-700 dark:text-amber-300")}>{backupLine}</span>.
        </p>
      </div>

      <Card data-testid="ai-keys-card">
        <CardHeader>
          <SectionTitle icon={<KeyRound className="h-5 w-5 text-blue-500" />} title="Keys" description="Whose OpenAI key pays for the AI. Usage is still recorded under each account." />
        </CardHeader>
        <CardContent className="space-y-5">
          <RadioGroup value={keyMode} onValueChange={(v) => changeMode(v as KeyMode)} disabled={saving !== null} className="space-y-1">
            {KEY_MODE_OPTIONS.map((o) => {
              const needsKey = o.value !== "own" && !hasMaster;
              return (
                <label
                  key={o.value}
                  htmlFor={`key-mode-${o.value}`}
                  className={cn("flex items-start gap-3 rounded-lg border px-3 py-2.5", keyMode === o.value ? "border-primary/40 bg-primary/5" : "border-transparent", needsKey ? "opacity-60" : "cursor-pointer")}
                >
                  <RadioGroupItem id={`key-mode-${o.value}`} value={o.value} disabled={needsKey} className="mt-0.5" data-testid={`key-mode-${o.value}`} />
                  <span>
                    <span className="block text-sm font-medium">{o.label}</span>
                    <span className="block text-xs text-muted-foreground">{needsKey ? "Save a master key below first." : o.help}</span>
                  </span>
                </label>
              );
            })}
          </RadioGroup>

          <div className="space-y-3 border-t pt-4">
            <KeyField
              label="Master OpenAI key"
              placeholder="sk-..."
              hasKey={hasMaster}
              value={masterKey}
              onChange={setMasterKey}
              onTest={() => test("primary")}
              testing={testing === "primary"}
              result={testResult.primary ?? null}
              testId="master"
            />
            <Button onClick={saveMaster} disabled={saving !== null || !masterKey.trim()} className="gap-2" data-testid="master-save">
              {saving === "master" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save master key
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="ai-backup-card">
        <CardHeader>
          <SectionTitle
            icon={<LifeBuoy className="h-5 w-5 text-purple-500" />}
            title="If a chat reply fails"
            description="When OpenAI can't give a chat reply (wrong key, quota used up, OpenAI down), it is sent once to the backup. Covers website, WhatsApp, Instagram and Facebook replies."
          />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Use the backup</p>
              <p className="text-xs text-muted-foreground">{hasBackupKey ? "Test the key before you rely on it." : "Save and test a backup key first."}</p>
            </div>
            <Switch
              checked={settings.fallbackEnabled}
              disabled={saving !== null || !hasBackupKey}
              onCheckedChange={(v) => run("backupSwitch", { fallbackEnabled: v }, v ? "Backup on" : "Backup off")}
              data-testid="backup-switch"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Backup provider</Label>
              <Select value={provider} onValueChange={(v) => { setBackupProvider(v); setBackupModel(""); }}>
                <SelectTrigger data-testid="backup-provider"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="gemini">Google Gemini</SelectItem>
                  <SelectItem value="openai">OpenAI (another key)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Backup model</Label>
              <Select value={model} onValueChange={setBackupModel}>
                <SelectTrigger data-testid="backup-model"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {backupModels.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  {!backupModels.some((m) => m.value === model) && <SelectItem value={model}>{model}</SelectItem>}
                </SelectContent>
              </Select>
            </div>
          </div>

          <KeyField
            label={provider === "gemini" ? "Gemini key" : "Backup OpenAI key"}
            placeholder={provider === "gemini" ? "AIza..." : "sk-..."}
            hasKey={hasBackupKey && settings.fallbackProvider === provider}
            value={backupKey}
            onChange={setBackupKey}
            onTest={() => test("fallback")}
            testing={testing === "fallback"}
            result={testResult.fallback ?? null}
            testId="backup"
          />
          <Button
            onClick={saveBackup}
            disabled={saving !== null || (!backupKey.trim() && provider === settings.fallbackProvider && model === settings.fallbackModel) || (provider !== settings.fallbackProvider && !backupKey.trim())}
            className="gap-2"
            data-testid="backup-save"
          >
            {saving === "backup" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save backup
          </Button>
          {provider !== settings.fallbackProvider && hasBackupKey && (
            <p className="text-xs text-muted-foreground">Switching provider needs that provider's key.</p>
          )}
        </CardContent>
      </Card>

      <ModelMoveCard />
    </div>
  );
}
