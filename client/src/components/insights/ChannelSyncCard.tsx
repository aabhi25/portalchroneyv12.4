import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { NOT_SENT_LABEL, NOT_SENT_REASONS, percentOf, type ChannelSync, type ChannelSyncTotals } from "@shared/leadSyncBreakdown";

/*
 * Leads of one channel and how many reached LeadSquared, the same on every Insights screen
 * (super admin group Insights, group admin, account Insights). Figures come from
 * server/services/leadSyncCounts.ts.
 */

/** One channel (website or WhatsApp): its leads, how many reached LeadSquared, and why the rest didn't. */
export function ChannelCard({ title, icon, leads, totals, extra, testId }: {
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
export function SentCell({ channel }: { channel?: ChannelSync }) {
  if (!channel || !channel.lsqConnected) {
    return <td className="text-center p-3 text-muted-foreground" title="No LeadSquared on this channel for this account">—</td>;
  }
  return (
    <td className="text-center p-3 font-medium whitespace-nowrap">
      {channel.sent} <span className="text-xs font-normal text-muted-foreground">({percentOf(channel.sent, channel.leads)})</span>
    </td>
  );
}
