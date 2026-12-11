import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Globe, Loader2, MessageCircle, MessagesSquare, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiRequest } from "@/lib/queryClient";
import { TemperatureBadge } from "@/components/leads/UnifiedLeadParts";
import { UnsyncedLeadsDownload, type DownloadRow } from "./UnsyncedLeadsDownload";
import type { LeadScoreView } from "@shared/leadTimeline";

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
  courseByAi: boolean;
  score: LeadScoreView | null;
  topics: string[];
  createdAt: string | null;
  reason: Reason;
  error: string | null;
  /** The same person's other unsynced leads (same mobile); this row is the newest. */
  otherEnquiries: { id: string; channel: "website" | "whatsapp"; businessAccountId: string; accountName: string; createdAt: string | null }[];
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

const PAGE_SIZE = 25;
const COURSE_BATCH = 5;

type CourseState = { course: string | null; score: LeadScoreView | null; status: "ready" | "no_key" | "nothing" | "not_found" };
type LeadRef = { channel: Row["channel"]; id: string };
const keyOf = (r: LeadRef) => `${r.channel}:${r.id}`;

interface LeadChat {
  name: string | null;
  phone: string | null;
  email: string | null;
  channel: Row["channel"];
  story: { summary: string | null; course: string | null; nextStep: string | null } | null;
  messages: { from: "lead" | "business"; text: string; at: string | null }[];
  more: boolean;
}

function StatusPill({ row }: { row: Row }) {
  const pill = <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${REASONS[row.reason].tone}${row.error ? " cursor-help" : ""}`}>{REASONS[row.reason].label}</span>;
  if (!row.error) return pill;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{pill}</TooltipTrigger>
      <TooltipContent className="max-w-xs">{row.error}</TooltipContent>
    </Tooltip>
  );
}

function ChannelLine({ channel }: { channel: Row["channel"] }) {
  return (
    <span className="flex items-center gap-1 text-xs text-gray-500">
      {channel === "whatsapp" ? <MessageCircle className="h-3.5 w-3.5 text-green-600" /> : <Globe className="h-3.5 w-3.5 text-violet-600" />}
      {channel === "whatsapp" ? "WhatsApp" : "Website"}
    </span>
  );
}

/** Centred pop-up with the lead's whole chat (and what the AI made of it). */
function ChatDialog({ groupId, row, course, score, onClose }: { groupId: string; row: Row | null; course: string | null; score: LeadScoreView | null; onClose: () => void }) {
  // The person's enquiries (this row is the newest); the pop-up shows one chat at a time.
  const enquiries = row ? [{ id: row.id, channel: row.channel, accountName: row.accountName, createdAt: row.createdAt }, ...row.otherEnquiries] : [];
  const [picked, setPicked] = useState(0);
  useEffect(() => setPicked(0), [row?.id]);
  const current = enquiries[Math.min(picked, Math.max(0, enquiries.length - 1))];
  const { data, isLoading, isError } = useQuery<LeadChat>({
    queryKey: ["/api/super-admin/account-groups", groupId, "unsynced-leads", "chat", current?.channel, current?.id],
    queryFn: () => apiRequest("GET", `/api/super-admin/account-groups/${groupId}/unsynced-leads/${current!.channel}/${current!.id}/chat`),
    enabled: !!current,
  });
  const shownCourse = (picked === 0 ? course : null) || data?.story?.course || null;
  return (
    <Dialog open={!!row} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[88vh] max-w-2xl flex-col gap-0 p-0">
        <DialogHeader className="space-y-1 border-b px-5 py-4 text-left">
          <DialogTitle className="flex items-center gap-2 text-base">{row?.name || data?.name || "No name"}{score && <TemperatureBadge score={score} />}</DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
              {current && <ChannelLine channel={current.channel} />}
              {row?.phone && <span className="font-mono">{row.phone}</span>}
              {row?.email && <span>{row.email}</span>}
              {current && <span className="text-gray-500">{current.accountName}</span>}
            </div>
          </DialogDescription>
        </DialogHeader>
        {enquiries.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b px-5 py-2.5 text-xs">
            <span className="mr-1 text-gray-500">{enquiries.length} enquiries:</span>
            {enquiries.map((e, i) => (
              <button
                key={`${e.channel}:${e.id}`}
                type="button"
                onClick={() => setPicked(i)}
                className={`rounded-full border px-2.5 py-1 ${i === picked ? "border-violet-300 bg-violet-50 font-medium text-violet-800" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}
                data-testid={`unsynced-enquiry-${i}`}
              >
                {e.channel === "whatsapp" ? "WhatsApp" : "Website"} · {when(e.createdAt)}{enquiries.some(x => x.accountName !== e.accountName) ? ` · ${e.accountName}` : ""}
              </button>
            ))}
          </div>
        )}
        {(shownCourse || data?.story?.summary) && (
          <div className="space-y-1 border-b bg-violet-50/50 px-5 py-3 text-sm">
            {shownCourse && <p><span className="text-gray-500">Course: </span><span className="font-medium text-gray-900">{shownCourse}</span></p>}
            {data?.story?.summary && <p className="text-gray-700">{data.story.summary}</p>}
          </div>
        )}
        <div className="min-h-[200px] flex-1 space-y-2 overflow-y-auto bg-gray-50 px-5 py-4">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" />Loading the chat…</div>
          ) : isError ? (
            <p className="py-10 text-center text-sm text-red-600">Could not load the chat. Please try again.</p>
          ) : !data?.messages.length ? (
            <p className="py-10 text-center text-sm text-gray-500">No chat messages for this lead.</p>
          ) : (
            <>
              {data.more && <p className="text-center text-xs text-gray-400">Older messages are not shown.</p>}
              {data.messages.map((m, i) => (
                <div key={i} className={`flex ${m.from === "lead" ? "justify-start" : "justify-end"}`}>
                  <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${m.from === "lead" ? "rounded-bl-sm bg-white text-gray-900" : "rounded-br-sm bg-violet-100 text-gray-900"}`}>
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    {m.at && <p className="mt-1 text-right text-[11px] text-gray-400">{when(m.at)}</p>}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
        <div className="flex justify-end border-t px-5 py-3">
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function GroupUnsyncedLeads({ groupId, groupName }: { groupId: string; groupName?: string }) {
  const [range, setRange] = useState<RangeKey>("7d");
  const [account, setAccount] = useState("all");
  const [channel, setChannel] = useState("all");
  const [reason, setReason] = useState("all");
  const [search, setSearch] = useState("");
  const [temperature, setTemperature] = useState("all");
  const [order, setOrder] = useState<"newest" | "hottest">("newest");
  const [page, setPage] = useState(0);
  const [chatRow, setChatRow] = useState<Row | null>(null);
  const [downloadOpen, setDownloadOpen] = useState(false);
  // Courses read by AI on this visit, and the rows being read now.
  const [courses, setCourses] = useState<Map<string, CourseState>>(() => new Map());
  const [reading, setReading] = useState<Set<string>>(() => new Set());
  const asked = useRef(new Set<string>());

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

  const courseOf = (r: Row) => courses.get(keyOf(r))?.course || r.course;
  const scoreOf = (r: Row) => courses.get(keyOf(r))?.score || r.score;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    const list = (data?.rows ?? []).filter(r =>
      (account === "all" || r.businessAccountId === account)
      && (channel === "all" || r.channel === channel)
      && (reason === "all" || r.reason === reason)
      && (temperature === "all" || r.score?.temperature === temperature)
      && (!q || [r.name, r.email, courses.get(keyOf(r))?.course || r.course, r.accountName, ...r.topics].some(v => v?.toLowerCase().includes(q))
        || (qDigits.length >= 3 && [r.phone, r.whatsapp].some(v => v?.replace(/\D/g, "").includes(qDigits)))));
    // Hottest first by the score the list came with, so rows don't jump while their score refreshes.
    return order === "hottest" ? [...list].sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1)) : list;
  }, [data, account, channel, reason, temperature, order, search, courses]);

  // Back to the first page when the choice changes.
  useEffect(() => setPage(0), [range, account, channel, reason, temperature, order, search]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const pageRows = useMemo(() => rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE), [rows, current]);

  /** Reads the course (AI) and the score for these leads, a batch at a time; onDone(n) after each batch. */
  const readCourses = useCallback(async (todo: LeadRef[], onDone?: (n: number) => void, parallel = 3) => {
    todo.forEach(r => asked.current.add(keyOf(r)));
    setReading(prev => new Set([...Array.from(prev), ...todo.map(keyOf)]));
    const batches: LeadRef[][] = [];
    for (let i = 0; i < todo.length; i += COURSE_BATCH) batches.push(todo.slice(i, i + COURSE_BATCH));
    const worker = async () => {
      for (let batch = batches.shift(); batch; batch = batches.shift()) {
        const b = batch;
        await apiRequest<{ courses: (LeadRef & CourseState)[] }>("POST", `/api/super-admin/account-groups/${groupId}/unsynced-leads/courses`, { leads: b })
          .then(res => setCourses(prev => {
            const next = new Map(prev);
            res.courses.forEach(c => next.set(keyOf(c), { course: c.course, score: c.score, status: c.status }));
            return next;
          }))
          .catch(() => { /* the row keeps the course it had */ })
          .finally(() => {
            setReading(prev => {
              const next = new Set(prev);
              b.forEach(r => next.delete(keyOf(r)));
              return next;
            });
            onDone?.(b.length);
          });
      }
    };
    await Promise.all(Array.from({ length: parallel }, worker));
  }, [groupId]);

  // Read the course from the chat (AI) for the rows on this page, once per visit.
  useEffect(() => {
    const todo = pageRows.filter(r => !asked.current.has(keyOf(r))).map(r => ({ channel: r.channel, id: r.id }));
    if (todo.length) void readCourses(todo, undefined, 5);
  }, [pageRows, readCourses]);

  // What the Download pop-up works from: the leads matching the filters, with the latest scores.
  const downloadRows: DownloadRow[] = useMemo(() => rows.map(r => ({
    id: r.id,
    channel: r.channel,
    createdAt: r.createdAt,
    score: (courses.get(keyOf(r))?.score || r.score)?.score ?? null,
    courseRead: r.courseByAi || courses.has(keyOf(r)),
  })), [rows, courses]);
  const filterText = [
    RANGES.find(x => x.key === range)?.label,
    account !== "all" ? data?.accounts.find(a => a.businessAccountId === account)?.name : null,
    channel !== "all" ? (channel === "whatsapp" ? "WhatsApp" : "Website") : null,
    reason !== "all" ? REASONS[reason as Reason]?.label : null,
    temperature !== "all" ? `${temperature[0].toUpperCase()}${temperature.slice(1)} only` : null,
    search.trim() ? `Search "${search.trim()}"` : null,
  ].filter(Boolean).join(", ");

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
        <p className="text-sm text-gray-500">Website and WhatsApp leads of this group whose mobile is not in LeadSquared yet, one row per mobile. Leads with no mobile are left out. Full mobile numbers and emails are shown. The course is read by AI from the chat; the score shows how engaged they are (hover it for why).</p>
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
        <Select value={temperature} onValueChange={setTemperature}>
          <SelectTrigger className="w-[160px]" data-testid="unsynced-temperature"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Hot, warm, cold</SelectItem>
            <SelectItem value="hot">Hot only</SelectItem>
            <SelectItem value="warm">Warm only</SelectItem>
            <SelectItem value="cold">Cold only</SelectItem>
          </SelectContent>
        </Select>
        <Select value={order} onValueChange={v => setOrder(v as "newest" | "hottest")}>
          <SelectTrigger className="w-[150px]" data-testid="unsynced-order"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest first</SelectItem>
            <SelectItem value="hottest">Hottest first</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          disabled={!rows.length}
          onClick={() => setDownloadOpen(true)}
          data-testid="unsynced-download"
        >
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
                      <th className="px-4 py-2.5">Score</th>
                      <th className="px-4 py-2.5">Mobile</th>
                      <th className="px-4 py-2.5">Course</th>
                      <th className="px-4 py-2.5">Email</th>
                      <th className="px-4 py-2.5">Account</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5"><span className="sr-only">Chat</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pageRows.map(r => {
                      const k = keyOf(r);
                      const course = courseOf(r);
                      const state = courses.get(k);
                      const busy = reading.has(k);
                      const score = scoreOf(r);
                      return (
                        <tr key={k} className="align-top hover:bg-gray-50/60" data-testid={`unsynced-row-${r.id}`}>
                          <td className="px-4 py-3">
                            <button type="button" className="text-left font-medium text-gray-900 hover:text-violet-700 hover:underline" onClick={() => setChatRow(r)}>
                              {r.name || "No name"}
                            </button>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <ChannelLine channel={r.channel} />
                              {r.otherEnquiries.length > 0 && (
                                <span
                                  className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800"
                                  title={r.otherEnquiries.map(e => `${e.channel === "whatsapp" ? "WhatsApp" : "Website"} · ${when(e.createdAt)} · ${e.accountName}`).join("\n")}
                                >
                                  {r.otherEnquiries.length + 1} enquiries
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3" data-testid={`unsynced-score-${r.id}`}>
                            {score ? <TemperatureBadge score={score} /> : busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" /> : <span className="text-gray-400">—</span>}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-gray-900">
                            {r.phone || "—"}
                            {r.whatsapp && <div className="text-xs text-gray-500">WhatsApp: {r.whatsapp}</div>}
                          </td>
                          <td className="min-w-[170px] max-w-[260px] px-4 py-3" data-testid={`unsynced-course-${r.id}`}>
                            {course ? (
                              <span className="font-medium text-gray-900">
                                {course}
                                {busy && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin text-gray-400" />}
                              </span>
                            ) : busy ? (
                              <span className="flex items-center gap-1.5 text-xs text-gray-500"><Loader2 className="h-3 w-3 animate-spin" />Reading chat…</span>
                            ) : r.topics.length ? (
                              <span className="text-gray-500" title="No course found; these are the topics from the chat">From chat: {r.topics.join(", ")}</span>
                            ) : (
                              <span className="text-gray-400" title={state?.status === "no_key" ? "Couldn't read the chat: this account has no AI key" : "No course mentioned"}>—</span>
                            )}
                          </td>
                          <td className="min-w-[190px] break-words px-4 py-3 text-gray-700">{r.email || "—"}</td>
                          <td className="px-4 py-3 text-gray-700">{r.accountName}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-gray-500">{when(r.createdAt)}</td>
                          <td className="px-4 py-3"><StatusPill row={r} /></td>
                          <td className="px-4 py-3 text-right">
                            <Button variant="outline" size="sm" className="h-8 whitespace-nowrap" onClick={() => setChatRow(r)} data-testid={`unsynced-chat-${r.id}`}>
                              <MessagesSquare className="mr-1.5 h-4 w-4" />View chat
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm text-gray-600">
                <span>
                  Showing {current * PAGE_SIZE + 1}–{Math.min(rows.length, (current + 1) * PAGE_SIZE)} of {rows.length}
                </span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)} data-testid="unsynced-prev">
                    <ChevronLeft className="mr-1 h-4 w-4" />Previous
                  </Button>
                  <span className="px-1">Page {current + 1} of {pages}</span>
                  <Button variant="outline" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} data-testid="unsynced-next">
                    Next<ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <UnsyncedLeadsDownload
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        groupId={groupId}
        rows={downloadRows}
        from={from}
        to={to}
        filterText={filterText}
        readCourses={(leads, onDone) => readCourses(leads, onDone)}
      />
      <ChatDialog groupId={groupId} row={chatRow} course={chatRow ? courseOf(chatRow) : null} score={chatRow ? scoreOf(chatRow) : null} onClose={() => setChatRow(null)} />
    </div>
  );
}
