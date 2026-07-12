# SafeGuard GPS Safety Tracker — Comprehensive System Architecture Report

This report provides a unified technical blueprint of the **SafeGuard GPS Safety Tracker** system, covering both the frontend Angular 22 web application and the lightweight TypeScript Express backend API.

---

## 🏛 1. End-to-End System Architecture

The SafeGuard system is designed as a lightweight, real-time safety tracking portal. The backend serves as the single source of truth, receiving coordinates from ESP32 tracker devices and serving them to the Angular web application and Kotlin Android application via REST endpoints and Server-Sent Events (SSE).

### Architectural Interaction Diagram

```mermaid
graph TD
    classDef core fill:#e2f0d9,stroke:#385723,stroke-width:2px;
    classDef feature fill:#dae8fc,stroke:#6c8ebf,stroke-width:2px;
    classDef shared fill:#fff2cc,stroke:#d6b656,stroke-width:2px;
    classDef external fill:#f8cecc,stroke:#b85450,stroke-width:2px;

    ESP32[ESP32 Hardware Tracker] -->|HTTP POST| Ingest[Backend: POST /api/ingest]
    
    subgraph Express Backend API [TypeScript Backend Layer]
        Ingest --> Store[(In-Memory Capped Store)]
        Store --> Latest[Backend: GET /api/devices/:id/latest]
        Store --> History[Backend: GET /api/devices/:id/history]
        Ingest -->|Publish| Stream[Backend: GET /api/devices/:id/stream]
    end

    subgraph Angular Web App [Frontend Web Layer]
        App[App Root Component] --> Layout[App Shell Layout]
        Layout --> DashboardComponent(DashboardComponent):::feature
        Layout --> TrackingComponent(TrackingComponent):::feature
        Layout --> GeofencingComponent(GeofencingComponent):::feature
        Layout --> SOSComponent(SOSComponent):::feature
        
        TrackingComponent --> Leaflet["Leaflet.js Map"]:::external
        GeofencingComponent --> Leaflet
        
        TrackingService(TrackingService):::core -->|HTTP Get / SSE| Latest & History & Stream
        GeofencingService(GeofencingService):::core --> TrackingService
        SOSService(SOSService):::core --> LocalDB["Browser LocalStorage"]:::external
    end
    
    class ESP32,Ingest,Latest,History,Stream external;
```

---

## 💻 2. Frontend Web Application (Angular 22)

The SafeGuard web application is built on **Angular 22** using a **Standalone Component Architecture**. The state layer leverages Angular **Signals** (`signal`, `computed`, and `effect`) to orchestrate state.

### 2.1 Directory Structure
The frontend codebase is organized into a feature-based structure:
```bash
src/
├── app/
│   ├── core/                    # Singleton services, models, and shared utilities
│   │   ├── models/              # System-wide type definitions (device, geofence, contact)
│   │   └── services/            # State-managing services (Signals/RxJS)
│   ├── features/                # High-level feature pages
│   │   ├── dashboard/           # Status metrics and recent logs overview
│   │   ├── tracking/            # Real-time Leaflet tracking map
│   │   ├── geofencing/          # Geofence polygon/circle boundaries management
│   │   └── sos/                 # SOS panic trigger & emergency contacts form
│   ├── layout/                  # Navigation frames and global components
│   │   └── app-shell/           # Global sidebar, mobile header, and alert banners
│   ├── shared/                  # Shared presentational UI elements
│   │   └── ui/                  # Spartan-styled headless primitives (dialogs, cards)
│   ├── app.config.ts            # Global application providers
│   ├── app.routes.ts            # Route configuration
│   └── app.ts                   # Bootstrapping component
├── public/                      # Static assets and icons
└── styles.css                   # Global styles & Tailwind CSS theme mappings
```

### 2.2 Design System & Theme (Maia Aesthetic)
The interface styles leverage **Tailwind CSS v4** via **OKLCH Color Space variables** for premium dark-mode slate tones and mint-emerald accents.

| CSS Variable | HSL/OKLCH Value (Light) | HSL/OKLCH Value (Dark) | Description |
| :--- | :--- | :--- | :--- |
| `--background` | `oklch(0.99 0.005 160)` | `oklch(0.14 0.015 165)` | Soft white-green / Deep organic slate |
| `--foreground` | `oklch(0.20 0.02 165)` | `oklch(0.95 0.01 160)` | High-contrast typography text |
| `--primary` | `oklch(0.58 0.16 160)` | `oklch(0.68 0.15 160)` | Vibrant Emerald Mint |
| `--secondary` | `oklch(0.94 0.015 165)` | `oklch(0.22 0.015 165)` | Soft Pale Sage / Muted slate-sage |
| `--destructive` | `oklch(0.60 0.18 25)` | `oklch(0.55 0.18 25)` | Emergency Alert Red |
| `--radius` | `1rem` | `1rem` | Standard border radius |

### 2.3 Core Services
- **PermissionsService:** Interacts with native browser APIs (`geolocation` and `notifications`) using `navigator.permissions.query` with SSR fallback blocks.
- **TrackingService:** Tracks device signals, location coordinates, and historical trails. Connects to backend HTTP endpoints or the SSE stream.
- **GeofencingService:** Uses the **Haversine formula** to compute physical distances between coordinate points and trigger warnings:
  $$d = 2R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$
- **SOSService:** Persists contacts list to `localStorage` and queries `navigator.geolocation` to broadcast coordinates.

---

## ⚙ 3. Backend API (Node.js + Express + TypeScript)

The backend is built in **TypeScript** using **Express**, designed to be lightweight, stateless, and fast.

### 3.1 Project Layout
```
GPS-Safety-Tracker-backend/
├── src/
│   ├── server.ts           # Express setup, CORS, and route registration
│   ├── store.ts            # Capped in-memory storage manager
│   └── routes/
│       ├── ingest.ts       # POST endpoint for ESP32 tracker payloads
│       ├── devices.ts      # GET endpoints for latest and historical data
│       └── stream.ts       # GET route for Server-Sent Events (SSE) live updates
├── package.json            # Configuration and start/build scripts
├── tsconfig.json           # Compiler rules for TypeScript (ES2022 targets)
└── .gitignore              # Ignored folders (node_modules, dist, logs)
```

### 3.2 Key Backend Components

#### In-Memory Store (`src/store.ts`)
Keeps location pings in a native JavaScript `Map` keyed by `device_id`.
- Employs a ring buffer capped at **500 items** per device to prevent memory exhaustion.
- Prepends new coordinates via `.unshift()`.

#### Location Ingestion (`src/routes/ingest.ts`)
Exposes `POST /api/ingest`.
- Receives JSON payloads sent by the ESP32.
- Translates nested hardware payloads into a flattened, type-safe `Ping` interface and appends to the store.
- Instantly publishes updates to SSE streaming subscribers.

#### Device Data Queries (`src/routes/devices.ts`)
Exposes:
- `GET /api/devices/:deviceId/latest`: Returns the most recent ping details (404s if no data exists).
- `GET /api/devices/:deviceId/history`: Returns the array of coordinate histories (supports `?limit` parameter, capped at `500`).

#### SSE Live Streaming (`src/routes/stream.ts`)
Exposes `GET /api/devices/:deviceId/stream`.
- Holds client connection open using standard `text/event-stream`.
- Eliminates frontend polling overhead by pushing new positions to the web/mobile clients immediately upon arrival.

#### CORS Middleware Support
Configured in `src/server.ts` to allow requests originating from browser port `4200` to be fulfilled without cross-origin policy violations:
```typescript
import cors from "cors";
app.use(cors());
```

---

## 🔗 4. Backend-to-Frontend Connection Model

The backend and frontend connect using the following data flows:

### Data Ingestion and Update Lifecycle

```
[ESP32 Tracker] 
      │
      ▼  (HTTP POST JSON every 5s)
[POST /api/ingest]
      │
      ├─► [Store.ts] (unshifts ping, caps list at 500)
      │
      └─► [stream.ts] (pushes ping payload to active EventSources)
            │
            ▼  (Push update instantly)
      [Angular TrackingService]
            │
            ▼  (Updates Signal)
      [selectedDevicePing.set(ping)]
            │
            ▼  (Reactive Signal propagation)
      [Leaflet Map Layer updates / Geofence breach check triggers]
```

---

## 🚀 5. Development & Execution Setup

### Backend Execution
1. Install compiler and middleware modules:
   ```bash
   npm install
   ```
2. Run hot-reloading development server:
   ```bash
   npm run dev
   ```
   The backend API will run on `http://localhost:8000`.

### Frontend Web Execution
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start local hot-reloading web server:
   ```bash
   npm run start
   ```
   Open `http://localhost:4200` in the browser.
