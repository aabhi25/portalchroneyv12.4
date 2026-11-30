import { useState, useMemo, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { HideInHub } from "@/components/hub/HideInHub";
import { useInHubFrame } from "@/components/hub/hubContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { format, subDays, subMonths } from "date-fns";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { FaWhatsapp } from "react-icons/fa";
import { NOT_SENT_LABEL, NOT_SENT_REASONS, percentOf, type ChannelSync, type ChannelSyncTotals } from "@shared/leadSyncBreakdown";
import { 
  BarChart3, 
  MessageSquare, 
  Contact, 
  Calendar, 
  Building2,
  ArrowLeft,
  Download,
  Pencil,
  FileText,
  Loader2,
} from "lucide-react";

type DateFilterType = "today" | "yesterday" | "last7days" | "currentMonth" | "lastMonth" | "custom" | "lifetime";

interface DateRange {
  from: Date | undefined;
  to: Date | undefined;
}

interface GroupInsights {
  groupId: string;
  groupName: string;
  dateFrom?: string;
  dateTo?: string;
  totals: {
    leads: number;
    whatsappLeads?: number;
    /** Of those, how many are in LeadSquared. */
    leadsSynced?: number;
    whatsappLeadsSynced?: number;
    /** Per channel: sent to LeadSquared and why the rest weren't (deleted leads included). */
    website?: ChannelSyncTotals;
    whatsapp?: ChannelSyncTotals;
    conversations: number;
    visitors: number;
    products: number;
    faqs: number;
  };
  accountBreakdown: {
    businessAccountId: string;
    businessName: string;
    leads: number;
    whatsappLeads?: number;
    /** Of those, how many are in LeadSquared. */
    leadsSynced?: number;
    whatsappLeadsSynced?: number;
    website?: ChannelSync;
    whatsapp?: ChannelSync;
    conversations: number;
    visitors: number;
    products: number;
    faqs: number;
    leadsquaredEnabled?: boolean;
  }[];
  /** Accounts in the group with LeadSquared switched on (0 = no LeadSquared figures). */
  leadsquaredAccounts?: number;
}

interface AccountGroup {
  id: string;
  name: string;
  ownerUserId: string;
  primaryHasFullAccess: boolean;
  createdAt: string;
  members: {
    businessAccountId: string;
    businessName: string;
    isPrimary: boolean;
  }[];
}

const dateFilterOptions: { value: DateFilterType; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7days", label: "Last 7 Days" },
  { value: "currentMonth", label: "Current Month" },
  { value: "lastMonth", label: "Last Month" },
  { value: "custom", label: "Custom Range" },
  { value: "lifetime", label: "Lifetime" },
];

const IST_OFFSET_MINUTES = 330;

function istMidnightToUTC(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MINUTES * 60000);
}

function istEndOfDayToUTC(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - IST_OFFSET_MINUTES * 60000);
}

function istStartOfDay(date: Date): Date {
  const utcMs = date.getTime() + IST_OFFSET_MINUTES * 60000;
  const d = new Date(utcMs);
  return istMidnightToUTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function istEndOfDay(date: Date): Date {
  const utcMs = date.getTime() + IST_OFFSET_MINUTES * 60000;
  const d = new Date(utcMs);
  return istEndOfDayToUTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function istStartOfMonth(date: Date): Date {
  const utcMs = date.getTime() + IST_OFFSET_MINUTES * 60000;
  const d = new Date(utcMs);
  return istMidnightToUTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

function istEndOfMonth(date: Date): Date {
  const utcMs = date.getTime() + IST_OFFSET_MINUTES * 60000;
  const d = new Date(utcMs);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return istEndOfDayToUTC(lastDay.getUTCFullYear(), lastDay.getUTCMonth(), lastDay.getUTCDate());
}

const istDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function formatDateIST(date: Date): string {
  return istDateFormatter.format(date);
}

function getDateRangeForFilter(filterType: DateFilterType): DateRange {
  const now = new Date();
  switch (filterType) {
    case "today":
      return { from: istStartOfDay(now), to: istEndOfDay(now) };
    case "yesterday":
      const yesterday = subDays(now, 1);
      return { from: istStartOfDay(yesterday), to: istEndOfDay(yesterday) };
    case "last7days":
      return { from: istStartOfDay(subDays(now, 6)), to: istEndOfDay(now) };
    case "currentMonth":
      return { from: istStartOfMonth(now), to: istEndOfDay(now) };
    case "lastMonth":
      const lastMonth = subMonths(now, 1);
      return { from: istStartOfMonth(lastMonth), to: istEndOfMonth(lastMonth) };
    case "lifetime":
    default:
      return { from: undefined, to: undefined };
  }
}

export default function GroupInsightsPage() {
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/super-admin/account-groups/:groupId/insights");
  const inFrame = useInHubFrame();
  const groupId = params?.groupId;
  const { toast } = useToast();

  const [dateFilter, setDateFilter] = useState<DateFilterType>("today");
  const [customDateRange, setCustomDateRange] = useState<DateRange>({ from: undefined, to: undefined });
  const [isRenameDialogOpen, setIsRenameDialogOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [isExportingLeadsPDF, setIsExportingLeadsPDF] = useState(false);

  const effectiveDateRange = useMemo(() => {
    if (dateFilter === "custom") {
      return {
        from: customDateRange.from ? istStartOfDay(customDateRange.from) : undefined,
        to: customDateRange.to ? istEndOfDay(customDateRange.to) : undefined,
      };
    }
    return getDateRangeForFilter(dateFilter);
  }, [dateFilter, customDateRange]);

  const { data: groups = [] } = useQuery<AccountGroup[]>({
    queryKey: ["/api/super-admin/account-groups"],
    enabled: !!groupId,
  });
  
  const group = groups.find(g => g.id === groupId);
  const groupLoading = !groups.length;

  const renameGroupMutation = useMutation({
    mutationFn: async (name: string) => {
      return await apiRequest("PATCH", `/api/super-admin/account-groups/${groupId}`, { name });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/super-admin/account-groups"] });
      setIsRenameDialogOpen(false);
      setNewGroupName("");
      toast({
        title: "Group Renamed",
        description: "The group name has been updated successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const { data: groupInsights, isLoading: insightsLoading } = useQuery<GroupInsights>({
    queryKey: [
      "/api/super-admin/account-groups",
      groupId,
      "insights",
      effectiveDateRange.from?.toISOString(),
      effectiveDateRange.to?.toISOString(),
    ],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (effectiveDateRange.from) {
        params.set("dateFrom", effectiveDateRange.from.toISOString());
      }
      if (effectiveDateRange.to) {
        params.set("dateTo", effectiveDateRange.to.toISOString());
      }
      const queryString = params.toString();
      const url = `/api/super-admin/account-groups/${groupId}/insights${queryString ? `?${queryString}` : ""}`;
      return apiRequest<GroupInsights>("GET", url);
    },
    enabled: !!groupId,
  });

  // WhatsApp leads are shown only when the group has some in this period.
  const showWhatsappLeads = (groupInsights?.totals.whatsappLeads ?? 0) > 0;
  // "Synced to LeadSquared" only for groups where some account uses LeadSquared.
  const showSynced = (groupInsights?.leadsquaredAccounts ?? 0) > 0;
  const pctOf = percentOf;
  const webTotals = groupInsights?.totals.website;
  const waTotals = groupInsights?.totals.whatsapp;
  /** "Became leads": website leads per website chat. */
  const leadRate = (leads: number, chats: number) => (chats > 0 ? `${((leads / chats) * 100).toFixed(1)}%` : "—");

  const downloadPDF = async () => {
    if (!groupInsights || !group) return;
    try {
      const dateRangeText = effectiveDateRange.from && effectiveDateRange.to
        ? `${formatDateIST(effectiveDateRange.from)} to ${formatDateIST(effectiveDateRange.to)}`
        : "All time";

      // PDF is rendered server-side: the browser jsPDF is intentionally stubbed (vite.config.ts).
      const res = await fetch(`/api/super-admin/account-groups/${groupId}/insights/pdf`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupName: group.name,
          dateRangeText,
          generatedText: format(new Date(), "MMM d, yyyy 'at' h:mm a"),
          totals: {
            leads: groupInsights.totals.leads,
            whatsappLeads: groupInsights.totals.whatsappLeads ?? 0,
            conversations: groupInsights.totals.conversations,
            website: groupInsights.totals.website,
            whatsapp: groupInsights.totals.whatsapp,
          },
          accountBreakdown: groupInsights.accountBreakdown.map((a) => ({
            businessName: a.businessName,
            leads: a.leads,
            whatsappLeads: a.whatsappLeads ?? 0,
            conversations: a.conversations,
            website: a.website,
            whatsapp: a.whatsapp,
          })),
        }),
      });
      if (!res.ok) throw new Error("Failed to generate PDF");

      const blob = await res.blob();
      const fileName = `${group.name.replace(/[^a-zA-Z0-9]/g, "_")}_insights_${format(new Date(), "yyyy-MM-dd")}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "PDF downloaded", description: `${group.name} insights report saved.` });
    } catch (error: any) {
      toast({ title: "PDF export failed", description: error.message || "An unexpected error occurred.", variant: "destructive" });
    }
  };

  const downloadLeadsPDF = async () => {
    if (!groupId || !group) return;
    setIsExportingLeadsPDF(true);
    try {
      const params = new URLSearchParams();
      params.set("export", "true");
      if (effectiveDateRange.from) params.set("fromDate", effectiveDateRange.from.toISOString());
      if (effectiveDateRange.to) params.set("toDate", effectiveDateRange.to.toISOString());

      const res = await fetch(`/api/super-admin/account-groups/${groupId}/leads?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch leads");
      const data = await res.json();
      const allFetchedLeads: { id: string; name: string | null; phone: string | null; email: string | null; businessAccountId: string; businessAccountName: string; topicsOfInterest?: string[] | null; createdAt: string }[] = data.leads || [];

      if (allFetchedLeads.length === 0) {
        toast({ title: "No leads to export", description: "No leads match the current filters.", variant: "destructive" });
        return;
      }

      // Per-account dedup: email (lowercase) → phone → id  (matches Group Analytics + badge logic)
      const byAccount = new Map<string, typeof allFetchedLeads>();
      for (const lead of allFetchedLeads) {
        const acctId = lead.businessAccountId || "__none__";
        if (!byAccount.has(acctId)) byAccount.set(acctId, []);
        byAccount.get(acctId)!.push(lead);
      }
      const deduped: typeof allFetchedLeads = [];
      for (const acctLeads of byAccount.values()) {
        const seen = new Set<string>();
        for (const lead of acctLeads) {
          const email = (lead.email || "").trim().toLowerCase();
          const phone = (lead.phone || "").trim();
          const key = email || phone || String(lead.id);
          if (seen.has(key)) continue;
          seen.add(key);
          deduped.push(lead);
        }
      }
      // Restore global newest-first order after per-account grouping
      deduped.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const totalLeads = deduped.length;
      const totalConversations = groupInsights?.totals.conversations ?? 0;
      const conversionRate = totalConversations > 0
        ? ((totalLeads / totalConversations) * 100).toFixed(1)
        : "0.0";

      const dateRangeText = effectiveDateRange.from && effectiveDateRange.to
        ? `${format(effectiveDateRange.from, "MMMM d, yyyy")} to ${format(effectiveDateRange.to, "MMMM d, yyyy")}`
        : "All time";

      const leadsPayload = deduped.map((lead) => ({
        name: lead.name || "-",
        phone: lead.phone || "-",
        email: lead.email || "-",
        account: lead.businessAccountName || "-",
        source: (lead.topicsOfInterest && Array.isArray(lead.topicsOfInterest) && lead.topicsOfInterest.length > 0)
          ? (lead.topicsOfInterest as string[]).join(", ")
          : "-",
        date: lead.createdAt ? format(new Date(lead.createdAt), "dd MMM yyyy") : "-",
      }));

      // PDF is rendered server-side: the browser jsPDF is intentionally stubbed (vite.config.ts).
      const pdfRes = await fetch(`/api/super-admin/account-groups/${groupId}/leads/pdf`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupName: group.name,
          dateRangeText,
          generatedText: format(new Date(), "MMMM d, yyyy 'at' h:mm a"),
          totalLeads,
          totalConversations,
          conversionRate,
          leads: leadsPayload,
        }),
      });
      if (!pdfRes.ok) throw new Error("Failed to generate PDF");

      const blob = await pdfRes.blob();
      const fileName = `${group.name.replace(/[^a-zA-Z0-9]/g, "_")}_leads_${format(new Date(), "yyyy-MM-dd")}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "PDF downloaded", description: `Exported ${totalLeads} unique leads.` });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unknown error";
      toast({ title: "PDF export failed", description: message, variant: "destructive" });
    } finally {
      setIsExportingLeadsPDF(false);
    }
  };

  if (!groupId) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Invalid group ID</p>
      </div>
    );
  }

  return (
    <div className={inFrame ? "" : "min-h-screen bg-background"}>
      <HideInHub>
      <header className="sticky top-0 z-40 flex h-14 items-center gap-4 border-b bg-background px-4 sm:px-6">
        <SidebarTrigger />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLocation("/super-admin/account-groups")}
          className="gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Groups
        </Button>
      </header>
      </HideInHub>

      <main className={inFrame ? "space-y-6" : "p-4 sm:p-6 space-y-6"}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <BarChart3 className="h-5 w-5 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold">
                  {groupLoading ? "Loading..." : group?.name} - Insights
                </h1>
                {group && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => {
                      setNewGroupName(group.name);
                      setIsRenameDialogOpen(true);
                    }}
                    title="Rename group"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <p className="text-muted-foreground">
                Aggregated metrics across all {group?.members.length || 0} accounts in this group
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {groupInsights && (
              <Button onClick={downloadPDF} variant="outline" className="gap-2">
                <Download className="h-4 w-4" />
                Download PDF
              </Button>
            )}
            <Button onClick={downloadLeadsPDF} disabled={isExportingLeadsPDF || groupLoading || !group} variant="outline" className="gap-2">
              {isExportingLeadsPDF ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              Download Leads PDF
            </Button>
          </div>
        </div>

        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {dateFilterOptions.map((option) => (
              <Button
                key={option.value}
                variant={dateFilter === option.value ? "default" : "outline"}
                size="sm"
                onClick={() => setDateFilter(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>

          {effectiveDateRange.from || effectiveDateRange.to ? (
            <div className="text-sm text-muted-foreground">
              Showing data from{" "}
              <span className="font-medium text-foreground">
                {effectiveDateRange.from ? formatDateIST(effectiveDateRange.from) : "beginning"}
              </span>
              {" to "}
              <span className="font-medium text-foreground">
                {effectiveDateRange.to ? formatDateIST(effectiveDateRange.to) : "now"}
              </span>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">
              Showing all-time data
            </div>
          )}

          {dateFilter === "custom" && (
            <div className="flex items-center gap-2">
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="w-[130px]">
                    <Calendar className="w-4 h-4 mr-2" />
                    {customDateRange.from ? format(customDateRange.from, "MMM d, yyyy") : "Start date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <CalendarComponent
                    mode="single"
                    selected={customDateRange.from}
                    onSelect={(date) => setCustomDateRange(prev => ({ ...prev, from: date }))}
                  />
                </PopoverContent>
              </Popover>
              <span className="text-muted-foreground">to</span>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="w-[130px]">
                    <Calendar className="w-4 h-4 mr-2" />
                    {customDateRange.to ? format(customDateRange.to, "MMM d, yyyy") : "End date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <CalendarComponent
                    mode="single"
                    selected={customDateRange.to}
                    onSelect={(date) => setCustomDateRange(prev => ({ ...prev, to: date }))}
                  />
                </PopoverContent>
              </Popover>
            </div>
          )}

          {insightsLoading ? (
            <div className="flex items-center justify-center py-12">
              <p className="text-muted-foreground">Loading insights...</p>
            </div>
          ) : groupInsights ? (
            <>
              {showSynced && webTotals && waTotals && (() => {
                const leadsAll = webTotals.leads + (showWhatsappLeads ? waTotals.leads : 0);
                const sentAll = webTotals.sent + (showWhatsappLeads ? waTotals.sent : 0);
                const onLsq = webTotals.leadsOnLsq + (showWhatsappLeads ? waTotals.leadsOnLsq : 0);
                return (
                  <p className="text-[15px] text-gray-700" data-testid="group-insights-summary">
                    <span className="font-semibold text-gray-900">All channels:</span> {leadsAll} leads ·{" "}
                    <span className="font-semibold text-emerald-700">{sentAll} sent to LeadSquared</span>{" "}
                    <span className="text-muted-foreground">({pctOf(sentAll, onLsq)} of leads on accounts with LeadSquared)</span>
                  </p>
                );
              })()}

              <div className={`grid gap-4 ${showWhatsappLeads ? "lg:grid-cols-2" : ""}`}>
                <ChannelCard
                  title={showWhatsappLeads ? "Website" : "Leads"}
                  icon={<Contact className="w-5 h-5" />}
                  leads={groupInsights.totals.leads}
                  totals={showSynced ? webTotals : undefined}
                  extra={
                    <p className="text-[13px] text-muted-foreground" data-testid="group-insights-chats">
                      <MessageSquare className="mr-1 inline h-4 w-4 -translate-y-px" />
                      {groupInsights.totals.conversations} chats · {leadRate(groupInsights.totals.leads, groupInsights.totals.conversations)} became leads
                    </p>
                  }
                  testId="group-insights-website"
                />
                {showWhatsappLeads && (
                  <ChannelCard
                    title="WhatsApp"
                    icon={<FaWhatsapp className="w-5 h-5" />}
                    leads={groupInsights.totals.whatsappLeads ?? 0}
                    totals={showSynced ? waTotals : undefined}
                    testId="group-insights-whatsapp"
                  />
                )}
              </div>

              {groupInsights.accountBreakdown.length > 0 && (
                <Card>
                  <CardContent className="pt-6">
                    <h4 className="text-lg font-semibold mb-4">Breakdown by Account</h4>
                    <div className="border rounded-lg overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/50">
                          {(showWhatsappLeads || showSynced) && (
                            <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                              <th className="p-2" />
                              <th className="p-2 text-center font-semibold border-l" colSpan={showSynced ? 2 : 1}>Website</th>
                              {showWhatsappLeads && <th className="p-2 text-center font-semibold border-l" colSpan={showSynced ? 2 : 1}>WhatsApp</th>}
                              <th className="p-2 border-l" colSpan={showWhatsappLeads ? 3 : 2} />
                            </tr>
                          )}
                          <tr>
                            <th className="text-left p-3 font-medium whitespace-nowrap">Account</th>
                            <th className="text-center p-3 font-medium whitespace-nowrap border-l">Leads</th>
                            {showSynced && <th className="text-center p-3 font-medium whitespace-nowrap">Sent to LSQ</th>}
                            {showWhatsappLeads && <th className="text-center p-3 font-medium whitespace-nowrap border-l">Leads</th>}
                            {showWhatsappLeads && showSynced && <th className="text-center p-3 font-medium whitespace-nowrap">Sent to LSQ</th>}
                            {showWhatsappLeads && <th className="text-center p-3 font-medium whitespace-nowrap border-l">Total leads</th>}
                            <th className={`text-center p-3 font-medium whitespace-nowrap ${showWhatsappLeads ? "" : "border-l"}`}>Chats</th>
                            <th className="text-center p-3 font-medium whitespace-nowrap">Became leads</th>
                          </tr>
                        </thead>
                        <tbody>
                          {groupInsights.accountBreakdown.slice().sort((a, b) => (b.leads + (b.whatsappLeads ?? 0)) - (a.leads + (a.whatsappLeads ?? 0)) || b.conversations - a.conversations).map((account) => (
                            <tr key={account.businessAccountId} className="border-t hover:bg-muted/30 transition-colors">
                              <td className="p-3">
                                <div className="flex items-center gap-2 whitespace-nowrap">
                                  <Building2 className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                                  <span>{account.businessName}</span>
                                </div>
                              </td>
                              <td className="text-center p-3 font-medium border-l">{account.leads}</td>
                              {showSynced && <SentCell channel={account.website} />}
                              {showWhatsappLeads && <td className="text-center p-3 font-medium border-l">{account.whatsappLeads ?? 0}</td>}
                              {showWhatsappLeads && showSynced && <SentCell channel={account.whatsapp} />}
                              {showWhatsappLeads && <td className="text-center p-3 font-semibold border-l">{account.leads + (account.whatsappLeads ?? 0)}</td>}
                              <td className={`text-center p-3 font-medium ${showWhatsappLeads ? "" : "border-l"}`}>{account.conversations}</td>
                              <td className="text-center p-3 font-medium">{leadRate(account.leads, account.conversations)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {showSynced && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        "Sent to LSQ" counts leads that reached LeadSquared, including leads auto-delete has since removed. "—" means the account has no LeadSquared on that channel.
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}
            </>
          ) : (
            <div className="flex items-center justify-center py-12">
              <p className="text-muted-foreground">No insights data available</p>
            </div>
          )}
        </div>
      </main>

      <Dialog open={isRenameDialogOpen} onOpenChange={setIsRenameDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Group</DialogTitle>
            <DialogDescription>
              Enter a new name for this account group.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="groupName">Group Name</Label>
              <Input
                id="groupName"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Enter group name"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRenameDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => renameGroupMutation.mutate(newGroupName)}
              disabled={!newGroupName.trim() || renameGroupMutation.isPending}
            >
              {renameGroupMutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** One channel (website or WhatsApp): its leads, how many reached LeadSquared, and why the rest didn't. */
function ChannelCard({ title, icon, leads, totals, extra, testId }: {
  title: string;
  icon: ReactNode;
  leads: number;
  /** Absent when no account of the group uses LeadSquared. */
  totals?: ChannelSyncTotals;
  extra?: ReactNode;
  testId: string;
}) {
  const notSent = totals ? totals.leadsOnLsq - totals.sent : 0;
  const reasons = totals ? NOT_SENT_REASONS.filter(r => totals.notSent[r] > 0) : [];
  const share = totals && totals.leadsOnLsq > 0 ? Math.round((totals.sent / totals.leadsOnLsq) * 100) : 0;
  return (
    <Card data-testid={testId}>
      <CardContent className="pt-6 space-y-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          {icon}
          <span className="text-sm font-semibold uppercase tracking-wide">{title}</span>
        </div>
        <div>
          <div className="text-3xl font-bold">{leads}</div>
          <p className="text-[13px] text-muted-foreground">leads</p>
        </div>
        {totals && totals.lsqAccounts > 0 && (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[15px]">
                <span className="text-xl font-semibold text-emerald-700" data-testid={`${testId}-sent`}>{totals.sent}</span>{" "}
                sent to LeadSquared
              </p>
              <span className="text-[15px] font-semibold text-emerald-700">{percentOf(totals.sent, totals.leadsOnLsq)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${share}%` }} />
            </div>
            {notSent > 0 && (
              <div className="rounded-lg bg-gray-50 px-3 py-2">
                <p className="text-[13px] font-medium text-gray-800">{notSent} not sent</p>
                <ul className="mt-1 space-y-0.5 text-[12.5px] text-gray-600">
                  {reasons.map(r => (
                    <li key={r} className="flex justify-between gap-3" data-testid={`${testId}-reason-${r}`}>
                      <span>{NOT_SENT_LABEL[r]}</span>
                      <span className="tabular-nums">{totals.notSent[r]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {totals.noLsqLeads > 0 && (
              <p className="text-[12.5px] text-muted-foreground">
                {totals.noLsqLeads} more from accounts without LeadSquared on {title === "WhatsApp" ? "WhatsApp" : "the website"} (not counted in the %).
              </p>
            )}
          </div>
        )}
        {extra}
      </CardContent>
    </Card>
  );
}

/** "9 (60%)" for an account's channel, or "—" when it has no LeadSquared there. */
function SentCell({ channel }: { channel?: ChannelSync }) {
  if (!channel || !channel.lsqConnected) {
    return <td className="text-center p-3 text-muted-foreground" title="No LeadSquared on this channel for this account">—</td>;
  }
  return (
    <td className="text-center p-3 font-medium whitespace-nowrap">
      {channel.sent} <span className="text-xs font-normal text-muted-foreground">({percentOf(channel.sent, channel.leads)})</span>
    </td>
  );
}
