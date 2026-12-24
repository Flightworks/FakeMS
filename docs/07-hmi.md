# FakeMS HMI review

[FakeMS #39](https://github.com/Flightworks/FakeMS/issues/39) · [Sigma #23](https://github.com/Flightworks/Sigma/issues/23)

Compare the same SIM session at 36cb025 and on the review branch. Open VER → HMI catalogue or use `?hmi=catalog` to explore synthetic states in isolation. No GPS, recorder or exchange is mounted on this page. In the app, try NAV, Mission, Routes, waypoint editing, a held map position and Shift+F10. Use the actual map for gesture tests.

## Candidate interfaces and ownership

These are local, changeable contracts. FakeMS consumes the 39ccc13 archive set without patching it. Only transfer validated behavior after recording owner acceptance, source PR and revision.

| Existing implementation | Review surface and proposed sigma-ui responsibility |
| --- | --- |
| Sidebar QuickActionButton and top SigmaButton | TouchKey extends QuickActionButton props with format compact/wide and branch. Use aria-pressed for function toggles and aria-expanded for disclosure. Label, icon, optional subLabel and active presentation stay independent. KeyGroup direction, CollapseKey and useMenuPath compose without screen placement. |
| Map menu | Keep sigma-ui/pie-menu geometry, submenu and release guard. Host clamps both rings within the map pane and keeps the original geographic anchor. |
| Flight boxes and positions | InfoBox with optional onInspect. Readout composes DataField with inline/stacked layout, explicit unit, valid/stale/estimated/unavailable/invalid quality and optional detail. Host supplies age, source and precision. |
| Simulation and waypoint forms | InputField wraps SigmaTextField with applied, value, onDraft and onCommit for immediate changes. Explicit commit belongs to the surrounding form. Show field errors, pending value, cancel and real acknowledgement. SigmaSelect remains the option selector. |
| Commands and adjustments | SigmaButton for actions and independent toggles, Segments for exclusive modes, Adjustment for range and precise step. Catalogue exercises unused variants. |
| NAV, waypoint, contact, position inspectors | Toolbox title, onClose and optional tapOut. Drag header or focus it and use arrows. The position inspection accepts outside dismissal. Keep editing and map placement open on outside contact. |
| Routes, Mission, documents, version | Workspace split/full, ControlPanel based on SigmaPanel. Reflow with the pane beside or below the view. Full-page reading hides the work area. No TCP background dismissal. Keep recorder, route data and map controller in FakeMS. |
| Saved points and synthetic stream | Collection takes typed columns with raw value and optional render, idOf, filter, selected IDs, onActivate and detail. Separate activation from expansion and application editing. Table and list share data. Static sort on request, live on update, manual without sorting. Pointer hold preserves row slots through release plus 150 ms. |
| Route stops | ReorderableList takes ordered IDs, labelFor, row renderer, onMove and onRemove. Only for explicit manual order. Distinct in-memory keys for repeated visits. Drag, arrows and raise/lower buttons. Host validates and saves the sequence. |
| GPS, exchange, recorder, confirmations | SigmaStatus, action groups and Feedback. Preserve critical storage failures above transient messages, confirmation for delete/clear, local errors and pending command status. Applied requires an authoritative state change. Unknown allows no inference of success. |

FakeMS keeps labels, QAK/PW placement, themes, action catalogues, domain validations, persistence, route semantics, selection and sources. Scratchpad stays in sigma-command. Projection and geographic overlays belong to sigma-map. Retain the shared 44 px Pie Menu cancel target in UI 0.2.3. The older 40 px observation predates this archive.

## Review criteria

- HMI-01/02/04/06. Compare task time, steps, corrections and context switches. Keep frequent choices visible. Preserve back, focus return and map anchors.
- HMI-03/08. Use the Sigma palette with 4 px rhythm and radius, 1 px rules, 2 px focus, tabular figures, 11 px labels, 16 px values and up to 26 px primary values. Compact keys 64 px, interactive floor 44 px, inputs 48 px. Short displays use a smaller matrix to keep all actions accessible. Verify contrast on every theme.
- HMI-05/07/09/10/11. Try invalid inputs, stale GPS, missing velocity, read-only points, checkpoint failure and command failure. Always verify references and units. Preserve the previous data on failure.
- HMI-12. Verify desktop, phone, portrait/landscape tablet, disconnected restart, keyboard and touch cancellation. Browser evidence cannot establish physical size. On a representative tablet test glare, gloves, vibration, reach and repeated drag errors.
- Preserve existing tap threshold 300 ms, hold indicator 250 ms, menu hold 1000 ms, map drag beyond 10 CSS px, optional haptics, and Scratchpad right swipe on release beyond 100 px within 32 px vertical drift. Scroll content independently of headers and grips. Do not replay synthetic mouse clicks.

Keep the map scale, distance rings, route progress and status legends in context. Defer stand-alone gauges, sparklines, time charts, timeline, custom keypad, persistent notification history and new undo operations until real consumers and data policies exist. No additional application or Bootstrap lot is needed. A future Sigma example should replay catalogue fixtures against the versioned packages before deleting local adapters.

## Two-finger measurement

[FakeMS #42](https://github.com/Flightworks/FakeMS/issues/42) · [Sigma #24](https://github.com/Flightworks/Sigma/issues/24)

Place two fingers on clear map within 250 ms, then hold for 450 ms. Move either endpoint. Lift either finger to dismiss. A movement of more than 10 CSS px per contact or a separation change over 10 px before activation yields to Leaflet. These initial thresholds are tunable in the gesture adapter. Marker presses, controls, waypoint placement and open radial menus are excluded. Cancellation, focus loss and extra contacts end the reading. No points are saved or transmitted.

Proposed sigma-map interfaces, to be reviewed after acceptance:

- Bind listenForMeasurement to a viewport and a pair-change callback with configurable delay, tolerance and contact gap. Preserve Leaflet start/end. Hold touch moves in capture until the pair commits to measurement or navigation. Use pointer identities throughout.
- Supply project(clientX, clientY) via mapPositionAtClientPoint. Invert the live CSS rotation before Leaflet unprojection, use the actual pane for drawing, and refresh while following a moving origin.
- Pass distance and bearing callbacks. The demo uses a sphere with WGS84 equatorial radius 6,378,137 m, haversine distance and two independent great-circle initial azimuths. This differs from an ellipsoidal inverse. For example one degree of latitude from the equator is about 111,319 m here versus 110,574 m on the ellipsoid. One NM is 1,852 m. Undefined courses are dashes. This is not certified navigation.
- Supply formatMeasurement separately from layout and SVG. Reversing the reading axis also swaps the directional labels. Tick marks are equal screen subdivisions, never a calibrated scale. Move the labels away from the contact areas and pane edges. Sigma UI contributes typography and contrast only.

## Visual review

These Chromium captures use simulation and the bundled overview. The [six-second demonstration](review/measurement.mp4) assembles sampled browser frames at 10 fps. Timing is illustrative.

| Scenario | 1.6.1 | 1.7.0 candidate |
| --- | --- | --- |
| Keys | [Before](review/before-keys.png) | [After](review/after-keys.png) |
| Navigation | [Before](review/before-nav.png) | [After](review/after-nav.png) |
| Routes | [Before](review/before-routes.png) | [After](review/after-routes.png) |

[Reordering](review/after-steps.png) · [Field catalogue](review/after-catalog.png) · [Night](review/ruler-night.png) · [Slate](review/ruler-slate.png) · [Day](review/ruler-day.png)

On touch hardware verify slow pinches, deliberate holds, both orders of finger release, short and nearly vertical spans, moving Heading-Up, viewport changes and recovery after interruption. Record device and test conditions, false activations and missed pinches. Owner acceptance remains open.

## Paired display and offline review

In the paired build, load both applications online before disconnecting. Check NAV for PWA readiness. **NAV → Open Sensors** places the peer beside or below the map. This keeps both views in the same browser context when iPadOS isolates Home Screen applications. Share GPS and marks explicitly in REAL. Turning off sharing or leaving REAL disables the mirror. Opening a pane alone does not grant consent. Tap or hold ownship to open INFO, WPT and VIEW. Choose WPT → AZ/DIST for the Sensors editor or VIEW → DET to toggle details.

Install each application from its directory URL with Safari’s Add to Home Screen. Close previous windows after updating. Check the installed copies online once, then reopen with Wi-Fi and cellular disabled. The bundled overview is available offline. Online street tiles need a connection. Deleting website data can erase local work.

### Separate Dev installations

With both apps online under the same Dev login, select the mode first, then NAV → Pair Sensors PWA. Enter the eight digits under Liaison PWA on the separate display. The Dev relay carries released exercise data via Cloudflare. GPS and marks require an additional Sensor display action. Do not send sensitive data. Check for two different fresh timestamps and coordinates during travel. An amber LAST FIX is historical. Check precise location permissions and hardware if it persists. End PWA link before leaving the session. A change of mode resets the pairing. This does not discover peers on an offline LAN. The integrated panel remains available when both apps share a browser context.

While Sensor display is enabled in REAL, a missing fix keeps the shared fixed marks available as relative origins. No last fix or moving objects are sent during the outage. Turning sharing off clears the mirror. This display data remains outside the UCI geographic service.

## Pie menu review after #53

The first acceptance criterion is that a practiced gesture has the same effect when the data source changes. The second is that an unavailable action cannot silently be replaced by a command with a different effect. Numeric shortcuts are optional accelerators. Use touch alone for the first evaluation.

In the first version, the SDK distributed three received-track actions over the arc reserved for four local-track actions. This moved HIDE into the second keyboard position. Dropping WPT on ownship also rotated the two remaining primary actions by 25 degrees and removed NEW HERE.

| On the review branch | First | Second | Third | Fourth |
| --- | --- | --- | --- | --- |
| Empty map or ownship | INFO | WPT | VIEW | |
| Track | INFO | TRACK | NAV | |
| TRACK on a local exercise contact | CLASSIFY | FOCUS | HIDE | ADD TO ROUTE |
| TRACK on a received contact | DETAILS | FOCUS | HIDE | ADD TO ROUTE |

DETAILS deliberately duplicates INFO. This preserves the other three angles without assigning a write action to a received AIS measurement. An ownship hold can create a waypoint with NEW HERE in simulation or with a fresh device position. An expired position shows WAIT GPS. Pressing Shift+F10 inside a menu keeps a single target for keyboard input.

The VIEW ring reserves the fifth slot. It reads **0 HIDDEN** when there are no eligible tracks. It offers **UNHIDE** when at least one hidden contact still exists in the active layer. Expired and withdrawn contacts cannot block recovery. On the first version, adding the fifth sector changed the sweep from 30 to 24 degrees. DET shifted by 21 degrees. A tap at (591, 271) in the centered menu on a 1024 × 768 tablet then restored a contact. The regression test compares all four positions and repeats the tap after hiding a contact.

For a tablet check, alternate a local contact and a received contact. Focus each, drag to HIDE, restore in reverse order and repeat near each map edge. Hold ownship, open WPT and cancel. Check the first action after an interruption. Record wrong selections, corrections and time to recover. Any unintended hide, route addition or guidance change calls for further review. Repeat with representative gloves and motion before accepting the layout.
