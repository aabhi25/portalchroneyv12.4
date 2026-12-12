/**
 * Journey tune-up on the WhatsApp journey page: see what would change, apply it, undo it.
 * Changes this account's own journey and document type settings only.
 */
import { Router, type Request, type Response } from "express";
import { requireAuth, requireBusinessAccount } from "../auth";
import { applyTuneUp, getTuneUpState, TuneUpError, undoTuneUp } from "../services/journeyTuneUp";
import { recordAuditEventSafely } from "../services/auditService";

const router = Router();
router.use("/api/whatsapp/flows/:flowId/tune-up", requireAuth, requireBusinessAccount);

function handle(fn: (req: Request, businessAccountId: string, flowId: string) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    const user = (req as any).user;
    const businessAccountId = user?.activeBusinessAccountId || user?.businessAccountId;
    if (!businessAccountId) return res.status(400).json({ error: "No active business account" });
    try {
      res.json(await fn(req, businessAccountId, req.params.flowId));
    } catch (err: any) {
      if (err instanceof TuneUpError) return res.status(err.status).json({ error: err.message });
      console.error("[Journey tune-up] Error:", err?.message || err);
      res.status(500).json({ error: "Something went wrong — please try again" });
    }
  };
}

router.get("/api/whatsapp/flows/:flowId/tune-up", handle((_req, id, flowId) => getTuneUpState(id, flowId)));

router.post("/api/whatsapp/flows/:flowId/tune-up/apply", handle(async (req, id, flowId) => {
  const user = (req as any).user;
  const result = await applyTuneUp(id, flowId, user?.username || null);
  await recordAuditEventSafely(req, {
    action: "journey.tune_up.apply", resourceType: "whatsapp_flow", resourceId: flowId, outcome: "success",
    businessAccountId: id, metadata: { changes: result.applied.map(c => c.id) },
  });
  return result;
}));

router.post("/api/whatsapp/flows/:flowId/tune-up/undo", handle(async (req, id, flowId) => {
  const result = await undoTuneUp(id, flowId);
  await recordAuditEventSafely(req, {
    action: "journey.tune_up.undo", resourceType: "whatsapp_flow", resourceId: flowId, outcome: "success",
    businessAccountId: id, metadata: { changes: result.undone.map(c => c.id) },
  });
  return result;
}));

export default router;
