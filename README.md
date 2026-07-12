# SafeGuard Backend API 🛡️

A lightweight, high-performance TypeScript Express backend designed to receive, store, and stream GPS safety tracker logs in real-time. It acts as the orchestration and data hub for ESP32 tracking hardware and frontend web/mobile applications.

---

## 🏛️ System Architecture

The SafeGuard backend processes location pings from hardware devices and relays them to client applications. It uses an **in-memory ring buffer** for low-latency retrieval and **Server-Sent Events (SSE)** for real-time streaming, avoiding database read/write overhead for active tracking.

```mermaid
graph TD
    ESP32[ESP32 Hardware Tracker] -->|HTTP POST JSON| Ingest[POST /api/ingest]
    
    subgraph SafeGuard Backend
        Ingest --> Store[(In-Memory Capped Store)]
        Ingest -->|Publish| Stream[GET /api/devices/:id/stream]
        Store --> Latest[GET /api/devices/:id/latest]
        Store --> History[GET /api/devices/:id/history]
    end

    Stream -->|SSE Live Updates| Clients[Web / Mobile Apps]
    Latest -->|HTTP GET| Clients
    History -->|HTTP GET| Clients
```

---

## ⚙️ Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js (TypeScript)
- **Development Tooling:** TypeScript (ES2022 Target), `tsx` (TypeScript Execute for hot-reloading)
- **Middlewares:** CORS (Enabled for cross-origin frontend requests)
- **Storage:** Capped In-Memory Store (Map-based ring buffer)

---

## 📂 Project Structure

```bash
GPS-Safety-Tracker-backend/
├── src/
│   ├── server.ts           # Server initialization, CORS, middleware, and route registration
│   ├── store.ts            # Thread-safe capped in-memory storage manager
│   └── routes/
│       ├── ingest.ts       # POST endpoint for receiving ESP32 tracker payloads
│       ├── devices.ts      # GET endpoints for latest state and breadcrumb history
│       └── stream.ts       # GET endpoint for Server-Sent Events (SSE) real-time streaming
├── package.json            # Scripts and dependency declarations
├── tsconfig.json           # Compiler rules for TypeScript
└── .gitignore              # Git ignored files and directories
```

---

## 🔌 API Reference

### 1. Ingest GPS/WiFi Ping
Accepts a data packet from tracking hardware (e.g., ESP32), formats it, commits it to the in-memory store, and streams it to all connected SSE clients.

- **Endpoint:** `POST /api/ingest`
- **Content-Type:** `application/json`
- **Request Body:**
```json
{
  "device_id": "ESP32-DEV-01",
  "timestamp_ms": 1720807654000,
  "wifi": {
    "status": "connected",
    "ssid": "Home-Network",
    "ip": "192.168.1.105",
    "rssi": -62
  },
  "gps": {
    "locked": true,
    "satellites": 9,
    "location_valid": true,
    "lat": 12.971598,
    "lng": 77.594566
  }
}
```
- **Success Response:** `201 Created`
  ```json
  { "status": "ok" }
  ```
- **Error Response:** `400 Bad Request` (Malformed payload)

---

### 2. Get Latest Device Location
Retrieves the most recent coordinate ping received from a specific device.

- **Endpoint:** `GET /api/devices/:deviceId/latest`
- **Response Example:** `200 OK`
```json
{
  "device_id": "ESP32-DEV-01",
  "received_at": "2026-07-13T00:37:46.000Z",
  "timestamp_ms": 1720807654000,
  "wifi_status": "connected",
  "wifi_ssid": "Home-Network",
  "wifi_ip": "192.168.1.105",
  "wifi_rssi": -62,
  "gps_locked": true,
  "satellites": 9,
  "location_valid": true,
  "lat": 12.971598,
  "lng": 77.594566
}
```
- **Error Response:** `404 Not Found` (No data received for the specified `deviceId`)

---

### 3. Get Device Location History
Retrieves historical breadcrumbs/pings for a device. Useful for path plotting and historical route replay.

- **Endpoint:** `GET /api/devices/:deviceId/history`
- **Query Parameters:**
  - `limit` (optional): Number of historical pings to fetch (default `50`, capped at `500`).
- **Response Example:** `200 OK`
```json
[
  {
    "device_id": "ESP32-DEV-01",
    "received_at": "2026-07-13T00:37:46.000Z",
    "timestamp_ms": 1720807654000,
    ...
  },
  {
    "device_id": "ESP32-DEV-01",
    "received_at": "2026-07-13T00:37:38.000Z",
    "timestamp_ms": 1720807646000,
    ...
  }
]
```

---

### 4. Live Server-Sent Events (SSE) Stream
Establishes a persistent, real-time unidirectional stream pushing location updates to client applications the moment they are ingested.

- **Endpoint:** `GET /api/devices/:deviceId/stream`
- **Headers Sent:**
  - `Content-Type: text/event-stream`
  - `Cache-Control: no-cache`
  - `Connection: keep-alive`
- **Push Event Format:**
```http
data: {"device_id":"ESP32-DEV-01","received_at":"2026-07-13T00:38:00.000Z",...}
```

---

## 💾 Storage Layer (In-Memory Buffer)

The backend utilizes `src/store.ts` for temporary, rapid data retrieval:
- **Structure:** Managed via a JavaScript `Map<string, Ping[]>` where the key is the `device_id`.
- **Capped Capacity:** Limits history to a maximum of **500 pings** per device. 
- **Insertion Strategy:** Prepends new coordinates via `.unshift()`. Once the array exceeds 500 records, the oldest element is removed automatically. This design guarantees constant memory consumption and prevents leaks.

---

## 🚀 Running Locally

### 1. Install Dependencies
Make sure you have Node.js (v18+) installed. Clone the repository, navigate to the backend directory, and install the modules:
```bash
npm install
```

### 2. Start the Development Server
Runs the API in development mode using `tsx` to enable hot-reloading when source files are updated:
```bash
npm run dev
```
The server will start listening on `http://localhost:8000`.

### 3. Build & Start for Production
Compile the TypeScript files to native JavaScript and start the production build:
```bash
npm run build
npm start
```
The compiled output is saved in the `dist/` directory, starting the server from `dist/server.js`.
