# SafeGuard GPS Safety Tracker — Backend-to-Frontend Connection Guide

This guide details how to connect the TypeScript Express backend with the Angular 22 web application.

---

## 🏛 1. Core API Endpoints

The backend exposes the following endpoints for the frontend to consume (running on `http://localhost:8000` in development):

| Endpoint | Method | Response Payload | Description |
| :--- | :--- | :--- | :--- |
| `/api/devices/:deviceId/latest` | `GET` | `Ping` object | Returns the most recent location coordinates and connection health. |
| `/api/devices/:deviceId/history` | `GET` | `Ping[]` array | Returns the historical tracking breadcrumbs. |
| `/api/devices/:deviceId/stream` | `GET` | `EventSource` stream | Real-time Server-Sent Events (SSE) channel for live updates. |

---

## 🛡 2. Enabling Backend CORS
To allow browsers to request API data from your frontend origin (e.g. `http://localhost:4200`), the backend uses the `cors` middleware.

We have already configured this in `src/server.ts`:
```typescript
import cors from "cors";

const app = express();
app.use(cors()); // Permits requests from all origins (suitable for dev/MVP)
app.use(express.json());
```

---

## 💻 3. Frontend (Angular 22) Integration Steps

### Step 3.1: Enable HttpClient
Provide Angular's `HttpClient` in the global application configuration:

**File: `src/app/app.config.ts`**
```typescript
import { provideHttpClient } from '@angular/common/http';
import { ApplicationConfig } from '@angular/core';

export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(),
    // ... other providers
  ]
};
```

---

### Step 3.2: Option A — HTTP Polling Pattern
Periodically requests the latest location using an RxJS `timer` and writes the state to an Angular Signal.

**File: `src/app/core/services/tracking.service.ts`**
```typescript
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { timer, switchMap, Subscription } from 'rxjs';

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

@Injectable({
  providedIn: 'root'
})
export class TrackingService {
  private http = inject(HttpClient);
  private apiUrl = 'http://localhost:8000/api'; // Change to production URL when deployed

  // Reactive state signals for UI components
  selectedDevicePing = signal<Ping | null>(null);
  pingHistory = signal<Ping[]>([]);
  
  private pollingSub?: Subscription;

  /**
   * Start polling coordinates for a device at a fixed interval
   */
  startPolling(deviceId: string, intervalMs = 8000) {
    this.stopPolling();
    
    this.pollingSub = timer(0, intervalMs).pipe(
      switchMap(() => this.http.get<Ping>(`${this.apiUrl}/devices/${deviceId}/latest`))
    ).subscribe({
      next: (ping) => {
        this.selectedDevicePing.set(ping);
        this.fetchHistory(deviceId);
      },
      error: (err) => console.error('Error fetching latest coordinates:', err)
    });
  }

  /**
   * Fetch the list of historical coordinate points
   */
  fetchHistory(deviceId: string) {
    this.http.get<Ping[]>(`${this.apiUrl}/devices/${deviceId}/history`).subscribe({
      next: (history) => this.pingHistory.set(history),
      error: (err) => console.error('Error fetching ping history:', err)
    });
  }

  /**
   * Cancel the active polling subscription
   */
  stopPolling() {
    this.pollingSub?.unsubscribe();
  }
}
```

---

### Step 3.3: Option B — Real-Time SSE Stream Pattern
Leverages the `/stream` endpoint to receive live tracking coordinates instantly without polling requests.

**File: `src/app/core/services/tracking.service.ts`**
```typescript
import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class TrackingService {
  private apiUrl = 'http://localhost:8000/api';
  selectedDevicePing = signal<any | null>(null);
  
  private eventSource?: EventSource;

  /**
   * Connect to the Server-Sent Events stream for instant updates
   */
  connectToStream(deviceId: string) {
    this.disconnectFromStream();
    
    this.eventSource = new EventSource(`${this.apiUrl}/devices/${deviceId}/stream`);
    
    this.eventSource.onmessage = (event) => {
      const ping = JSON.parse(event.data);
      this.selectedDevicePing.set(ping);
    };

    this.eventSource.onerror = (err) => {
      console.error('SSE Stream error, closing connection:', err);
      this.eventSource?.close();
    };
  }

  /**
   * Close the active stream connection
   */
  disconnectFromStream() {
    this.eventSource?.close();
  }
}
```
