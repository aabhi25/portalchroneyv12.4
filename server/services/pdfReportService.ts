import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { NOT_SENT_LABEL, NOT_SENT_REASONS, percentOf, type ChannelSync, type ChannelSyncTotals } from "@shared/leadSyncBreakdown";

export interface InsightsPdfData {
  groupName: string;
  dateRangeText: string;
  generatedText: string;
  // WhatsApp leads are printed only when there are some (same as the page).
  totals: { leads: number; whatsappLeads?: number; conversations: number; website?: ChannelSyncTotals; whatsapp?: ChannelSyncTotals };
  accountBreakdown: Array<{ businessName: string; leads: number; whatsappLeads?: number; conversations: number; website?: ChannelSync; whatsapp?: ChannelSync }>;
}

export interface AnalyticsPdfData {
  dateRangeText: string;
  generatedText: string;
  totals: { leads: number; conversations: number };
  accountBreakdown: Array<{ businessName: string; leads: number; conversations: number }>;
}

export interface LeadsPdfData {
  groupName: string;
  dateRangeText: string;
  generatedText: string;
  totalLeads: number;
  totalConversations: number | string;
  conversionRate: string;
  leads: Array<{
    name: string;
    phone: string;
    email: string;
    account: string;
    source: string;
    date: string;
  }>;
}

/** Group admin Leads PDF: the table exactly as on screen (headers + rows of text). */
export interface LeadTablePdfData {
  groupName: string;
  dateRangeText: string;
  accountText: string;
  generatedText: string;
  totalLeads: number;
  uniqueLeads: number;
  /** What the table holds (unique leads or all leads), printed above it. */
  listText?: string;
  headers: string[];
  rows: string[][];
}

function toBuffer(doc: jsPDF): Buffer {
  return Buffer.from(doc.output("arraybuffer") as ArrayBuffer);
}

export function renderInsightsPdf(data: InsightsPdfData): Buffer {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFontSize(18);
  doc.text(`${data.groupName} - Insights`, pageWidth / 2, 20, { align: "center" });

  doc.setFontSize(11);
  doc.setTextColor(100);
  doc.text(`Report Period: ${data.dateRangeText}`, pageWidth / 2, 28, { align: "center" });
  doc.text(`Generated: ${data.generatedText}`, pageWidth / 2, 34, { align: "center" });

  const showWhatsapp = (data.totals.whatsappLeads ?? 0) > 0;
  const web = data.totals.website;
  const wa = data.totals.whatsapp;
  // LeadSquared figures only when some account of the group uses it (same as the page).
  const showLsq = !!web && !!wa && (web.lsqAccounts + (showWhatsapp ? wa.lsqAccounts : 0)) > 0;
  const rate = (leads: number, chats: number) => (chats > 0 ? `${((leads / chats) * 100).toFixed(1)}%` : "—");
  /** A line that may wrap; moves y below every wrapped line. */
  const para = (text: string) => {
    const lines = doc.splitTextToSize(text, pageWidth - 28) as string[];
    doc.text(lines, 14, y);
    y += lines.length * 5.5 + 1.5;
  };

  doc.setTextColor(0);
  let y = 48;
  if (showLsq) {
    const leadsAll = web!.leads + (showWhatsapp ? wa!.leads : 0);
    const sentAll = web!.sent + (showWhatsapp ? wa!.sent : 0);
    const onLsq = web!.leadsOnLsq + (showWhatsapp ? wa!.leadsOnLsq : 0);
    doc.setFontSize(12);
    para(`All channels: ${leadsAll} leads, ${sentAll} sent to LeadSquared (${percentOf(sentAll, onLsq)} of leads on accounts with LeadSquared)`);
    y += 5;
  }

  /** One channel's block: leads, sent, and why the rest weren't sent. */
  const channelBlock = (title: string, leads: number, totals: ChannelSyncTotals | undefined, lines: string[] = []) => {
    doc.setFontSize(14);
    doc.text(title, 14, y);
    y += 8;
    doc.setFontSize(11);
    para(`Leads: ${leads}`);
    if (showLsq && totals && totals.lsqAccounts > 0) {
      para(`Sent to LeadSquared: ${totals.sent} (${percentOf(totals.sent, totals.leadsOnLsq)} of ${totals.leadsOnLsq} leads on accounts with LeadSquared)`);
      const notSent = totals.leadsOnLsq - totals.sent;
      if (notSent > 0) {
        const why = NOT_SENT_REASONS.filter(r => totals.notSent[r] > 0).map(r => `${NOT_SENT_LABEL[r]} ${totals.notSent[r]}`).join(", ");
        para(`Not sent: ${notSent}${why ? ` (${why})` : ""}`);
      }
      if (totals.noLsqLeads > 0) {
        doc.setTextColor(100);
        para(`${totals.noLsqLeads} more from accounts without LeadSquared on this channel (not counted in the %).`);
        doc.setTextColor(0);
      }
    }
    for (const line of lines) para(line);
    y += 5;
  };

  channelBlock(showWhatsapp ? "Website" : "Leads", data.totals.leads, web,
    [`Chats: ${data.totals.conversations} (${rate(data.totals.leads, data.totals.conversations)} became leads)`]);
  if (showWhatsapp) channelBlock("WhatsApp", data.totals.whatsappLeads ?? 0, wa);

  if (data.accountBreakdown.length > 0) {
    doc.setFontSize(14);
    doc.text("Breakdown by Account", 14, y + 4);
    const sentCell = (c?: ChannelSync) => (c && c.lsqConnected ? `${c.sent} (${percentOf(c.sent, c.leads)})` : "-");
    const head = ["Account", "Website leads"];
    if (showLsq) head.push("Website sent to LSQ");
    if (showWhatsapp) head.push("WhatsApp leads");
    if (showWhatsapp && showLsq) head.push("WhatsApp sent to LSQ");
    if (showWhatsapp) head.push("Total leads");
    head.push("Chats", "Became leads");

    const tableData = data.accountBreakdown
      .slice()
      .sort((a, b) => (b.leads + (b.whatsappLeads ?? 0)) - (a.leads + (a.whatsappLeads ?? 0)) || b.conversations - a.conversations)
      .map((a) => {
        const row = [a.businessName, String(a.leads)];
        if (showLsq) row.push(sentCell(a.website));
        if (showWhatsapp) row.push(String(a.whatsappLeads ?? 0));
        if (showWhatsapp && showLsq) row.push(sentCell(a.whatsapp));
        if (showWhatsapp) row.push(String(a.leads + (a.whatsappLeads ?? 0)));
        row.push(String(a.conversations), rate(a.leads, a.conversations));
        return row;
      });

    autoTable(doc, {
      startY: y + 10,
      head: [head],
      body: tableData,
      styles: { fontSize: 9 },
      headStyles: { fillColor: [124, 58, 237] },
    });
  }

  return toBuffer(doc);
}

export function renderAnalyticsPdf(data: AnalyticsPdfData): Buffer {
  const doc = new jsPDF();

  doc.setFontSize(20);
  doc.setTextColor(88, 28, 135);
  doc.text("Analytics Report", 14, 20);

  doc.setFontSize(11);
  doc.setTextColor(100);
  doc.text(`Date Range: ${data.dateRangeText}`, 14, 30);
  doc.text(`Generated: ${data.generatedText}`, 14, 37);

  doc.setFontSize(14);
  doc.setTextColor(0);
  doc.text("Summary", 14, 50);

  const totalLeads = data.totals.leads || 0;
  const totalConversations = data.totals.conversations || 0;
  const conversionRate = totalConversations > 0
    ? ((totalLeads / totalConversations) * 100).toFixed(1)
    : "0.0";

  doc.setFontSize(11);
  doc.text(`Total Leads: ${totalLeads.toLocaleString()}`, 14, 60);
  doc.text(`Total Conversations: ${totalConversations.toLocaleString()}`, 14, 67);
  doc.text(`Conversion Rate: ${conversionRate}%`, 14, 74);

  doc.setFontSize(14);
  doc.text("Account Breakdown", 14, 90);

  const tableData = (data.accountBreakdown || []).map((account) => {
    const leads = account.leads || 0;
    const conversations = account.conversations || 0;
    const conversion = conversations > 0
      ? ((leads / conversations) * 100).toFixed(1) + "%"
      : "0.0%";
    return [account.businessName || "Unknown", leads.toString(), conversations.toString(), conversion];
  });

  autoTable(doc, {
    startY: 95,
    head: [["Account", "Leads", "Conversations", "Conversion"]],
    body: tableData,
    headStyles: { fillColor: [88, 28, 135] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  return toBuffer(doc);
}

export function renderLeadsPdf(data: LeadsPdfData): Buffer {
  const doc = new jsPDF();

  doc.setFontSize(22);
  doc.setTextColor(88, 28, 135);
  doc.text("Leads Report", 14, 20);

  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Group: ${data.groupName}`, 14, 28);
  doc.text(`Date Range: ${data.dateRangeText}`, 14, 34);
  doc.text(`Generated: ${data.generatedText}`, 14, 40);

  doc.setFillColor(245, 243, 255);
  doc.rect(14, 47, 182, 28, "F");

  doc.setFontSize(9);
  doc.setTextColor(88, 28, 135);
  doc.text("TOTAL UNIQUE LEADS", 24, 56);
  doc.text("TOTAL CONVERSATIONS", 90, 56);
  doc.text("CONVERSION RATE", 158, 56);

  doc.setFontSize(16);
  doc.setTextColor(30, 10, 60);
  const convDisplay = typeof data.totalConversations === "number"
    ? data.totalConversations.toLocaleString()
    : data.totalConversations;
  const rateDisplay = data.conversionRate === "N/A" ? "N/A" : `${data.conversionRate}%`;
  doc.text(data.totalLeads.toLocaleString(), 24, 68);
  doc.text(convDisplay, 90, 68);
  doc.text(rateDisplay, 158, 68);

  doc.setFontSize(12);
  doc.setTextColor(0);
  doc.text("Leads", 14, 86);

  const tableData = data.leads.map((lead) => [
    lead.name || "-",
    lead.phone || "-",
    lead.email || "-",
    lead.account || "-",
    lead.source || "-",
    lead.date || "-",
  ]);

  autoTable(doc, {
    startY: 90,
    head: [["Name", "Phone", "Email", "Account", "Source", "Date"]],
    body: tableData,
    headStyles: { fillColor: [88, 28, 135], fontSize: 9 },
    bodyStyles: { fontSize: 8 },
    alternateRowStyles: { fillColor: [248, 245, 255] },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 28 },
      2: { cellWidth: 38 },
      3: { cellWidth: 32 },
      4: { cellWidth: 32 },
      5: { cellWidth: 24 },
    },
  });

  return toBuffer(doc);
}

/**
 * Group admin Leads report: the leads table with the columns the group chose, in screen order.
 * The summary counts leads only (conversations and conversion rates are in Group Analytics).
 * More than 6 columns turns the page landscape.
 */
export function renderLeadTablePdf(data: LeadTablePdfData): Buffer {
  const headers = data.headers.slice(0, 16);
  const landscape = headers.length > 6;
  const doc = landscape ? new jsPDF({ orientation: "landscape" }) : new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFontSize(22);
  doc.setTextColor(88, 28, 135);
  doc.text("Leads Report", 14, 20);

  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Group: ${data.groupName}`, 14, 28);
  doc.text(`Accounts: ${data.accountText}`, 14, 34);
  doc.text(`Date Range: ${data.dateRangeText}`, 14, 40);
  doc.text(`Generated: ${data.generatedText}`, 14, 46);

  doc.setFillColor(245, 243, 255);
  doc.rect(14, 53, pageWidth - 28, 28, "F");
  doc.setFontSize(9);
  doc.setTextColor(88, 28, 135);
  doc.text("TOTAL LEADS", 24, 62);
  doc.text("UNIQUE LEADS", 24 + (pageWidth - 28) / 3, 62);
  doc.setFontSize(16);
  doc.setTextColor(30, 10, 60);
  doc.text(data.totalLeads.toLocaleString(), 24, 74);
  doc.text(data.uniqueLeads.toLocaleString(), 24 + (pageWidth - 28) / 3, 74);

  doc.setFontSize(12);
  doc.setTextColor(0);
  doc.text(`Leads (${data.rows.length.toLocaleString()} rows)`, 14, 92);
  let tableY = 96;
  if (data.listText) {
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(data.listText, 14, 98);
    tableY = 102;
  }

  autoTable(doc, {
    startY: tableY,
    head: [headers],
    body: data.rows.map((row) => headers.map((_, i) => row[i] || "-")),
    headStyles: { fillColor: [88, 28, 135], fontSize: landscape ? 8 : 9 },
    bodyStyles: { fontSize: landscape ? 7 : 8, overflow: "linebreak" },
    alternateRowStyles: { fillColor: [248, 245, 255] },
  });

  return toBuffer(doc);
}

/** Super admin MIS report: one row per partner, month to date and today (India time). */
export function renderMisPdf(data: {
  periodText: string;
  rows: import("./misReport").MisRow[];
  totals: Omit<import("./misReport").MisRow, "name" | "type" | "accountCount">;
  sentText: (ch: import("./misReport").MisChannel) => string;
}): Buffer {
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.setTextColor(107, 33, 168);
  doc.text("AI Chroney — MIS Report", 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(data.periodText, 14, 25);
  doc.setFontSize(8.5);
  doc.text(
    "Leads include those removed by auto-delete. Sent to LSQ: this month's leads sent to LeadSquared, % of leads of accounts with LeadSquared on that channel. Became leads: website leads ÷ visitors who opened the chat.",
    14, 31, { maxWidth: doc.internal.pageSize.getWidth() - 28 },
  );

  const n = (v: number) => v.toLocaleString("en-IN");
  const head = [
    [
      { content: "Partner", rowSpan: 2 },
      { content: "Type", rowSpan: 2 },
      { content: "Opened chat", colSpan: 2 },
      { content: "Chats", colSpan: 2 },
      { content: "Website leads", colSpan: 3 },
      { content: "WhatsApp leads", colSpan: 3 },
      { content: "Became leads", colSpan: 2 },
    ],
    ["Month", "Today", "Month", "Today", "Month", "Today", "Sent to LSQ", "Month", "Today", "Sent to LSQ", "Month", "Today"],
  ];
  const line = (r: Omit<import("./misReport").MisRow, "name" | "type" | "accountCount">) => [
    n(r.visitors.mtd), n(r.visitors.today), n(r.conversations.mtd), n(r.conversations.today),
    n(r.website.leads.mtd), n(r.website.leads.today), data.sentText(r.website),
    n(r.whatsapp.leads.mtd), n(r.whatsapp.leads.today), data.sentText(r.whatsapp),
    `${r.conversionRate.mtd.toFixed(2)}%`, `${r.conversionRate.today.toFixed(2)}%`,
  ];
  autoTable(doc, {
    startY: 40,
    head: head as any,
    body: data.rows.map(r => [r.name, r.type === "group" ? `Group (${r.accountCount})` : "Account", ...line(r)]),
    foot: [["Total", "", ...line(data.totals)]],
    theme: "grid",
    headStyles: { fillColor: [147, 51, 234], textColor: 255, fontStyle: "bold", halign: "center", fontSize: 8 },
    footStyles: { fillColor: [243, 232, 255], textColor: [55, 15, 100], fontStyle: "bold", halign: "center", fontSize: 8 },
    bodyStyles: { fontSize: 8, halign: "center" },
    columnStyles: { 0: { halign: "left", fontStyle: "bold" } },
    alternateRowStyles: { fillColor: [250, 245, 255] },
    styles: { cellPadding: 2.5 },
  });
  return toBuffer(doc);
}
