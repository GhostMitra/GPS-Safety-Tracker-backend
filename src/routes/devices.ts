import { Router, Request, Response } from "express";
import { getLatest, getHistory } from "../store";

const router = Router();

router.get("/:deviceId/latest", (req: Request<{ deviceId: string }>, res: Response) => {
  const ping = getLatest(req.params.deviceId);
  if (!ping) {
    return res.status(404).json({ error: "No data for device" });
  }
  res.json(ping);
});

router.get(
  "/:deviceId/history",
  (
    req: Request<{ deviceId: string }, {}, {}, { limit?: string }>,
    res: Response
  ) => {
    const limit = Math.min(parseInt(req.query.limit ?? "50", 10), 500);
    res.json(getHistory(req.params.deviceId, limit));
  }
);

export default router;
