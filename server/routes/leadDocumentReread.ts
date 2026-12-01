// "Re-read documents" on a WhatsApp lead (Leads list): start a background read of the lead's
// stored document photos, check on it, then fill the empty lead fields it found. The CRM send
// afterwards is the existing POST /api/custom-crm/sync-lead/:leadId.
import { Router, type Request, type Response, type NextFunction } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { businessAccounts } from "@shared/schema";
import { requireAuth } from "../auth";
import { startReread, getReread, applyReread } from "../services/leadDocumentReread";

const router = Router();

async function requireWhatsappAccount(req: Request, res: Response, next: NextFunction) {
  const user = (req as any).user;
  const businessAccountId: string | null = user?.activeBusinessAccountId || user?.businessAccountId || null;
  if (!businessAccountId) return res.status(400).json({ error: "No active business account" });
  const [acct] = await db
    .select({ whatsappEnabled: businessAccounts.whatsappEnabled })
    .from(businessAccounts)
    .where(eq(businessAccounts.id, businessAccountId));
  if (!acct || acct.whatsappEnabled !== "true") {
    return res.status(403).json({ error: "WhatsApp is not enabled for this business account" });
  }
  (req as any).businessAccountId = businessAccountId;
  next();
}

const jobView = (job: ReturnType<typeof getReread>) =>
  !job ? { status: "none" }
    : job.status === "done" ? { status: "done", preview: job.preview }
    : job.status === "failed" ? { status: "failed", error: job.error }
    : { status: "running" };

router.post("/api/whatsapp/leads/:leadId/reread-documents", requireAuth, requireWhatsappAccount, (req: Request, res: Response) => {
  const job = startReread((req as any).businessAccountId, String(req.params.leadId));
  res.json(jobView(job));
});

router.get("/api/whatsapp/leads/:leadId/reread-documents", requireAuth, requireWhatsappAccount, (req: Request, res: Response) => {
  res.json(jobView(getReread((req as any).businessAccountId, String(req.params.leadId))));
});

router.post("/api/whatsapp/leads/:leadId/reread-documents/apply", requireAuth, requireWhatsappAccount, async (req: Request, res: Response) => {
  try {
    const result = await applyReread((req as any).businessAccountId, String(req.params.leadId));
    res.json(result);
  } catch (err: any) {
    const message = err?.message || "Couldn't fill the lead";
    res.status(message === "Lead not found" ? 404 : 409).json({ error: message });
  }
});

export default router;
