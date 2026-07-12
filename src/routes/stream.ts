import { Router, Response } from "express";
import { Ping } from "../store";

const router = Router();
const subscribers = new Map<string, Set<Response>>(); // device_id -> Set of res objects

router.get("/:deviceId/stream", (req, res) => {
  const { deviceId } = req.params;
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive"
  });
  res.flushHeaders();

  if (!subscribers.has(deviceId)) {
    subscribers.set(deviceId, new Set<Response>());
  }
  subscribers.get(deviceId)!.add(res);

  req.on("close", () => {
    const list = subscribers.get(deviceId);
    if (list) {
      list.delete(res);
      if (list.size === 0) {
        subscribers.delete(deviceId);
      }
    }
  });
});

// call this from the ingest route right after addPing(...)
export function publish(deviceId: string, ping: Ping): void {
  const list = subscribers.get(deviceId);
  if (list) {
    for (const res of list) {
      res.write(`data: ${JSON.stringify(ping)}\n\n`);
    }
  }
}

export { router };
