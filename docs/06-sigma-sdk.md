# SIGMA SDK adoption

The FakeMS interface determines the behavior of the shared stabilized map, pie menu, compact controls and scratchpad palette introduced in this adoption. FakeMS supplies its layout, basemap, symbols, command registry, simulation, labels and action callbacks.

## Build and verify

Run `npm ci`, `npm test`, `npm exec -- tsc --noEmit` and `npm run build`. The lockfile checks the integrity of the versioned npm archives in `vendor/sigma`. An independent build needs these archives and the normal npm dependencies. Provision the npm cache before disconnecting and use `npm ci --offline` for a disconnected reinstall.

Serve a production build of the pinned reference `5d528c2989f95e982309001dbff3d5ffd127280e` at a separate local URL. Run the browser checks against the rebuilt adoption branch with Chromium:

```sh
FAKEMS_BASELINE_URL=http://127.0.0.1:4183/FakeMS/ npm run test:browser
```

The comparison uses desktop and emulated touch with external requests blocked. It checks map orientation and recovery, menu timing and release, keyboard and swipe, desktop drag and local recall. It also compares the settled compass icon and scratchpad screenshots on a common background. Set `SIGMA_CHROMIUM` if using system Chromium. The OMS browser test also runs independently of the baseline.

## Disconnected Bootstrap build

Run `npm run build -- --mode bootstrap` and serve the result at `/FakeMS/` on localhost or trusted HTTPS. SIM uses a bundled global Natural Earth overview. The prebuilt `components/earth.bin` contains generalized land, urban areas, roads, lakes, rivers and populated places. To regenerate it, run `python3 build/atlas.py <directory>` with Python GDAL and the six corresponding public-domain [Natural Earth 10m shapefiles](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2) together in that directory. Add [departements.geojson](https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements.geojson) from Grégoire David’s france-geojson, IGN Admin Express COG 2018 under Licence Ouverte. SHA256 is `6f551c26ebe6a02ebbab47ca4309b03a8a6c5b24d454713a00d921210c105279`. Its coastal departments refine the coastline around Mediterranean France and Corsica. The atlas includes extra exercise-area labels.

REAL uses browser geolocation and can request [OpenStreetMap](https://www.openstreetmap.org/copyright) tiles. Tile caching follows browser HTTP policy. The bundled atlas is the offline fallback. The paired build receives synthetic data in both modes. Only SIM publishes synthetic plots and waypoints. The optional REAL display uses a separate same-origin browser channel with no persistence. Recordings never enter either transport. Changing modes remounts the map with separate stores.

The paired display uses the SDK plot bus at 2 Hz with a 4.5 second expiry. The ID convention `sensors/{classification}/{serial}/{uuid}` carries an exercise classification within these two apps. The SDK wire contracts are unchanged.

Open the application once and let its service worker finish installing before disconnecting. The worker precaches the versioned build and the local installation icons. The manifest ID, start URL and worker scope follow the application's path. Build with `--base /another-prefix/` if the exercise requires a different path. FakeMS clears old shell caches and the legacy tile cache for its own path.

The offline Chromium browser check uses a clean context with a sibling cache and external requests blocked. It checks installation metadata, scope, disconnected reload, the atlas rendering and persistence of a waypoint created offline.

The base archive set comes from the accepted SIGMA [revision `6e3c389`](https://github.com/Flightworks/Sigma/commit/6e3c389f56e47b599b157e18d2758c6e9f2a3238). The live CAL build updates `sigma-interop` to `0.2.3` from [revision `d90a40a`](https://github.com/Flightworks/Sigma/commit/d90a40a). See `vendor/sigma/manifest.json` for package versions and integrity. Bootstrap exchanges synthetic UCI 2.6 `OpPoint` and `Entity` records with the independently built `/sensors/` app on the same origin. FakeMS publishes owned waypoint changes and reads the peer's waypoints and surface tracks. Turn on the AIS layer to see the peer track as `RX`. Bootstrap uses separate waypoint and route storage and requests the peer's latest records on startup. [Joint test](https://github.com/Flightworks/Sigma/blob/main/docs/BOOTSTRAP.md#reproduce-the-offline-deployment-check)

## Synthetic geographic mode over Sleet

For the Bootstrap build, `/FakeMS/?sigma=owp-geographic` connects to a provisioned OWP 1.0 CAL through the same-origin `/FakeMS/owp` WebSocket path. This mode registers as `sigma-geographic-b` with producer UUID `242cc15a-9089-4082-8000-7dfaee7e73d0`. Use an independent producer registered as `sigma-geographic-a` with UUID `9947ee68-01a0-4ed8-98d7-b5aca0ddb06e`. Provision the UCI 2.6 schema and bind `sigma.waypoint` to `OpPoint` and `sigma.surface-track` to `Entity`. The two transports use the same validated exchange and app data. FakeMS announces its persisted owned records after the CAL subscriptions are ready and receives new peer traffic. The reference CAL does not replay frames published while FakeMS is closed. Relaunch the app to renegotiate after a disconnect. The offline Bootstrap build without the query flag reconciles state directly with its live peer. [Sleet verification](https://github.com/Flightworks/Sigma/blob/main/docs/INTEROPERABILITY.md#reference-cal-check)

## Synthetic OMS waypoint mode

`/FakeMS/?sigma=oms` subscribes to a same-origin OWP 1.0 CAL endpoint at `/FakeMS/oms`. The synthetic service identifier is `fakems-waypoints` and the topic is `sigma.waypoint`. The existing SDK receive path validates the demonstration `OpPoint` messages. The browser test supplies a local provider on a WebSocket. The application shows received points as selectable, read-only markers, with replacement by publisher/point UUID and rejection of stale updates. [Protocol and scope](https://github.com/Flightworks/Sigma/blob/main/docs/INTEROPERABILITY.md)

## Waypoint and surface-track HMI

FakeMS owns the HMI work for tasks 2.2.1–2.2.4, including local static waypoint ownership, persistence, menu actions and experimental track styling. The app reuses the SDK's stabilized map, marker factory, radial menu, scratchpad and touch controls. Screen-to-map projection and drawing a vector from an angle and pixel length are candidates for later SDK review under 2.1.7. SIGMA owns the normative references, shared contracts, publication and exchange acceptance under 2.3. Classification labels and colors are FakeMS display conventions. [FakeMS #24](https://github.com/Flightworks/FakeMS/issues/24) · [SIGMA Lot 2](https://github.com/Flightworks/Sigma/blob/main/ROADMAP.md#lot-2--bootstrap)

The surface layer is opt-in. The primary control is the **AIS** Permanent Widget (`components/TopSystemBar.tsx`). The empty-map pie menu and the Scratchpad `AIS` command change the same layer. The usual set is four fictional contacts. `?tracks=dense` adds eight more so overlap can be reviewed. Contacts closer than 88 CSS px lose the speed label. Contacts closer than 52 CSS px keep only the square, unless that contact is the one opened with **INFO**.

The profile uses a 12 CSS px square inside a 48 CSS px marker, a vector of 1.5 CSS px/kt measured from the square's edge, and 10 CSS px labels. At 28 kt the vector is 42 CSS px. The suggested 1 cm per 10 kt is about 106 CSS px at that speed on the 96 CSS px per inch scale, which leaves the phone-width map used in the check. The shorter scale is the one kept for this release. Physical length still depends on the hardware. Vector length is screen space, not a geographic prediction horizon.

Interactive controls follow the Sigma HMI-03 floor of 44 CSS px. The older FakeMS demonstrator note of 48×48 CSS px is not the button floor anymore. Sigma text fields stay 48 CSS px tall, which is above that floor. Quick Access Keys remain 64 CSS px. The pie-menu center dismiss control is 40 CSS px inside `sigma-ui` and is below the floor. That size belongs to the SDK, not to a FakeMS override.

### Prototype validation

Chromium 156 exercised mouse, keyboard and emulated touch with external requests blocked. The reference for the interaction comparison was FakeMS `ae50252b1b4b9bc5df6013936aa92270e266cd7f`. The checks cover the following HMI guidelines.

| Check | Evidence |
| --- | --- |
| Waypoint interaction and error prevention (HMI-02, 04, 07, 10, 11) | Map and palette creation, consistent radial sectors, short-press editing and moving with stable identity, cancellation, deletion confirmation and persistence after reload. Map placement was also checked at a 90° Heading Up rotation. |
| Ownership and feedback (HMI-08, 09) | `WP` and `RX` labels, separate selection outlines and a read-only inspector for the synthetic OWP feed. A later update retained selection and a stale update did not replace it. |
| Display (HMI-03, 08, 11, 12) | Selected and unselected captures at 390 × 844, 1024 × 768 and 1280 × 800. Number and speed labels fit without overlap between the four fixtures. At 390 px, the 28 kt vector stays in view with the chosen scale. It would extend past the left edge at the proposed scale. The AIS Quick Access Key also surfaced all four fixtures after pan and zoom in SIM. Permanent Widget and Quick Access Key hit areas are at least 44 CSS px. A 12-contact set checks that overlapping labels are removed. |

The symbol size, the 1.5 CSS px/kt vector and the overlap rule still need a look on a real tablet, with gloves and vibration. The emulated tests do not measure physical vector length. Overlap declutter for track labels, and a pie-menu center of at least 44 CSS px, are candidates to promote into the SDK later. Classification colors stay a FakeMS display choice.

### Standards alignment records for 1.5.0

Demonstration, conformity not established. The application starts with local state. The AIS layer uses fictional fixtures and is unsuitable for navigation safety. The v1 SDK accepts synthetic provenance.

| Function | Reference | Correspondence | Decision | Rationale | Verification |
| --- | --- | --- | --- | --- | --- |
| Read-only received waypoint | OMS 2.5 / UCI 2.6 scoped `OpPoint` demonstration | Stable SDK ID, WGS84 decimal degrees and event time. The SDK maps demonstration OWP ingress to `sigma.plot.upsert.v1`. | Reuse the packaged contract and receive service | Preserve RX ownership and the existing opt-in exchange. | Local OWP browser regression checks RX, updates and stale rejection. |
| Synthetic AIS fixture ingress | OMS 2.5 / UCI 2.6, surface mapping unverified for the pinned archives | Provisional `ais-vessel` with synthetic identifier, WGS84 position, true course, knots and observation time. Display classification remains local. | Reuse the pinned validator and in-process `sigma-interop` on `sigma.plot.upsert.v1` | Use the shared profile at the fixture boundary without defining another exchange schema. | Example parsing and local delivery tests. Non-synthetic provenance and invalid values are rejected. |
| Route editing, geometry and leg estimates | Not found / unverified | Ordered references to browser-owned waypoint IDs, true degrees, nautical miles and estimated minutes. | Keep route state local to FakeMS | Route preferences and editing are application behaviors. | Unit checks for order and validation, browser checks for persistence and route line. |
| Contact inspection, classification, hiding, Direct-To and Focus | Not found / unverified | Local view state for existing contacts, bearing and distance math, and a visual map pin. | Keep application state local | The display conventions can be evaluated before publishing a contract. | Browser checks for classification, guidance, follow, focus and exit. |
| Live AIS provider | Not verified | The pinned profile requires synthetic provenance. | Leave the provider outside this demonstration | Real provenance cannot be represented accurately by these archives. The demonstration uses fictional contacts for tracking and guidance. | Parser test rejects non-synthetic provenance, browser tests run with external requests blocked. |

For package refreshes, build and pack the workspace packages from the corresponding [SIGMA source](https://github.com/Flightworks/Sigma), update the archives and lockfile together, and repeat the browser comparison. Keep the SDK package contracts and agent instructions available at the version used. [SDK guide](https://github.com/Flightworks/Sigma/blob/main/docs/SDK.md) · [HMI Guidelines](https://github.com/Flightworks/Sigma/blob/main/docs/HMI.md)

## Local mission rehearsal (unreleased)

This is an application change on FakeMS `7a9625e`. It keeps the SDK archives and wire profiles from the adoption above. The aircraft samples a local plan at 120 kt. Its playback clock, leg index, review and selection stay inside FakeMS. Only owned waypoint changes use the existing geographic service. An RX object cannot enter the editable route by reference. An operator can still create an independent local point. The two builds persist their selected route under `fakems.selected-route.v1` and `fakems.bootstrap.selected-route.v1`. Existing point and route storage formats are unchanged.

The [operator example](03-interface-guide.md#simulation) exercises HMI-01, 02, 04, 05, 07, 08 and 11. Verify HMI-03 and 12 with the browser journeys at 390 × 844 and desktop size. Include a keyboard launch at map center, cancellation and focus return, an empty route, an invalid leg, live progress, pause, completion and offline replay. The SDK center dismiss size exception and physical hardware checks above remain open. Local range rings show approximate distances at the aircraft latitude. The line rendering targets short synthetic legs.

The comparison against the pre-SDK build deliberately distinguishes two touch behaviors. At `5d528c2` a canceled hold can still open a menu and a swipe may require a tap. Current FakeMS must cancel the pending hold without haptics, and the scratchpad must execute a deliberate swipe on release. The comparison retains the compass and palette image checks, normal hold feedback, pinch and orientation checks.

For SIGMA evaluation, the pan test exposes a difference between manually selecting ground mode and entering it by dragging. Panning can switch to ground mode before the off-screen event records the old orientation. FakeMS remembers the orientation when panning and uses the public stabilization callbacks on recenter. A later explicit orientation choice takes precedence. No SDK code was copied or patched.

### Software checks on 11 December 2026

Node 24.22.3 and Chromium passed 79 FakeMS unit tests, TypeScript checking, both production build modes and all 15 FakeMS browser checks with the pinned reference. The SIGMA checkout passed five pie-menu tests and twelve browser checks. The independent installation and exchange script passed with Sigma-Sensors `fab152a` and the server stopped. A second check against the packaged builds confirmed that WEST, NORTH and EAST reach the offline peer and that an operator can start, pause and exit rehearsal. This evidence covers synthetic software behavior and emulated touch only.
