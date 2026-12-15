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
