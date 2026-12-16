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

The SDK bundle is built from SIGMA revision `39ccc13`. Its manifest records the integrity of contracts `0.3.0`, interop `0.3.0`, map `0.3.5`, UI `0.2.3` and command `0.3.2`. Bootstrap exchanges synthetic UCI 2.6 `OpPoint` and `Entity` records with the independently built `/sensors/` app on the same origin. FakeMS publishes owned waypoint changes and reads the peer's waypoints and surface tracks. Turn on the AIS layer to see the peer track as `RX`. The SDK checkpoint restores owned `OpPoint` records and the last accepted peer view, then reannounces and reconciles with the peer. Deleting a local waypoint emits `REMOVED` and retires its UUID. The previous Bootstrap waypoint keys are read once for migration. Route references and display-only labels stay in FakeMS. [SDK revision](https://github.com/Flightworks/Sigma/commit/39ccc133eac7bb85e9fd04d241b019b6c6c5f6a7) · [Archive manifest](../vendor/sigma/manifest.json) · [Joint test](https://github.com/Flightworks/Sigma/blob/main/docs/BOOTSTRAP.md#reproduce-the-offline-deployment-check)

## Synthetic geographic mode over Sleet

For the Bootstrap build, `/FakeMS/?sigma=owp-geographic` connects to a provisioned OWP 1.0 CAL through the same-origin `/FakeMS/owp` WebSocket path. This mode registers as `sigma-geographic-b` with producer UUID `242cc15a-9089-4082-8000-7dfaee7e73d0`. Use an independent producer registered as `sigma-geographic-a` with UUID `9947ee68-01a0-4ed8-98d7-b5aca0ddb06e`. Provision the UCI 2.6 schema and bind `sigma.waypoint` to `OpPoint` and `sigma.surface-track` to `Entity`. The two transports use the same validated exchange and app data. FakeMS announces its persisted owned records after the CAL subscriptions are ready and receives new peer traffic. The reference CAL does not replay frames published while FakeMS is closed. Relaunch the app to renegotiate after a disconnect. The offline Bootstrap build without the query flag reconciles state directly with its live peer. [Sleet verification](https://github.com/Flightworks/Sigma/blob/main/docs/INTEROPERABILITY.md#reference-cal-check)

## Synthetic OMS waypoint mode

`/FakeMS/?sigma=oms` opens the native waypoint-only OWP 1.0 provider at the same-origin `/FakeMS/oms` WebSocket path. The service `fakems-waypoints` uses quiet negotiation and subscribes to `OpPoint` on `sigma.waypoint`. It accepts the dedicated synthetic waypoint producer `4c09af13-87c1-4e5e-8919-a77199d5e6c0` and the configured Bootstrap peer `9947ee68-01a0-4ed8-98d7-b5aca0ddb06e`. FakeMS displays accepted points as selectable, read-only markers, applies removals, and orders changes by timestamp for each producer and point UUID. After reload this route resubscribes for new traffic. The local Bootstrap mode handles peer snapshot recovery. [Native route test](../tests/browser/oms.mjs) · [Service Contract](https://github.com/Flightworks/Sigma/blob/39ccc133eac7bb85e9fd04d241b019b6c6c5f6a7/docs/INTEROPERABILITY.md#service-contract-scope-and-evidence)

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
| Display (HMI-03, 08, 11, 12) | Selected and unselected captures at 390 × 844, 1024 × 768 and 1280 × 800. Number and speed labels fit without overlap between the four fixtures. At 390 px, the 28 kt vector stays in view with the chosen scale. It would extend past the left edge at the proposed scale. The AIS Quick Access Key also surfaced all four fixtures after simulated GPS, pan and zoom. Permanent Widget and Quick Access Key hit areas are at least 44 CSS px. A 12-contact set checks that overlapping labels are removed. |

The symbol size, the 1.5 CSS px/kt vector and the overlap rule still need a look on a real tablet, with gloves and vibration. The emulated tests do not measure physical vector length. Overlap declutter for track labels, and a pie-menu center of at least 44 CSS px, are candidates to promote into the SDK later. Classification colors stay a FakeMS display choice.

### Track symbol generator

Surface contacts are drawn by one generator (`utils/trackSymbol`). It turns the characteristics of a contact into a frame, labels and an optional speed line. The map still uses the same green, red, orange and white squares. Open `?symbols=catalog` to review every frame. The rules, the verified fields that are actually read, and a later move into `sigma-map` are described in [Track symbols](08-track-symbols.md). APP-6, OMS, UCI, CAL and symbology conformity remain unestablished.

### Standards alignment records

Formal OMS, UCI, CAL and symbology conformity remain unestablished. The application starts with local state. All demonstration messages and surface fixtures are synthetic and non-operational.

| Function | Reference | Mapping | Decision | Rationale | Verification |
| --- | --- | --- | --- | --- | --- |
| Read-only OWP waypoint ingress | UCI 2.6 Rev 6 `OpPointMT`, UNIS Data-1, OMSC-SPC-013 Rev B §§5–6 | `sigma.waypoint` carries complete `OpPoint` states `NEW`, `UPDATED`, `REMOVED`. The exchange uses producer and point UUIDs and the publication time. Rendering converts radians to degrees. | Use the native waypoint-only provider with the existing opt-in route. | Preserve RX ownership and the provisioned quiet subscription while applying the complete lifecycle. | [OWP browser test](../tests/browser/oms.mjs) covers creation, movement, removal, stale and unknown producers, read-only UI and resubscription. |
| Owned and peer waypoints in Bootstrap | UCI 2.6 Rev 6 `OpPointMT`, UNIS Data-1 | Complete waypoint states on `sigma.waypoint` over the local demo or OWP link. The app persists its own messages including removals and classifies peer markers as RX. | Reuse `createGeographicExchange` with the configured synthetic peer. | Share one validated message and stable owner/object identity over both transports. | [Joint offline check](https://github.com/Flightworks/Sigma/blob/main/docs/BOOTSTRAP.md#reproduce-the-offline-deployment-check) and [Sleet probe](https://github.com/Flightworks/Sigma/blob/main/docs/INTEROPERABILITY.md#fakems-application-check-through-sleet). |
| Synthetic peer surface-track ingress | UCI 2.6 Rev 6 `EntityMT`, UNIS Data-1 | `sigma.surface-track` carries complete `Entity` states with observed WGS84 position and observation time. Optional true north/east m/s becomes speed in knots and true course at display. | Reuse the native exchange and render the accepted tracks as RX. | Keep provenance, time and kinematics across provider swaps. | Joint offline check and Sleet probe cover movement, stale values, removal and reception after restart. |
| In-process surface fixture ingress | UCI 2.6 Rev 6 `EntityMT` simulation subset | The fictional producer sends complete `Entity` objects to a local link. Published fields use a stable UUID, simulation provenance, observed radians and velocity in m/s. Track numbers, classifications and layout are presentation state. | Publish validated `Entity` on `sigma.surface-track` through the local provider. | Use the same scoped data representation for local synthetic observations and incoming peer observations. | [Fixture tests](../tests/utils/syntheticAis.test.ts) verify validation, motion and display projection. [Browser tests](../tests/browser/waypoints-surface.mjs) cover the normal and dense fixture displays. |
| Restart reconciliation on the local demo link | SIGMA ADR 0004 §6, OMSC-INS-003 Rev M §2.3 | The SDK restores the checkpoint, reannounces its own records and requests the live peer’s latest native records, including withdrawals. | Scope the snapshot protocol to the offline Bootstrap demo. | Reestablish current peer state after closing FakeMS on a transport without history. | The joint installed-PWA check exercises both launch orders, a missed update and withdrawal, joint restart and a delayed replay. |
| Route editing, geometry and leg estimates | Not found / unverified | Ordered references to browser-owned waypoint IDs, true degrees, nautical miles and estimated minutes. | Keep route state local to FakeMS | Route preferences and editing are application behaviors. | Unit checks for order and validation, browser checks for persistence and route line. |
| Contact inspection, classification, hiding, Direct-To and Focus | Not found / unverified | Local view state for existing contacts, bearing and distance math, and a visual map pin. | Keep application state local | The display conventions can be evaluated before publishing a contract. | Browser checks for classification, guidance, follow, focus and exit. |
| Track symbol generator | Not found / unverified. Issue #24 squares. `sigma-map` 0.3.5 plot shapes are a separate demonstration. | Frame, labels and speed line from verified `Entity` environment `SEA_SURFACE`, `EntityStatus` and optional velocity, plus local identification, domain and sensor. | Isolated documented extension. The composer can move into `sigma-map` later. The color and radar policy stays in FakeMS. | The verified profile has no symbol geometry. Replacing the squares with the SDK plot shapes would drop identity and the speed line. | [Generator tests](../tests/utils/trackSymbol.test.ts) and the `?symbols=catalog` sheet. |

For package refreshes, build and pack the workspace packages from the corresponding [SIGMA source](https://github.com/Flightworks/Sigma), update the archives and lockfile together, and repeat the browser comparison. Keep the SDK package contracts and agent instructions available at the version used. [SDK guide](https://github.com/Flightworks/Sigma/blob/main/docs/SDK.md) · [HMI Guidelines](https://github.com/Flightworks/Sigma/blob/main/docs/HMI.md)

## Map recenter

`sigma-map@0.3.5` restores the selected Heading-Up or North-Up orientation after repositioning the map. Automatic ground stabilization may temporarily show North-Up. The ownship edge control and the sidebar STAB control share the SDK behavior. Chromium tests exercise Heading-Up with animated recenter and North-Up with snap recenter. [Owner decision](https://github.com/Flightworks/FakeMS/pull/34#issuecomment-7584431950) · [SDK contract](https://github.com/Flightworks/Sigma/blob/39ccc133eac7bb85e9fd04d241b019b6c6c5f6a7/bootstrap/packages/sigma-map/README.md#stabilized-map)
