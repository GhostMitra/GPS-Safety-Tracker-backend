export interface Ping {
  device_id: string;
  received_at: string;
  timestamp_ms: number;
  wifi_status: string;
  wifi_ssid: string;
  wifi_ip: string;
  wifi_rssi: number;
  gps_locked: boolean;
  satellites: number;
  location_valid: boolean;
  lat: number | null;
  lng: number | null;
}

const MAX_HISTORY_PER_DEVICE = 500;

const store = new Map<string, Ping[]>(); // device_id -> array of pings, newest first

export function addPing(deviceId: string, ping: Ping): void {
  if (!store.has(deviceId)) {
    store.set(deviceId, []);
  }
  const list = store.get(deviceId)!;
  list.unshift(ping); // newest first
  if (list.length > MAX_HISTORY_PER_DEVICE) {
    list.length = MAX_HISTORY_PER_DEVICE;
  }
}

export function getLatest(deviceId: string): Ping | null {
  const list = store.get(deviceId);
  return list && list.length > 0 ? list[0] : null;
}

export function getHistory(deviceId: string, limit: number = 50): Ping[] {
  const list = store.get(deviceId) || [];
  return list.slice(0, limit);
}
