import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Globe, Loader2, MessageCircle, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiRequest } from "@/lib/queryClient";

/** Super admin → account group → "Unsynced leads" (server/services/groupUnsyncedLeads.ts). */

type Reason = "not_sent" | "failed" | "sending" | "waiting_journey" | "invalid_phone" | "not_qualified" | "no_crm";

interface Row {
  id: string;
  channel: "website" | "whatsapp";
  businessAccountId: string;
  accountName: string;
  name: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  course: string | null;
  topics: string[];
  createdAt: string | null;
  reason: Reason;
  error: string | null;
}

interface Result {
  rows: Row[];
  total: number;
  truncated: boolean;
  accounts: { businessAccountId: string; name: string; crmReady: boolean; count: number }[];
}

const REASONS: Record<Reason, { label: string; tone: string }> = {
  not_sent: { label: "Not sent yet", tone: "bg-gray-100 text-gray-700" },
  failed: { label: "Failed", tone: "bg-red-50 text-red-700" },
  sending: { label: "Sending", tone: "bg-blue-50 text-blue-700" },
  waiting_journey: { label: "Waiting for journey step", tone: "bg-amber-50 text-amber-700" },
  invalid_phone: { label: "Mobile looks wrong", tone: "bg-orange-50 text-orange-700" },
  not_qualified: { label: "Not qualified", tone: "bg-gray-100 text-gray-500" },
  no_crm: { label: "LeadSquared not set up", tone: "bg-purple-50 text-purple-700" },
};

const RANGES = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "all", label: "All time" },
] as const;
type RangeKey = typeof RANGES[number]["key"];

function rangeDates(key: RangeKey): { from: string | null; to: string | null } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = 24 * 60 * 60 * 1000;
  const tomorrow = new Date(today.getTime() + day);
  switch (key) {
    case "today": return { from: today.toISOString(), to: tomorrow.toISOString() };
    case "yesterday": return { from: new Date(today.getTime() - day).toISOString(), to: today.toISOString() };
    case "7d": return { from: new Date(today.getTime() - 6 * day).toISOString(), to: tomorrow.toISOString() };
    case "30d": return { from: new Date(today.getTime() - 29 * day).toISOString(), to: tomorrow.toISOString() };
    default: return { from: null, to: null };
  }
}

const when = (v: string | null) =>
  v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";

function downloadCsv(rows: Row[], fileName: string) {
  const cell = (v: string | null | undefined) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Name", "Mobile", "WhatsApp number", "Email", "Course", "Chat topics", "Account", "Channel", "Date", "Status", "Error"];
  const lines = rows.map(r => [
    r.name, r.phone, r.whatsapp, r.email, r.course, r.topics.join(", "), r.accountName,
    r.channel === "whatsapp" ? "WhatsApp" : "Website", r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN") : "",
    REASONS[r.reason].label, r.error,
  ].map(cell).join(","));
  const blob = new Blob(["﻿" + [header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export default function GroupUnsyncedLeads({ groupId, groupName }: { groupId: string; groupName?: string }) {
  const [range, setRange] = useState<RangeKey>("7d");
  const [account, setAccount] = useState("all");
  const [channel, setChannel] = useState("all");
  const [reason, setReason] = useState("all");
  const [search, setSearch] = useState("");

  const { from, to } = useMemo(() => rangeDates(range), [range]);
  const { data, isLoading, isError } = useQuery<Result>({
    queryKey: ["/api/super-admin/account-groups", groupId, "unsynced-leads", range],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      return apiRequest("GET", `/api/super-admin/account-groups/${groupId}/unsynced-leads?${qs}`);
    },
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return (data?.rows ?? []).filter(r =>
      (account === "all" || r.businessAccountId === account)
      && (channel === "all" || r.channel === channel)
      && (reason === "all" || r.reason === reason)
      && (!q || [r.name, r.email, r.course, r.accountName, ...r.topics].some(v => v?.toLowerCase().includes(q))
        || (qDigits.length >= 3 && [r.phone, r.whatsapp].some(v => v?.replace(/\D/g, "").includes(qDigits)))));
  }, [data, account, channel, reason, search]);

  const accountOptions = useMemo(() => [
    { value: "all", label: "All accounts" },
    ...(data?.accounts ?? []).map(a => ({ value: a.businessAccountId, label: `${a.name} (${a.count})` })),
  ], [data]);
  const presentReasons = useMemo(() => Array.from(new Set((data?.rows ?? []).map(r => r.reason))), [data]);
  const websiteCount = rows.filter(r => r.channel === "website").length;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Unsynced leads</h2>
        <p className="text-sm text-gray-500">Website and WhatsApp leads of this group that are not in LeadSquared. Full mobile numbers and emails are shown.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map(r => (
          <Button key={r.key} size="sm" variant={range === r.key ? "default" : "outline"} onClick={() => setRange(r.key)} data-testid={`unsynced-range-${r.key}`}>
            {r.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, mobile, email or course" className="pl-9" data-testid="unsynced-search" />
        </div>
        <SearchableSelect value={account} onValueChange={setAccount} options={accountOptions} placeholder="All accounts" searchPlaceholder="Find an account" triggerClassName="w-[240px]" />
        <Select value={channel} onValueChange={setChannel}>
          <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All channels</SelectItem>
            <SelectItem value="website">Website</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
          </SelectContent>
        </Select>
        <Select value={reason} onValueChange={setReason}>
          <SelectTrigger className="w-[210px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any reason</SelectItem>
            {(Object.keys(REASONS) as Reason[]).filter(k => presentReasons.includes(k)).map(k => (
              <SelectItem key={k} value={k}>{REASONS[k].label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" disabled={!rows.length} onClick={() => downloadCsv(rows, `unsynced-leads-${(groupName || "group").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase()}.csv`)} data-testid="unsynced-download">
          <Download className="mr-2 h-4 w-4" />Download
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" />Loading leads…</div>
          ) : isError ? (
            <p className="py-16 text-center text-sm text-red-600">Could not load the leads. Please try again.</p>
          ) : !rows.length ? (
            <p className="py-16 text-center text-sm text-gray-500">No unsynced leads for this choice.</p>
          ) : (
            <>
              <div className="border-b px-4 py-3 text-sm text-gray-600">
                <span className="font-medium text-gray-900">{rows.length} lead{rows.length === 1 ? "" : "s"}</span>
                {" · "}{websiteCount} website · {rows.length - websiteCount} WhatsApp
                {data?.truncated && <span className="text-amber-700"> · showing the newest {data.rows.length}; pick a shorter time to see older ones</span>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-4 py-2.5">Name</th>
                      <th className="px-4 py-2.5">Mobile</th>
                      <th className="px-4 py-2.5">Course</th>
                      <th className="px-4 py-2.5">Email</th>
                      <th className="px-4 py-2.5">Account</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map(r => (
                      <tr key={`${r.channel}-${r.id}`} className="align-top hover:bg-gray-50/60" data-testid={`unsynced-row-${r.id}`}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-gray-900">{r.name || "No name"}</div>
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                            {r.channel === "whatsapp" ? <MessageCircle className="h-3.5 w-3.5 text-green-600" /> : <Globe className="h-3.5 w-3.5 text-violet-600" />}
                            {r.channel === "whatsapp" ? "WhatsApp" : "Website"}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-gray-900">
                          {r.phone || "—"}
                          {r.whatsapp && <div className="text-xs text-gray-500">WhatsApp: {r.whatsapp}</div>}
                        </td>
                        <td className="min-w-[170px] max-w-[260px] px-4 py-3">
                          {r.course ? (
                            <span className="font-medium text-gray-900">{r.course}</span>
                          ) : r.topics.length ? (
                            <span className="text-gray-500" title="No course answer; these are the topics from the chat">From chat: {r.topics.join(", ")}</span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="min-w-[190px] break-words px-4 py-3 text-gray-700">{r.email || "—"}</td>
                        <td className="px-4 py-3 text-gray-700">{r.accountName}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-gray-500">{when(r.createdAt)}</td>
                        <td className="px-4 py-3">
                          {r.error ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className={`inline-block cursor-help whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${REASONS[r.reason].tone}`}>{REASONS[r.reason].label}</span>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs">{r.error}</TooltipContent>
                            </Tooltip>
                          ) : (
                            <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${REASONS[r.reason].tone}`}>{REASONS[r.reason].label}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
