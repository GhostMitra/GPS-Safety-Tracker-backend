# SafeGuard GPS Safety Tracker — Frontend Technical Documentation

This document provides a detailed technical architecture and implementation specification of the **SafeGuard GPS Safety Tracker** frontend application. It explains the design system, reactive state layer, database/local persistence structures, services, UI primitives, and component logic.

---

## 🏛 1. Core Architecture & Reactivity Paradigm

The SafeGuard web application is engineered on **Angular 22** utilizing a modern **Standalone Component Architecture**. 

### 1.1 Reactive State Flow (Angular Signals)
Rather than conventional RxJS store patterns or mutable component properties, state propagation is designed around fine-grained reactivity using **Angular Signals** (`signal`, `computed`, and `effect`). This aligns the web client's architecture with mobile implementations (such as Android `StateFlow` structures).

```mermaid
graph TD
    subgraph State Layer [Services / Signals State]
        RawState[_stateName: WritableSignal] --> ComputedState[stateName: Signal computed]
    end
    subgraph UI Layer [Components / Views]
        ComputedState --> |Read-Only Subscription| View[Component Template / HTML]
        View --> |Action Trigger| ServiceMethod[Service State Modification]
        ServiceMethod --> |Update / Set| RawState
    end
    subgraph Effects Layer [Side Effects]
        RawState --> |Trigger| AngularEffect[effect / Reaction]
        AngularEffect --> |Compute / Log| LocalStorage[localStorage / Local DB]
    end
```

- **Writable Signals (`_privateSignal`)**: Encapsulates raw state data within services, blocking direct write access from exterior components.
- **Computed Signals (`publicSignal`)**: Exposes read-only, automatically-cached derived states.
- **Effects (`effect()`)**: Performs declarative side-effects, such as logging status changes or executing spatial queries when tracking coordinates or boundaries change.

### 1.2 PWA & Offline Support
The application registers an Angular Service Worker (`ngsw-worker.js`) within `src/app/app.config.ts` using:
- **Strategy**: `registerWhenStable:30000` (registers once the app stabilizes or after a 30-second timeout).
- **Service Worker Configuration**: Defined in `ngsw-config.json` to cache app assets and Leaflet map tile configurations for offline usability.

---

## 🎨 2. Design System & Theming (Maia Aesthetic)

The application is styled with **Tailwind CSS v4** mapping custom design tokens. It implements the custom **Maia Aesthetic**—a theme featuring curved panels (`--radius: 1rem`), smooth transitions, and high-contrast styling tailored for readability in field tracking environments.

### 2.1 Color Mappings (OKLCH Color Space)
To facilitate seamless theme transitions and premium aesthetics, variables are defined in the modern **OKLCH** color space within `src/styles.css` for both light and dark themes:

| Tailwind Theme Variable | OKLCH Value (Light Mode) | OKLCH Value (Dark Mode) | Purpose |
| :--- | :--- | :--- | :--- |
| `background` | `oklch(0.99 0.005 160)` | `oklch(0.14 0.015 165)` | Outer background canvas |
| `foreground` | `oklch(0.20 0.02 165)` | `oklch(0.95 0.01 160)` | Primary readable typography |
| `card` | `oklch(1 0 0)` | `oklch(0.17 0.015 165)` | Surface blocks & floating modals |
| `primary` | `oklch(0.58 0.16 160)` | `oklch(0.68 0.15 160)` | Vibrant Emerald Mint (branding) |
| `secondary` | `oklch(0.94 0.015 165)` | `oklch(0.22 0.015 165)` | Soft sage green for inactive bars |
| `destructive` | `oklch(0.60 0.18 25)` | `oklch(0.55 0.18 25)` | Intense Red for emergency indicators |
| `border` | `oklch(0.88 0.01 165)` | `oklch(0.25 0.015 165)` | Subtle dividers and inputs outlines |

---

## 💾 3. Core Data Models

The system architecture utilizes strictly typed interfaces in `src/app/core/models/` to represent core entities:

### 3.1 Device (`device.model.ts`)
Represents a monitored tracking device (e.g., watch, pet collar, vehicle tracker, phone).
```typescript
export interface Device {
  id: string;
  name: string;
  type: 'watch' | 'collar' | 'tracker' | 'phone';
  status: 'online' | 'offline' | 'battery-low';
  battery: number;
  latitude: number;
  longitude: number;
  speed: number;            // Monitored speed in km/h
  lastActive: Date;
  avatar: string;
  signalStrength: number;   // Calculated bar strength (0 to 5)
}
```

### 3.2 Geofence (`geofence.model.ts`)
Defines circular boundary limits configured to monitor device breaches.
```typescript
export interface Geofence {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius: number;           // Safety boundary radius in meters
  isActive: boolean;
  status: 'safe' | 'breached';
}
```

### 3.3 SOS Contact (`sos-contact.model.ts`)
Details a priority-sorted contact recipient that receives notification broadcasts when SOS protocols are triggered.
```typescript
export interface SOSContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email: string;
  isAlertEnabled: boolean;
  priority: number;         // Prioritized order (e.g., 1 is first)
}
```

---

## ⚙ 4. Core Services & State Management

All state synchronization is delegated to singleton services instantiated in the root.

```
src/app/core/services/
├── permissions.service.ts
├── tracking.service.ts
├── geofencing.service.ts
└── sos.service.ts
```

### 4.1 Permissions Service ([permissions.service.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/core/services/permissions.service.ts))
Exposes computed indicators for permission states (`geolocationPermission` and `notificationsPermission`), allowing components to dynamically show prompt prompts.
- **SSR Safety**: Checks `typeof window !== 'undefined'` and `typeof navigator !== 'undefined'` before accessing native browser objects to prevent Server-Side Rendering exceptions.
- **Dynamic Updates**: Queries `navigator.permissions.query({ name: 'geolocation' })` and assigns an event listener (`onchange`) to the status reference. This triggers updates automatically if the user changes settings via browser panels.

### 4.2 Tracking Service ([tracking.service.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/core/services/tracking.service.ts))
Orchestrates real-time syncing of device positions. It connects to the Express TypeScript backend via `http://localhost:8000/api` using a dual-delivery model:

#### Dual-Mode Connection Flow
```
        [connectToDeviceBackend]
                   │
         ┌─────────┴─────────┐
         ▼                   ▼
    1. HTTP GET         2. EventSource
 (Latest + History)     (Real-time SSE)
                             │
                             ├──────► Connected (Receive coordinates instantly)
                             │
                             ▼ (OnError / Failed connection)
                        3. HTTP Fallback Polling
                           (Query every 8 seconds)
```

1. **Initial Hydration**: Requests the latest ping (`/devices/:id/latest`) and coordinate history (`/devices/:id/history`) on device selection.
2. **Server-Sent Events (SSE)**: Initializes an `EventSource` listening to `/devices/:id/stream`. New coordinates are pushed to the client instantly.
3. **HTTP Fallback Polling**: If SSE triggers an `onerror` or fails, the service closes the socket and initiates a fallback `interval(8000)` polling loop to fetch coordinates periodically.
4. **Signal Mapping**:
   - Maps backend `Ping` fields to local `Device` properties.
   - Maps WiFi RSSI values to a 5-bar cell signal:
     $$\text{RSSI} \ge -55\text{ dBm} \rightarrow 5 \text{ bars},\quad \ge -67 \rightarrow 4,\quad \ge -75 \rightarrow 3,\quad \ge -85 \rightarrow 2,\quad \ge -95 \rightarrow 1,\quad \text{else } 0$$
   - Appends incoming coordinates to the selected device's history array, capping the list at the last 50 coordinates to limit memory footprint.

### 4.3 Geofencing Service ([geofencing.service.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/core/services/geofencing.service.ts))
Computes device entry/exit breaches dynamically inside an Angular state `effect()`.
- **The Haversine Calculation**: For each active geofence and online device, the service calculates coordinates distance ($d$) using the Haversine formula:
  $$d = 2R \cdot \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$
  Where Earth's radius $R = 6,371,000\text{ meters}$, and latitudes/longitudes are converted to radians.
- **Log Management**: If a device's distance exceeds the geofence radius, a breach event log is stored. If it moves within bounds, a green entry log is generated.
- **State Change Detection**: The service maintains a mapping of device states (`Map<string, Set<string>>`) to verify if a status actually changed, preventing redundant log insertions.

### 4.4 SOS Service ([sos.service.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/core/services/sos.service.ts))
Triggers client-wide emergency overrides.
- **State Properties**: `sosActive` (boolean) and `sosCoordinates` (tuple coordinate).
- **Trigger Logic**: Requests high-accuracy coordinates using the browser's Geolocation API (`navigator.geolocation.getCurrentPosition`) with a 5-second timeout. If coordinates are unavailable, it defaults to preconfigured safety coordinates.
- **Local Persistence**: Stores configuration changes to `localStorage` under `emergency_contacts` as JSON lists. It reads and parses them on initialization, sorting contacts ascendingly by `priority`.

---

## 🧩 5. Shared UI Component Library (Spartan UI Style)

Located in `src/app/shared/ui/`, these components serve as reusable UI primitives. They isolate visual presentation details from application-specific business logic.

### 5.1 Button Directive ([button.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/shared/ui/button.ts))
Defines a custom directive element selector `[hlmBtn]` that uses `clsx` to assemble CSS classes based on input properties:
- **Variants**: `default` (emerald mint), `destructive` (warning red), `outline` (bordered card), `secondary`, `ghost`, and `link`.
- **Sizes**: `default` (height 11, padding 6), `sm`, `lg`, and `icon`.
- **Micro-Interactions**: Features CSS styling hooks such as `active:scale-[0.98]` to provide visual feedback on click.

### 5.2 Card Directive ([card.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/shared/ui/card.ts))
Implements a series of structural card components:
- `hlmCard`, `hlmCardHeader`, `hlmCardTitle`, `hlmCardDescription`, `hlmCardContent`, and `hlmCardFooter`.
- Applies the classes `transition-all duration-300 hover:shadow-md` to provide subtle card elevation states.

### 5.3 Slider Component ([slider.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/shared/ui/slider.ts))
Wraps an HTML5 range input.
- Emits changes to numerical coordinates boundaries via the `@Output() valueChange` emitter.
- Employs vendor-specific pseudo-classes (`::-webkit-slider-thumb`) to apply the primary theme color. It includes a transition rule that scales the thumb to `scale(1.15)` during click and drag operations.

### 5.4 Dialog Component ([dialog.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/shared/ui/dialog.ts))
Implements a modal dialog popup:
- Uses a background backdrop wrapper with a blur filter (`backdrop-blur-sm`).
- Binds a `@HostListener('document:keydown.escape')` listener to close the modal when the Escape key is pressed.
- Closes the dialog automatically on outside clicks if `closeOnOutsideClick` is enabled.

---

## 🖥 6. Feature Views & Component Implementations

```
src/app/features/
├── dashboard/
│   └── dashboard.component.ts
├── geofencing/
│   └── geofencing.component.ts
├── sos/
│   └── sos.component.ts
└── tracking/
    └── tracking.component.ts
```

### 6.1 Dashboard Component ([dashboard.component.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/features/dashboard/dashboard.component.ts))
Acts as the central control summary:
- **Reactive Overview Metrics**: Uses Computed Signals to display the number of active geofences, online devices, and active breaches.
- **Dynamic Battery indicators**: Draws battery outlines where color properties transition based on current charge:
  - Green: $\ge 50\%$
  - Orange: $20\% \text{ to } 50\%$
  - Red: $< 20\%$
- **Activity Log Feed**: Connects directly to the `GeofencingService` logs computed array, displaying event cards colored green (entry) or red (exit).

### 6.2 Tracking Component ([tracking.component.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/features/tracking/tracking.component.ts))
Implements the real-time visualization layer using **Leaflet.js** and OpenStreetMap tiles:
- **Marker Overlays**: Renders custom HTML markers for each device. Features an animated pulsing radar circle (`animate-ping`) beneath the device icon.
- **History Trails**: Draws dashed polylines (`L.polyline`) with a dash configuration (`dashArray: '5, 8'`) to trace historical paths.
- **Reactive Pan-to-Focus**: An Angular state `effect` monitors the selected device ID. When a device is selected, the map automatically centers on its coordinates using `map.panTo([lat, lng])`.
- **Lifecycle Safety**: Destroys the map instance (`map.remove()`) in `ngOnDestroy` to prevent memory leaks.

### 6.3 Geofencing Boundary Editor ([geofencing.component.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/features/geofencing/geofencing.component.ts))
Enables visual geofence configuration:
- **Click-to-Place**: Listens for click events on the Leaflet instance, creating a draggable marker (`draggable: true`) representing the center of the geofence.
- **Dynamic Radius Circle**: Renders a dashed circle overlay (`L.circle`) on the map that dynamically resizes as the user adjusts the `hlm-slider` component.
- **Draggable Updates**: Listens to the marker's `drag` events to update the geofence center coordinates in real time.
- **Status Feed**: Displays configured boundaries with green (safe) or red (breached) indicators.

### 6.4 SOS Panel Component ([sos.component.ts](file:///c:/Users/debarghaya/Projects/GPS-Safety-Tracker-website/src/app/features/sos/sos.component.ts))
Coordinates emergency operations:
- **Emergency Panic Trigger**: A prominent, pulsing red button. When activated, it starts location broadcasts and displays a system-wide alert banner.
- **Contact Management Form**: Implements a form to add emergency contacts, enforcing fields validation before submission.
- **Native Contacts Import**: Uses the web-native Contacts Picker API (`navigator.contacts.select`) to import emergency contacts from compatible mobile browsers.
- **Fallback Picker Modal**: If the native API is unsupported, the component opens a fallback dialog with mock contact templates.

---

## 🔌 7. Native Browser APIs & System Integrations

To ensure system compatibility and maintain feature parity with mobile apps, the web application integrates native browser APIs with fallback mechanisms:

### 7.1 Web Geolocation API
Used to retrieve coordinates during an SOS broadcast:
- **High Accuracy Mode**: Calls `navigator.geolocation.getCurrentPosition` with `enableHighAccuracy: true` and a `5000ms` timeout.
- **Fallback**: Fallback coordinates are used if permissions are denied or if the browser environment lacks support.

### 7.2 Web Contacts Picker API
Integrates with the mobile operating system's address book:
- **API Check**: Verifies `'contacts' in navigator` and `'select' in navigator.contacts`.
- **Query Definition**: Requests `'name'`, `'email'`, and `'tel'` fields.
- **Desktop Fallback**: Automatically falls back to a custom picker modal on desktop browsers or incompatible platforms.

### 7.3 Web Notifications API
Displays system-wide notifications for geofence breaches or SOS alerts:
- **Permission Check**: Uses `Notification.permission` to verify authorization.
- **Request Prompt**: Calls `Notification.requestPermission()` to request user authorization.

---

## 🚀 8. Development & Build Specifications

### 8.1 Prerequisites
- **Node.js**: `v18.x` or higher
- **Angular CLI**: `v18` workspace setup

### 8.2 Installation
Install dependencies:
```bash
npm install
```

### 8.3 Dev Server
Start a hot-reloading development server:
```bash
npm run start
# or
ng serve
```
Open [http://localhost:4200/](http://localhost:4200/) in your browser.

### 8.4 Production Build
Generate production-ready assets in the `dist/` directory:
```bash
npm run build
# or
ng build
```

### 8.5 Test Runner (Vitest)
Unit tests are executed using **Vitest** for fast compilation and test runs:
```bash
npm run test
# or
ng test
```
