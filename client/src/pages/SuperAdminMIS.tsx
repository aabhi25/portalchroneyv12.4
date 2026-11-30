import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Users, Building2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { percentOf } from "@shared/leadSyncBreakdown";

interface MtdToday { mtd: number; today: number }
export interface MisChannel { leads: MtdToday; sent: MtdToday; leadsOnLsq: MtdToday; lsqAccounts: number }

export interface MISRow {
  name: string;
  type: "group" | "individual";
  accountCount: number;
  /** Visitors who opened the chat. */
  visitors: MtdToday;
  /** Website leads. */
  leads: MtdToday;
  conversations: MtdToday;
  conversionRate: MtdToday;
  website: MisChannel;
  whatsapp: MisChannel;
}

const zero = (): MtdToday => ({ mtd: 0, today: 0 });
const emptyChannel = (): MisChannel => ({ leads: zero(), sent: zero(), leadsOnLsq: zero(), lsqAccounts: 0 });
const add = (a: MtdToday, b: MtdToday) => ({ mtd: a.mtd + b.mtd, today: a.today + b.today });
const addChannel = (a: MisChannel, b: MisChannel): MisChannel => ({
  leads: add(a.leads, b.leads), sent: add(a.sent, b.sent), leadsOnLsq: add(a.leadsOnLsq, b.leadsOnLsq), lsqAccounts: a.lsqAccounts + b.lsqAccounts,
});

/** Every row added up (the Total line). */
export function misTotals(rows: MISRow[]) {
  const t = rows.reduce(
    (acc, r) => ({
      visitors: add(acc.visitors, r.visitors),
      leads: add(acc.leads, r.leads),
      conversations: add(acc.conversations, r.conversations),
      website: addChannel(acc.website, r.website ?? emptyChannel()),
      whatsapp: addChannel(acc.whatsapp, r.whatsapp ?? emptyChannel()),
    }),
    { visitors: zero(), leads: zero(), conversations: zero(), website: emptyChannel(), whatsapp: emptyChannel() },
  );
  const rate = (l: number, v: number) => (v > 0 ? Number(((l / v) * 100).toFixed(2)) : 0);
  return { ...t, conversionRate: { mtd: rate(t.leads.mtd, t.visitors.mtd), today: rate(t.leads.today, t.visitors.today) } };
}

/** This month's leads sent to LeadSquared, % of leads of accounts that have it on that channel. */
function SentCell({ ch, strong }: { ch: MisChannel; strong?: boolean }) {
  if (!ch || ch.lsqAccounts === 0) return <span className="text-[12px] text-gray-400">No LSQ</span>;
  return (
    <span className={strong ? "" : "text-gray-800"}>
      {ch.sent.mtd.toLocaleString()}
      <span className="ml-1 text-[12px] text-gray-500">{percentOf(ch.sent.mtd, ch.leadsOnLsq.mtd)}</span>
    </span>
  );
}

export default function SuperAdminMIS() {
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);
  const { data, isLoading, error } = useQuery<MISRow[]>({
    queryKey: ["/api/super-admin/mis"],
    refetchInterval: 60000,
  });
  const totals = data ? misTotals(data) : null;

  // Rendered on the server: the browser PDF library is stubbed (vite.config.ts).
  const downloadPdf = async () => {
    setDownloading(true);
    try {
      const res = await fetch("/api/super-admin/mis/pdf", { credentials: "include" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || "MIS_Report.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast({ title: "Couldn't create the PDF", description: "Please try again.", variant: "destructive" });
    } finally {
      setDownloading(false);
    }
  };

  const th = "whitespace-nowrap px-3 pb-2 text-right font-medium";
  const groupTh = "px-3 pb-1 pt-3 text-center font-medium";
  const num = (v: number, muted?: boolean) => <td className={`px-3 py-3 text-right ${muted ? "text-gray-500" : "text-gray-800"}`}>{v.toLocaleString()}</td>;

  return (
    <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <p className="text-sm text-gray-500">
            Month-to-date and today's numbers for every partner, India time.
          </p>
          {data && data.length > 0 && (
            <Button onClick={downloadPdf} disabled={downloading} className="gap-2">
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download PDF
            </Button>
          )}
        </div>
        <p className="mb-5 text-[12.5px] leading-relaxed text-gray-500">
          Leads include those removed by auto-delete. <span className="font-medium text-gray-600">Sent to LSQ</span> is this month's leads sent to LeadSquared, as a % of the leads of accounts that have LeadSquared on that channel.{" "}
          <span className="font-medium text-gray-600">Became leads</span> is website leads ÷ visitors who opened the chat.
        </p>

        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
            <span className="ml-3 text-gray-500">Loading MIS data...</span>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
            Failed to load MIS data. Please try again.
          </div>
        )}

        {data && data.length === 0 && (
          <div className="text-center py-20 text-gray-500">No data available.</div>
        )}

        {data && data.length > 0 && totals && (
          <div className="overflow-x-auto rounded-2xl border border-black/[0.07] bg-white">
            <table className="w-full text-sm tabular-nums" data-testid="table-mis">
              <thead>
                <tr className="border-b border-black/[0.06] text-[12px] text-gray-500">
                  <th className="sticky left-0 z-10 bg-white px-4 pb-1 pt-3 text-left font-medium" rowSpan={2}>Partner</th>
                  <th className="px-3 pb-1 pt-3 text-left font-medium" rowSpan={2}>Type</th>
                  <th className={groupTh} colSpan={2}>Opened chat</th>
                  <th className={groupTh} colSpan={2}>Chats</th>
                  <th className={`${groupTh} border-l border-black/[0.06]`} colSpan={3}>Website leads</th>
                  <th className={`${groupTh} border-l border-black/[0.06]`} colSpan={3}>WhatsApp leads</th>
                  <th className={`${groupTh} border-l border-black/[0.06]`} colSpan={2}>Became leads</th>
                </tr>
                <tr className="border-b border-black/[0.06] text-[11px] uppercase tracking-wide text-gray-400">
                  <th className={th}>Month</th><th className={th}>Today</th>
                  <th className={th}>Month</th><th className={th}>Today</th>
                  <th className={`${th} border-l border-black/[0.06]`}>Month</th><th className={th}>Today</th><th className={th}>Sent to LSQ</th>
                  <th className={`${th} border-l border-black/[0.06]`}>Month</th><th className={th}>Today</th><th className={th}>Sent to LSQ</th>
                  <th className={`${th} border-l border-black/[0.06]`}>Month</th><th className={th}>Today</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.name} className="border-b border-black/[0.04] hover:bg-gray-50/70">
                    <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-4 py-3 font-medium text-gray-900">{row.name}</td>
                    <td className="px-3 py-3">
                      {row.type === "group" ? (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-[11.5px] font-medium text-indigo-700">
                          <Users className="h-3 w-3" />Group of {row.accountCount}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11.5px] font-medium text-gray-600">
                          <Building2 className="h-3 w-3" />Account
                        </span>
                      )}
                    </td>
                    {num(row.visitors.mtd)}{num(row.visitors.today, true)}
                    {num(row.conversations.mtd)}{num(row.conversations.today, true)}
                    <td className="border-l border-black/[0.04] px-3 py-3 text-right text-gray-800">{row.website.leads.mtd.toLocaleString()}</td>
                    {num(row.website.leads.today, true)}
                    <td className="whitespace-nowrap px-3 py-3 text-right"><SentCell ch={row.website} /></td>
                    <td className="border-l border-black/[0.04] px-3 py-3 text-right text-gray-800">{row.whatsapp.leads.mtd.toLocaleString()}</td>
                    {num(row.whatsapp.leads.today, true)}
                    <td className="whitespace-nowrap px-3 py-3 text-right"><SentCell ch={row.whatsapp} /></td>
                    <td className="border-l border-black/[0.04] px-3 py-3 text-right text-gray-800">{row.conversionRate.mtd.toFixed(2)}%</td>
                    <td className="px-3 py-3 text-right text-gray-500">{row.conversionRate.today.toFixed(2)}%</td>
                  </tr>
                ))}
                <tr className="bg-gray-50 font-semibold text-gray-900">
                  <td className="sticky left-0 z-10 bg-gray-50 px-4 py-3">Total</td>
                  <td className="px-3 py-3" />
                  <td className="px-3 py-3 text-right">{totals.visitors.mtd.toLocaleString()}</td>
                  <td className="px-3 py-3 text-right">{totals.visitors.today.toLocaleString()}</td>
                  <td className="px-3 py-3 text-right">{totals.conversations.mtd.toLocaleString()}</td>
                  <td className="px-3 py-3 text-right">{totals.conversations.today.toLocaleString()}</td>
                  <td className="border-l border-black/[0.04] px-3 py-3 text-right">{totals.website.leads.mtd.toLocaleString()}</td>
                  <td className="px-3 py-3 text-right">{totals.website.leads.today.toLocaleString()}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right"><SentCell ch={totals.website} strong /></td>
                  <td className="border-l border-black/[0.04] px-3 py-3 text-right">{totals.whatsapp.leads.mtd.toLocaleString()}</td>
                  <td className="px-3 py-3 text-right">{totals.whatsapp.leads.today.toLocaleString()}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right"><SentCell ch={totals.whatsapp} strong /></td>
                  <td className="border-l border-black/[0.04] px-3 py-3 text-right">{totals.conversionRate.mtd.toFixed(2)}%</td>
                  <td className="px-3 py-3 text-right">{totals.conversionRate.today.toFixed(2)}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}
