# SIGMA SDK adoption

The FakeMS interface determines the behavior of the shared stabilized map, pie menu, compact controls and scratchpad palette introduced in this adoption. FakeMS supplies its existing layout, basemap, symbols, command registry, simulation, labels and action callbacks. It keeps the existing application version and history key.

## Build and verify

Run `npm ci`, `npm test`, `npm exec -- tsc --noEmit` and `npm run build`. The lockfile checks the integrity of the versioned npm archives in `vendor/sigma`. An independent build needs these archives and the normal npm dependencies. Provision the npm cache before disconnecting and use `npm ci --offline` for a disconnected reinstall.

Serve a production build of the pinned reference `5d528c2989f95e982309001dbff3d5ffd127280e` at a separate local URL. Run the browser checks against the rebuilt adoption branch with Chromium:

```sh
FAKEMS_BASELINE_URL=http://127.0.0.1:4183/FakeMS/ npm run test:browser
```

The comparison uses desktop and emulated touch with external requests blocked. It checks map orientation and recovery, menu timing and release, keyboard and swipe, desktop drag and local recall. It also compares the settled compass and scratchpad screenshots. Set `SIGMA_CHROMIUM` if using system Chromium. The OMS browser test also runs independently of the baseline.

## Synthetic OMS waypoint mode

`/FakeMS/?sigma=oms` subscribes to a same-origin OWP 1.0 CAL endpoint at `/FakeMS/oms`. The synthetic service identifier is `fakems-waypoints` and the topic is `sigma.waypoint`. The existing SDK receive path validates the demonstration `OpPoint` messages. The browser test supplies a local provider on a WebSocket. The application shows received points as selectable, read-only markers, with replacement by publisher/point UUID and rejection of stale updates. [Protocol and scope](https://github.com/Flightworks/Sigma/blob/main/docs/INTEROPERABILITY.md)

## Waypoint and surface-track HMI

FakeMS owns the HMI work for tasks 2.2.1–2.2.4, including local static waypoint ownership, persistence, menu actions and experimental track styling. The app reuses the SDK's stabilized map, marker factory, radial menu, scratchpad and touch controls. Screen-to-map projection and drawing a vector from an angle and pixel length are candidates for later SDK review under 2.1.7. SIGMA owns the normative references, shared contracts, publication and exchange acceptance under 2.3. Classification labels and colors are FakeMS display conventions. [FakeMS #24](https://github.com/Flightworks/FakeMS/issues/24) · [SIGMA Lot 2](https://github.com/Flightworks/Sigma/blob/main/ROADMAP.md#lot-2--bootstrap)

The surface layer is opt-in via the **AIS SIM** quick-action button, the map menu or the Scratchpad. Its four fictional contacts are placed in the visible area when enabled and exercise all four display classifications, including a stationary contact. The profile uses a 12 CSS px square, a vector of 1.5 CSS px/kt measured from its edge, and 10 CSS px labels. At 28 kt, the prototype vector is 42 CSS px. The proposed 1 cm per 10 kt would be about 106 CSS px at that speed on the CSS reference scale. Physical size depends on the hardware. Vector length represents speed in screen space, independent of map zoom. It has no geographic prediction horizon.

### Prototype validation

Chromium 156 exercised mouse, keyboard and emulated touch with external requests blocked. The reference for the interaction comparison was FakeMS `ae50252b1b4b9bc5df6013936aa92270e266cd7f`. The checks cover the following HMI guidelines.

| Check | Evidence |
| --- | --- |
| Waypoint interaction and error prevention (HMI-02, 04, 07, 10, 11) | Map and palette creation, consistent radial sectors, short-press editing and moving with stable identity, cancellation, deletion confirmation and persistence after reload. Map placement was also checked at a 90° Heading Up rotation. |
| Ownership and feedback (HMI-08, 09) | `WP` and `RX` labels, separate selection outlines and a read-only inspector for the synthetic OWP feed. A later update retained selection and a stale update did not replace it. |
| Display (HMI-08, 11, 12) | Selected and unselected captures at 390 × 844, 1024 × 768 and 1280 × 800. Number and speed labels fit without overlap between the four fixtures. At 390 px, the 28 kt vector stays in view with the chosen scale. It would extend past the left edge at the proposed scale. The AIS button also surfaced all four fixtures after simulated GPS, pan and zoom. |

The symbol size, amplifier placement and decluttering under heavier traffic remain open for review on representative hardware. The emulated tests do not measure physical vector length or touch performance with gloves or vibration.

For package refreshes, build and pack the workspace packages from the corresponding [SIGMA source](https://github.com/Flightworks/Sigma), update the archives and lockfile together, and repeat the browser comparison. Keep the SDK package contracts and agent instructions available at the version used. [SDK guide](https://github.com/Flightworks/Sigma/blob/main/docs/SDK.md) · [HMI Guidelines](https://github.com/Flightworks/Sigma/blob/main/docs/HMI.md)
