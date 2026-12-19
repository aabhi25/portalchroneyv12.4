import { useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Search } from "lucide-react";
import { HUB_AREAS, hubArea, settingsItemHref, visibleItems, visibleSettings, visibleTabs, type HubAccess } from "@/navigation/hubAreas";
import { SETTINGS_INDEX, matchesWords, searchWords } from "@/navigation/settingsIndex";
import { SETTINGS_PATHS } from "@/pages/settings/settingsPaths";

export interface Entry {
  label: string;
  place: string;
  href: string;
  formerly?: string;
  /** Words it is also found by, not shown. */
  also?: string;
  /** A single setting inside a screen (listed after screens). */
  inside?: boolean;
}

export function buildEntries(access: HubAccess): Entry[] {
  const out: Entry[] = [];
  for (const area of HUB_AREAS) {
    if (!area.visible(access)) continue;
    for (const item of visibleSettings(area, access)) {
      out.push({ label: item.label, place: `${area.label} › ${item.group}`, href: settingsItemHref(area, item), formerly: item.formerly });
    }
    for (const tab of visibleTabs(area, access)) {
      if (tab.key === "settings") continue;
      out.push({ label: tab.label, place: area.label, href: tab.href });
    }
    for (const group of area.sections ?? []) {
      // A row of pills belongs to a tab; when the tab is hidden (e.g. Campaigns without marketing), so are they.
      const tab = visibleTabs(area, access).find(t => t.key === group.tabKey);
      if (!tab) continue;
      for (const s of visibleItems(group.items, access)) {
        out.push({ label: s.label, place: `${area.label} › ${tab.label}`, href: s.href, formerly: s.formerly });
      }
    }
  }
  // Single settings inside screens, for the screens this viewer can open.
  for (const e of SETTINGS_INDEX) {
    const area = hubArea(e.area);
    if (!area || !area.visible(access) || (e.visible && !e.visible(access))) continue;
    const item = visibleSettings(area, access).find(i => i.key === e.item);
    if (!item) continue;
    out.push({ label: e.label, place: `${area.label} › ${item.label}`, href: `${settingsItemHref(area, item)}?find=${e.id}`, also: e.also, inside: true });
  }
  if (access.training) {
    out.push({ label: "Lead training", place: "Training › Instructions", href: "/train-chroney?tab=lead-training", formerly: "Details to collect · lead capture · contact details to ask for · Website chat › Settings › Details to collect" });
  }
  out.push({ label: "Account & password", place: "Settings", href: SETTINGS_PATHS.account });
  if (access.isSuperAdminViewing) {
    out.push({ label: "Connected apps", place: "Settings", href: SETTINGS_PATHS.integrations, formerly: "CRM & integrations · LeadSquared · Salesforce · Custom CRM · Shopify · ERP" });
    out.push({ label: "AI usage & limits", place: "Settings", href: SETTINGS_PATHS.usage });
    out.push({ label: "Features on this account", place: "Settings", href: SETTINGS_PATHS.features, formerly: "Manage modules · Product features · Products · Jewelry Showcase · Vista · switch agents and add-ons on or off" });
  }
  return out;
}

/** Matching entries: names first, then those found by other words; screens before single settings. */
export function searchEntries(entries: Entry[], words: string[]): Entry[] {
  if (!words.length) return [];
  const byName = entries.filter(e => matchesWords(words, e.label, e.place));
  const byOther = entries.filter(e => !byName.includes(e) && matchesWords(words, e.label, e.place, e.formerly, e.also));
  const order = (list: Entry[]) => [...list.filter(e => !e.inside), ...list.filter(e => e.inside)];
  return [...order(byName), ...order(byOther)];
}

/** Sidebar search over every setting and screen; also finds things by their old names. */
export function FindSetting({ access }: { access: HubAccess }) {
  const [, setLocation] = useLocation();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const entries = useMemo(() => buildEntries(access), [access]);

  const words = searchWords(q);
  const hits = searchEntries(entries, words).slice(0, 8);

  const go = (href: string) => {
    setQ("");
    setOpen(false);
    inputRef.current?.blur();
    setLocation(href);
  };

  return (
    <div className="relative px-2 pb-1 pt-2">
      <Search className="pointer-events-none absolute left-4 top-1/2 mt-0.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
      <input
        ref={inputRef}
        type="search"
        value={q}
        onChange={e => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => {
          if (e.key === "Enter" && hits[0]) go(hits[0].href);
          if (e.key === "Escape") { setQ(""); setOpen(false); }
        }}
        placeholder="Find a setting"
        aria-label="Find a setting"
        data-testid="input-find-setting"
        className="w-full rounded-lg border border-black/[0.08] bg-white py-1.5 pl-7 pr-2 text-[13px] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-300"
      />
      {open && words.length > 0 && (
        <div className="absolute left-2 right-2 top-full z-50 mt-1 max-h-[60vh] overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-1 shadow-lg" role="listbox">
          {hits.length === 0 ? (
            <p className="px-3 py-2 text-[12.5px] text-gray-500">Nothing called "{q}". Try "delete", "OTP" or "voice".</p>
          ) : hits.map(h => {
            const viaOldName = h.formerly && !`${h.label} ${h.place}`.toLowerCase().includes(words[0]);
            return (
              <button
                key={`${h.href}-${h.label}`}
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={e => e.preventDefault()}
                onClick={() => go(h.href)}
                className="block w-full rounded-lg px-3 py-2 text-left hover:bg-purple-50"
              >
                <span className="block text-[13px] font-medium text-gray-900">{h.label}</span>
                <span className="block text-[11.5px] text-gray-500">{h.place}</span>
                {viaOldName && <span className="block text-[11px] text-orange-600">Was: {h.formerly}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
