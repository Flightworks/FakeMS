# Fake MS

Fake MS is a touch-first moving map and mission recorder for SIGMA. The primary controls are the **NAV** and **Mission** Permanent Widgets (PWs). The menu on the left opens the Quick Access Keys (QAKs). Hold the map or tap a waypoint for the contextual Pie Menu.

## Use device location

Serve the app over trusted HTTPS or localhost. Allow location access in the browser. The standard build starts in **REAL**. Select **NAV → REAL** in Bootstrap. The browser supplies estimates from the device, which may use GPS, Wi-Fi or other sources.

- **STAB** switches between H/C and GND. Pan to hold the map on the ground, then tap the recenter control or the edge arrow to follow your position again. The compass switches between north up and heading up. Course is derived from movement when available.
- **Mission → Start mission** records a trail while the page is active. Mark a position, pause or resume, then choose **Finish → Save GPX** before closing or reloading. The track is held in memory. Waypoints persist in browser storage.
- The display shows accuracy and age. An amber last fix suspends live actions until a new position arrives. Treat this prototype as an aid for experimentation. It is unsuitable for safety-critical navigation.

OpenStreetMap street requests reveal the viewed area to the tile service. Use **Quick Access → MAP** in either mode to toggle **STREETS** and select **NIGHT**, **SLATE** or **DAY**. The local overview uses Natural Earth and IGN Admin Express COG 2018 for the French Mediterranean coast and Corsica. A complete first load of the production app installs the offline files. The overview lacks street-level detail. Recordings stay local. See the [exchange settings](docs/04-configuration.md) before sharing a device location or starting a simulation near your current position.

## Run locally

Use Node.js 22.12 or later. No API key is required.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

Open the printed URL at `/FakeMS/`. Use `?nav=sim` for simulation without requesting device location. Use `?nav=real` to open either build in REAL. A phone connecting to another machine needs trusted HTTPS.

## SIGMA Bootstrap

Build with `npm run build -- --mode bootstrap`. Bootstrap opens in **SIM** and runs the synthetic exercise with the bundled map and streets off by default. Local synthetic waypoint updates can be shared with a configured peer.

For the optional rehearsal, open **Quick Access → ROUTES → Use sample route → Rehearse**. The three-stop circuit takes about 44 seconds at 30×. To choose your own points use **WPT → ADD TO ROUTE** on the map. Drag the grip on a row to reorder stops. Bases and tracks use their position at the time of addition. Route order and playback stay local.

## Real AIS traffic (experimental)

The **AIS FILE** button in the top bar loads a local `.nmea` file (`!AIVDM` sentences, types 1/2/3 and 5) and displays the vessels as local `SurfaceTrack`s, controlled by the existing **AIS** toggle. An anonymous WebSocket feed (`wss://ais.openwaters.io/v1/stream`, no API key) can also be consumed through the `?ais=` URL option.

- Vessels appear on the map with their name (when a type 5 sentence provides it) or their MMSI, and expire 120 s after their last update.
- These tracks stay **local to FakeMS**: they are never rebroadcast on the UCI bus (UCI contract locked to `Mode: ["SIMULATION"]`, out of scope).
- No credential lives in the repository. A provider key would go in the URL, never in the code.
- The versioned fixture `public/samples/ais-demo.nmea` is fictional; a real `.nmea` loaded by the user stays on their map, locally only.

[Interface guide](docs/03-interface-guide.md) · [Device settings](docs/04-configuration.md) · [Scratchpad](docs/05-scratchpad-guide.md) · [Build, tests and exchange](docs/06-sigma-sdk.md)

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Framework** | [React 19](https://react.dev/) | Component architecture and state management. |
| **Build Tool** | [Vite 6](https://vitejs.dev/) | Lightning-fast development and optimized production builds. |
| **Mapping** | [Leaflet](https://leafletjs.com/) | Tactical moving map engine. |
| **Animation** | [Framer Motion](https://www.framer.com/motion/) | Smooth UI transitions and radial gesture handling. |
| **Math** | [mathjs](https://mathjs.org/) | Robust command-bar calculations and unit conversions. |
| **Styles** | [Tailwind CSS](https://tailwindcss.com/) | Modern, responsive utility styling. |
| **Icons** | [Lucide](https://lucide.dev/) | Clean, vector-based aviation symbology. |

## Hosted deployments

The existing [GitHub Pages release](https://flightworks.github.io/FakeMS/) and its deployment workflow are independent and remain supported. An additional downstream SIGMA integration deployment builds FakeMS in Bootstrap mode from its main revision, alongside the peer application. The merging agent requests a rebuild through the central integration workflow after a main merge; no deployment credential or automated publication trigger is needed in this public repository. Pull requests do not publish to the downstream host. Keep GitHub Pages as a fallback until the downstream hosting is validated.
