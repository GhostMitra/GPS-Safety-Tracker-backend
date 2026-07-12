import { Router, Request, Response } from "express";
import { addPing, Ping } from "../store";
import { publish } from "./stream";

const router = Router();

interface WifiPayload {
  status?: string;
  ssid?: string;
  ip?: string;
  rssi?: number;
}

interface GpsPayload {
  locked?: boolean;
  satellites?: number;
  location_valid?: boolean;
  lat?: number;
  lng?: number;
}

interface IngestRequestBody {
  device_id?: string;
  timestamp_ms?: number;
  wifi?: WifiPayload;
  gps?: GpsPayload;
}

router.post("/ingest", (req: Request<{}, {}, IngestRequestBody>, res: Response) => {
  const body = req.body;

  if (!body.device_id || !body.gps || !body.wifi) {
    return res.status(400).json({ error: "Malformed payload" });
  }

  const ping: Ping = {
    device_id: body.device_id,
    received_at: new Date().toISOString(),
    timestamp_ms: body.timestamp_ms ?? 0,
    wifi_status: body.wifi.status ?? "unknown",
    wifi_ssid: body.wifi.ssid ?? "",
    wifi_ip: body.wifi.ip ?? "",
    wifi_rssi: body.wifi.rssi ?? 0,
    gps_locked: body.gps.locked ?? false,
    satellites: body.gps.satellites ?? 0,
    location_valid: body.gps.location_valid ?? false,
    lat: body.gps.lat ?? null,
    lng: body.gps.lng ?? null,
  };

  addPing(ping.device_id, ping);
  publish(ping.device_id, ping);

  res.status(201).json({ status: "ok" });
});

export default router;
