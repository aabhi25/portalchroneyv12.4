import type { ReactNode } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "wouter";
import { Switch } from "@/components/ui/switch";

/**
 * The top of Website chat › Settings › Pop-ups: everything a visitor can see without asking, in
 * the order they meet it. A row opens its settings below (one at a time), links to its own page
 * (Offers, Help on chosen pages) or has its switch right there (one-switch items).
 */
export interface PopupRow {
  id: string;
  /** When it appears: "on arrival", "after 20s"… */
  when: string;
  label: string;
  icon: LucideIcon;
  /** Grey status line; "Off" when off. */
  status: string;
  on: boolean;
  /** On, but visitors see nothing (e.g. Opening messages with none written). */
  warning?: boolean;
  /** Opens this row's settings on the page. */
  onOpen?: () => void;
  /** Its own page. */
  href?: string;
  /** A row that is only a switch. */
  toggle?: (on: boolean) => void;
}

export function PopupsTimeline({ rows, notes, actions }: { rows: PopupRow[]; notes: ReactNode[]; actions?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]" data-testid="popups-timeline">
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 pb-2 pt-4">
        <div>
          <h3 className="text-[15px] font-semibold text-gray-900">What a visitor sees</h3>
          <p className="text-[12.5px] text-gray-500">In the order they meet it. Open a row to change it.</p>
        </div>
        {actions}
      </header>
      <ul className="divide-y divide-black/[0.05]">
        {rows.map((row) => {
          const Icon = row.icon;
          const body = (
            <>
              <span className="w-full shrink-0 text-[11.5px] font-medium uppercase tracking-wide text-gray-400 sm:w-24 sm:normal-case sm:tracking-normal sm:text-[12.5px]">{row.when}</span>
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <Icon className={`h-4 w-4 shrink-0 ${row.on ? "text-purple-600" : "text-gray-300"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium text-gray-900">{row.label}</span>
                  <span className={`flex items-center gap-1.5 text-[12.5px] ${row.warning ? "text-amber-700" : "text-gray-500"}`}>
                    {row.warning && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />}
                    <span className="truncate">{row.status}</span>
                  </span>
                </span>
              </span>
            </>
          );
          const rowClass = "flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 sm:flex-nowrap";
          if (row.toggle) {
            return (
              <li key={row.id} className={rowClass} data-find={`popups-row-${row.id}`}>
                {body}
                <Switch checked={row.on} onCheckedChange={row.toggle} aria-label={row.label} />
              </li>
            );
          }
          if (row.href) {
            return (
              <li key={row.id}>
                <Link href={row.href} className={`${rowClass} hover:bg-gray-50`} data-testid={`popups-row-${row.id}`}>
                  {body}
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-gray-300" />
                </Link>
              </li>
            );
          }
          return (
            <li key={row.id}>
              <button type="button" onClick={row.onOpen} className={`${rowClass} w-full text-left hover:bg-gray-50`} data-testid={`popups-row-${row.id}`}>
                {body}
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
              </button>
            </li>
          );
        })}
      </ul>
      {notes.length > 0 && (
        <div className="space-y-1.5 border-t border-black/[0.05] bg-amber-50/40 px-5 py-3">
          {notes.map((n, i) => <p key={i} className="text-[12.5px] text-amber-800">{n}</p>)}
        </div>
      )}
    </section>
  );
}
