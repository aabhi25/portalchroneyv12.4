/**
 * Dealers & Stores: the upload layout — Caprion's "Dealer and Store mapping" sheet, one row per
 * store and EMI scheme. Rows of one Store_id become one store in the sheet (shared/storeSheet.ts).
 * Used by the template, the export and the upload preview (server/services/storeSheetLosImport.ts).
 * Only these column names are read; files with other names are turned away with the missing ones.
 */
import { normKey, parseActive, type EmiScheme } from "./storeSheet";
import { WA_LIMITS, waLength } from "./whatsappLimits";

/** Template columns, in order. */
export const LOS_COLUMNS = ["Dealer_Name", "City", "Store_id", "SID", "Store_Name", "Secret_id", "scheme_id", "Scheme_Name"] as const;
export type LosColumn = typeof LOS_COLUMNS[number];

export const LOS_COLUMN_HELP: Record<LosColumn, string> = {
  Dealer_Name: "Dealer exactly as registered in the LOS. Customers see a short name (up to 24 characters), checked once when you upload.",
  City: "City the customer picks after the dealer. Required. Use “Online” for courses.",
  Store_id: "Store ID from the LOS. Required: rows with the same Store_id are one store.",
  SID: "Store SID from the LOS. A store without it is kept out of the WhatsApp journey.",
  Store_Name: "Store exactly as registered in the LOS. Customers see a short name, checked when you upload.",
  Secret_id: "Store secret from the LOS. Leave blank to keep the one already saved.",
  scheme_id: "EMI scheme ID, sent to the LOS. If one EMI scheme has several IDs in a store, the highest ID is sent.",
  Scheme_Name: "EMI scheme as customers see it, e.g. 6/1@4%. 8.5% and 8.50% count as the same scheme.",
};

/** Limits of a WhatsApp list option (dealer, city, store and scheme names). */
export const SHORT_NAME_LIMIT = WA_LIMITS.rowTitle;

/** Spaces, underscores and capitals don't matter: "City " and "store_ID" are fine. */
const header = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Template columns the file doesn't have (all eight are needed). */
export function missingLosColumns(headers: string[]): LosColumn[] {
  const h = new Set(headers.map(header));
  return LOS_COLUMNS.filter(c => !h.has(header(c)));
}

/** A file in the template layout. */
export const isLosLayout = (headers: string[]) => missingLosColumns(headers).length === 0;

/** Only the columns the upload reads, under their template names (other columns stay behind). */
export function pickLosColumns(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  const wanted = new Map([...LOS_COLUMNS, "Active"].map(c => [header(c), c as string]));
  return rows.map(raw => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      const col = wanted.get(header(k));
      if (col) out[col] = v;
    }
    return out;
  });
}

/** Trimmed text; the LOS export writes an empty value as the word NULL. */
export function losText(v: unknown): string {
  const s = v === undefined || v === null ? "" : String(v).trim().replace(/\s+/g, " ");
  return /^null$/i.test(s) ? "" : s;
}
/** IDs as plain digits: Excel sometimes shows 1037 as "1,037". */
const losId = (v: unknown) => losText(v).replace(/(\d),(?=\d)/g, "$1");

export const letters = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export interface LosStore {
  /** Store_id as text; identifies the store within the file. */
  key: string;
  storeId: number;
  rowNumber: number;
  losDealer: string;
  losStore: string;
  city: string;
  sid: string;
  secret: string;
  /** Shortest first. Empty = the file says nothing about schemes. */
  schemes: EmiScheme[];
  /** Which of several IDs or names was used, e.g. "6/1@5.5% sends scheme ID 966, not 48". */
  schemeNotes: string[];
}

export interface LosHeld { key: string; rowNumber: number; dealer: string; store: string; reason: string }

export interface LosFile {
  stores: LosStore[];
  held: LosHeld[];
  rowCount: number;
  /** Exact repeats that were counted once. */
  repeatedRows: number;
  inactiveStores: { key: string; dealer: string; store: string }[];
  inactiveRows: number;
}

const months = (label: string) => label.split(/[^0-9.]+/).filter(Boolean).map(Number);
export function bySchemeLength(a: EmiScheme, b: EmiScheme): number {
  const x = months(a.label), y = months(b.label);
  return (x[0] ?? 0) - (y[0] ?? 0) || (x[1] ?? 0) - (y[1] ?? 0) || a.label.localeCompare(b.label);
}

/** The same schemes, in whatever order. */
export const sameSchemes = (a: EmiScheme[], b: EmiScheme[]) =>
  a.length === b.length && a.every(x => b.some(y => y.schemeId === x.schemeId && y.label === x.label));

/** "8.50%" and "8.5%" (or "6/1@4 %") are one scheme. */
export const schemeKey = (label: string) =>
  label.toLowerCase().replace(/\s+/g, "").replace(/(\d)\.(\d*?)0+(?=\D|$)/g, (_m, a: string, b: string) => (b ? `${a}.${b}` : a));
/** Finance labels like "3/0%FLDG10%" are not for customers when the scheme has another name. */
const internalName = (label: string) => /fldg/i.test(label);
const idNumber = (id: string) => (/^\d+$/.test(id) ? Number(id) : NaN);

/**
 * A store's EMI schemes from its rows. One name per scheme ID (the one without FLDG when there
 * are two), one scheme ID per name (the highest: the LOS keeps older copies of a scheme).
 * `notes` says what was chosen; `clash` is set when the file can't say which it is.
 */
export function pickSchemes(rows: { id: string; label: string }[]): { schemes: EmiScheme[]; notes: string[]; clash: string } {
  const notes: string[] = [];
  const namesById = new Map<string, Map<string, string>>();
  for (const { id, label } of rows) {
    if (!id) continue;
    const names = namesById.get(id) || new Map<string, string>();
    const k = schemeKey(label), was = names.get(k);
    if (!was || label.length < was.length) names.set(k, label);
    namesById.set(id, names);
  }
  const named: { id: string; label: string }[] = [];
  for (const [id, byKey] of Array.from(namesById)) {
    let names = Array.from(byKey.values());
    const outside = names.filter(n => !internalName(n));
    if (names.length > 1 && outside.length && outside.length < names.length) {
      notes.push(`Scheme ID ${id} is shown as ${outside[0]}, not ${names.filter(internalName).join(", ")}`);
      names = outside;
    }
    if (names.length > 1) return { schemes: [], notes, clash: `scheme_id ${id} has two names: ${names.join(" and ")}` };
    named.push({ id, label: names[0] });
  }
  const byName = new Map<string, { id: string; label: string }[]>();
  for (const x of named) byName.set(schemeKey(x.label), [...(byName.get(schemeKey(x.label)) || []), x]);
  const schemes: EmiScheme[] = [];
  for (const list of Array.from(byName.values())) {
    if (list.length > 1 && list.some(x => Number.isNaN(idNumber(x.id)))) {
      return { schemes: [], notes, clash: `EMI scheme ${list[0].label} has two IDs: ${list.map(x => x.id).join(" and ")}` };
    }
    const newest = list.reduce((a, b) => (idNumber(b.id) > idNumber(a.id) ? b : a));
    if (list.length > 1) notes.push(`${newest.label} sends scheme ID ${newest.id}, not ${list.filter(x => x !== newest).map(x => x.id).join(", ")}`);
    schemes.push({ label: newest.label, schemeId: newest.id });
  }
  return { schemes: schemes.sort(bySchemeLength), notes, clash: "" };
}

/** Rows of the file → one entry per Store_id, with the ones that contradict themselves held back. */
export function groupLosRows(rows: Record<string, unknown>[]): LosFile {
  interface Group { key: string; rows: { n: number; r: Record<string, string> }[] }
  const groups = new Map<string, Group>();
  const out: LosFile = { stores: [], held: [], rowCount: 0, repeatedRows: 0, inactiveStores: [], inactiveRows: 0 };
  const inactive = new Map<string, { key: string; dealer: string; store: string }>();
  const seenRows = new Set<string>();

  rows.forEach((raw, i) => {
    const n = i + 2; // row 1 is the header
    const r: Record<string, string> = {};
    for (const c of LOS_COLUMNS) r[c] = c === "Store_id" || c === "scheme_id" ? losId(raw[c]) : losText(raw[c]);
    if (LOS_COLUMNS.every(c => !r[c])) return;
    out.rowCount++;
    if (!parseActive(losText(raw.Active))) {
      out.inactiveRows++;
      if (r.Store_id) inactive.set(r.Store_id, { key: r.Store_id, dealer: r.Dealer_Name, store: r.Store_Name });
      return;
    }
    const same = JSON.stringify(LOS_COLUMNS.map(c => r[c]));
    if (seenRows.has(same)) { out.repeatedRows++; return; }
    seenRows.add(same);
    const key = r.Store_id || `none|${normKey(r.Dealer_Name)}|${normKey(r.City)}|${normKey(r.Store_Name)}`;
    const g = groups.get(key) || { key, rows: [] };
    g.rows.push({ n, r });
    groups.set(key, g);
  });

  for (const g of Array.from(groups.values())) {
    const first = g.rows[0];
    const values = (c: LosColumn) => {
      const seen = new Map<string, string>();
      for (const { r } of g.rows) if (r[c]) { const k = c === "City" ? normKey(r[c]) : r[c]; if (!seen.has(k)) seen.set(k, r[c]); }
      return Array.from(seen.values());
    };
    const hold = (reason: string) => out.held.push({ key: g.key, rowNumber: first.n, dealer: values("Dealer_Name")[0] || "", store: values("Store_Name")[0] || "", reason });
    if (!first.r.Store_id) { hold("Store_id is missing"); continue; }
    if (!/^\d{1,9}$/.test(first.r.Store_id)) { hold(`Store_id "${first.r.Store_id}" must be a whole number`); continue; }
    if (!values("Dealer_Name").length) { hold("Dealer_Name is missing"); continue; }
    if (!values("Store_Name").length) { hold("Store_Name is missing"); continue; }
    const differing = (["Dealer_Name", "Store_Name", "City", "SID", "Secret_id"] as LosColumn[]).filter(c => values(c).length > 1);
    if (differing.length) { hold(`Its rows have different values for ${differing.join(", ")}`); continue; }
    const half = g.rows.find(({ r }) => !r.scheme_id !== !r.Scheme_Name);
    if (half) { hold(`${half.r.scheme_id ? "Scheme_Name" : "scheme_id"} is missing in row ${half.n}`); continue; }

    const picked = pickSchemes(g.rows.map(({ r }) => ({ id: r.scheme_id, label: r.Scheme_Name })));
    if (picked.clash) { hold(picked.clash); continue; }
    out.stores.push({
      key: g.key, storeId: Number(first.r.Store_id), rowNumber: first.n,
      losDealer: values("Dealer_Name")[0], losStore: values("Store_Name")[0], city: values("City")[0] || "",
      sid: values("SID")[0] || "", secret: values("Secret_id")[0] || "",
      schemes: picked.schemes, schemeNotes: picked.notes,
    });
  }

  // One SID on two stores could send leads to the wrong one.
  const bySid = new Map<string, LosStore[]>();
  for (const s of out.stores) if (s.sid) bySid.set(normKey(s.sid), [...(bySid.get(normKey(s.sid)) || []), s]);
  for (const list of Array.from(bySid.values())) {
    if (list.length < 2) continue;
    for (const s of list) out.held.push({ key: s.key, rowNumber: s.rowNumber, dealer: s.losDealer, store: s.losStore, reason: `SID ${s.sid} is also on Store_id ${list.filter(x => x !== s).map(x => x.storeId).join(", ")}` });
    out.stores = out.stores.filter(s => !list.includes(s));
  }
  const kept = new Set([...out.stores.map(s => s.key), ...out.held.map(h => h.key)]);
  out.inactiveStores = Array.from(inactive.values()).filter(s => !kept.has(s.key));
  return out;
}

/** Downloads from the LOS's reporting tool stop at a round number of rows. */
export const looksCutOff = (rowCount: number) => rowCount === 2000 || (rowCount > 0 && rowCount % 10000 === 0);

// ── Short names for WhatsApp ─────────────────────────────────────────────────

const LEGAL = /[\s,]*\b(private limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|inc\.?|india)\s*$/i;
const GENERIC = /[\s,]*\b(and|&|software|solutions?|services?|technolog(?:y|ies)|sciences?|events?|enterprises?|lifestyles?|decor|furnishings?|ventures?|industries)\s*$/i;

const SHORT_WORDS = new Set(["road", "city", "mall", "east", "west", "and", "of", "new", "old", "east", "park", "hill", "fort", "main"]);
/** Capitals made readable; words up to `acronym` letters (IIT, HRBR, PGDM) are left as they are. */
export function titleCase(s: string, acronym = 4): string {
  if (/[a-z]/.test(s)) return s;
  return s.replace(/[A-Z]+/g, w => w.length <= acronym && !SHORT_WORDS.has(w.toLowerCase()) ? w : w[0] + w.slice(1).toLowerCase());
}

function cutAtWord(s: string, limit: number): string {
  if (waLength(s) <= limit) return s;
  const cut = s.slice(0, limit + 1).replace(/\s+\S*$/, "").trim();
  return cut && cut.length <= limit ? cut : s.slice(0, limit).trim();
}

/** Company words dropped from the end: "HERO EDUCATION PRIVATE LIMITED" → "HERO EDUCATION". */
function withoutCompanyWords(name: string): string {
  let s = name.trim();
  for (let prev = ""; prev !== s;) { prev = s; s = s.replace(LEGAL, "").trim() || s; }
  for (let prev = ""; prev !== s;) { prev = s; s = s.replace(GENERIC, "").trim() || s; }
  return s;
}

/** "GREAT LEARNING EDUCATION SERVICES PRIVATE LIMITED" → "Great Learning". */
export function suggestDealerName(losDealer: string): string {
  let s = withoutCompanyWords(losDealer);
  if (s.split(/\s+/).length > 2) s = s.replace(/\s+education$/i, "");
  return cutAtWord(titleCase(s, 3), SHORT_NAME_LIMIT);
}

const ALIASES: Record<string, string> = {
  bangalore: "Bengaluru", hyd: "Hyderabad", gurgaon: "Gurugram", gurgoan: "Gurugram", bombay: "Mumbai", calcutta: "Kolkata",
  madras: "Chennai", vizag: "Visakhapatnam", mysore: "Mysuru", bhubaneshwar: "Bhubaneswar", trivandrum: "Thiruvananthapuram",
};
const CITIES = [
  "Agra", "Ahmedabad", "Amritsar", "Aurangabad", "Bengaluru", "Bhopal", "Bhubaneswar", "Chandigarh", "Chennai", "Coimbatore", "Dehradun", "Delhi",
  "Faridabad", "Gandhinagar", "Ghaziabad", "Goa", "Gurugram", "Guwahati", "Hyderabad", "Indore", "Jaipur", "Jalandhar", "Jammu", "Kanpur", "Kochi",
  "Kolkata", "Kozhikode", "Lucknow", "Ludhiana", "Madurai", "Mangaluru", "Mohali", "Mumbai", "Mysuru", "Nagpur", "Nashik", "Navi Mumbai", "Noida",
  "Panchkula", "Patna", "Pune", "Raipur", "Rajkot", "Ranchi", "Salem", "Surat", "Thiruvananthapuram", "Tiruppur", "Trichy", "Udaipur", "Vadodara",
  "Varanasi", "Vijayawada", "Visakhapatnam",
];

const COURSE = /(\b|_)(iims?|iimc|iit|iitm|iisc|aiims|programmes?|certificate|diploma|batch|course|degree)(\b|_)/i;

/** One city under its different spellings ("Bangalore", "Bengaluru"). */
export const cityKey = (city: string) => normKey(ALIASES[normKey(city)] || city);

/**
 * City named in a store name, preferring the last one: "Homelane-HSR - Bengaluru" → Bengaluru. "" when unsure.
 * `dealerCities` are the dealer's own; other dealers use areas as cities ("Jayanagar"), so `spellings` only says how a city is written.
 */
export function suggestCity(storeName: string, dealerCities: string[], spellings: string[] = dealerCities): string {
  if (COURSE.test(storeName)) return ""; // "IIM Calcutta … Programme" is not in Kolkata
  const name = ` ${storeName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const spelling = new Map<string, string>();
  for (const c of CITIES) spelling.set(normKey(c), c);
  for (const [alias, c] of Object.entries(ALIASES)) spelling.set(alias, c);
  for (const c of dealerCities) if (normKey(c).length >= 4) spelling.set(normKey(c), c);
  let best = "", at = -1;
  for (const [k, c] of Array.from(spelling)) {
    const i = name.lastIndexOf(` ${k} `);
    if (i > at || (i >= 0 && i === at && k.length > best.length)) { at = i; best = c; }
  }
  if (at >= 0) return known(best, spellings);
  // "Cloudnine JayanagarBengaluru"
  const glued = Array.from(spelling).find(([k]) => k.length >= 6 && name.trim().endsWith(k));
  return glued ? known(glued[1], spellings) : "";
}
/** The account's own spelling of a city. */
const known = (city: string, spellings: string[]) =>
  spellings.find(c => normKey(c) === normKey(city)) || spellings.find(c => cityKey(c) === cityKey(city)) || city;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const trimEdges = (s: string) => s.replace(/^[\s\-–_,.&]+|[\s\-–_,.&]+$/g, "").replace(/\s+/g, " ");
const enough = (s: string) => letters(s).replace(/[0-9]/g, "").length >= 3;

/** "Homelane-Whitefield - Bengaluru" → "Whitefield": the dealer and the city were already picked. */
export function suggestStoreName(losStore: string, dealerNames: string[], city: string): string {
  // Its only store, named after the dealer ("CORDLIFE SCIENCES INDIA PRIVATE LIMITED" for Cordlife).
  const bare = letters(withoutCompanyWords(losStore));
  if (dealerNames.some(d => letters(d) === letters(losStore) || letters(d) === bare)) return dealerNames[0];
  let s = trimEdges(losStore.replace(/_/g, " "));
  const brand = (b: string) => new RegExp(`(^|[^a-z0-9])${b.trim().split(/\s+/).map(escape).join("[\\s-]*")}(?=[^a-z0-9]|$)`, "ig");
  const full = dealerNames.find(d => brand(d).test(s));
  const brands = full ? [full] : Array.from(new Set(dealerNames.map(d => d.trim().split(/\s+/)[0]))).filter(w => w.length >= 5);
  for (const b of brands) {
    const without = trimEdges(s.replace(brand(b), "$1"));
    if (enough(without)) s = without;
  }
  const spellings = city ? [city, ...Object.keys(ALIASES).filter(a => cityKey(a) === cityKey(city)), ...CITIES.filter(c => cityKey(c) === cityKey(city))] : [];
  let named = false;
  for (const c of spellings) {
    const e = escape(c), long = waLength(s) > SHORT_NAME_LIMIT;
    const tail = trimEdges(s.replace(new RegExp(long ? `[\\s\\-–,]+${e}$` : `\\s*[\\-–,]\\s*${e}$`, "i"), ""));
    const glued = c.length >= 6 ? trimEdges(s.replace(new RegExp(`([a-z])${e}$`, "i"), "$1")) : s;
    if (tail !== s && enough(tail)) { s = tail; named = true; }
    else if (glued !== s && enough(glued)) { s = glued; named = true; }
  }
  for (const c of spellings) {
    const head = trimEdges(s.replace(new RegExp(`^${escape(c)}${named || waLength(s) > SHORT_NAME_LIMIT ? "[\\s\\-–,]+" : "\\s*[\\-–,]\\s*"}`, "i"), ""));
    if (head !== s && enough(head)) s = head;
  }
  return titleCase(s) || losStore;
}

/** Words of `small` that are all in `big`; how a hand-typed store name is matched to its LOS name. */
export function wordsInside(small: string, big: string): boolean {
  const w = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const b = new Set(w(big)), a = w(small);
  return a.length > 0 && a.every(x => b.has(x));
}

// ── Preview and save ─────────────────────────────────────────────────────────

/** What the person settled in the preview, by Store_Id (stores) or LOS dealer (dealers). */
export interface LosChoices {
  cities?: Record<string, string>;
  storeNames?: Record<string, string>;
  dealerNames?: Record<string, string>;
  /** Dealers whose stores already in the app also take the chosen name. */
  renameDealers?: string[];
  /** Dealers whose changed scheme IDs come from the file (otherwise those stores keep theirs). */
  useFileSchemes?: string[];
  /** Stores to leave out of the journey. */
  keepOff?: string[];
  /** Store in the app without Store_Id and SID → the Store_Id it is. */
  join?: Record<string, string>;
  /** Store_Id → id of the store in the app it replaces, or "different". */
  sameAs?: Record<string, string>;
  /** Repeated stores in the app to switch off. */
  switchOff?: string[];
}

export interface LosPreviewStore {
  key: string;
  rowNumber: number;
  losDealer: string;
  losStore: string;
  dealer: string;
  city: string;
  store: string;
  /** The short name can still be chosen (not a name customers already see). */
  nameIsNew: boolean;
  tooLong: boolean;
  action: "add" | "update" | "unchanged";
  fields: string[];
  schemes: EmiScheme[];
  /** Which of several scheme IDs or names in the file is used (see pickSchemes). */
  schemeNotes: string[];
  schemesKept: boolean;
  wasInJourney: boolean;
  inJourney: boolean;
  /** What still keeps it out of the journey. */
  missing: string[];
  /** Complete, but off because someone switched it off (or left it out here). */
  leftOff: boolean;
  citySuggestion: string;
  cityNote: string;
}

export interface LosPreviewDealer {
  key: string;
  losDealer: string;
  stores: number;
  name: string;
  /** Names its stores in the app have now. */
  current: { name: string; count: number }[];
  suggested: boolean;
  problem: string;
  warning: string;
  /** Stores in the app that keep another name unless renamed. */
  differing: number;
  renamed: boolean;
  missingCity: number;
  schemeChanges: { key: string; store: string; now: EmiScheme[]; file: EmiScheme[] }[];
  useFileSchemes: boolean;
}

export interface LosPreview {
  stamp: string;
  rowCount: number;
  repeatedRows: number;
  cutOff: boolean;
  inactiveStores: { key: string; dealer: string; store: string }[];
  dealers: LosPreviewDealer[];
  stores: LosPreviewStore[];
  held: (LosHeld & { kind: "city" | "conflict" | "same" | "name"; citySuggestion?: string; sameAs?: { id: string; store: string }[] })[];
  unlinked: { id: string; dealer: string; city: string; store: string; suggestion: string; options: { key: string; store: string }[]; chosen: string }[];
  spares: { id: string; dealer: string; store: string; reason: string; chosen: boolean }[];
  notInFile: { id: string; dealer: string; city: string; store: string; inJourney: boolean }[];
  counts: { add: number; update: number; unchanged: number; held: number; intoJourney: number; joined: number; switchedOff: number };
  /** Reasons nothing can be saved yet. */
  blockers: string[];
}

export interface LosImportSummary { added: number; updated: number; unchanged: number; held: number; intoJourney: number; joined: number; switchedOff: number }

export interface LosLastImport { id: string; fileName: string; createdAt: string; createdByName: string | null; summary: LosImportSummary }
