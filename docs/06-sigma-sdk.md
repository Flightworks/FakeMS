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

The default app uses its original local data and interaction. `/FakeMS/?sigma=oms` subscribes to a same-origin OWP 1.0 CAL endpoint at `/FakeMS/oms`. The synthetic service identifier is `fakems-waypoints` and the topic is `sigma.waypoint`. The provider supplies validated UCI 2.6 `OpPoint` simulation waypoints over OMS JSON. The browser test supplies a local provider on the real WebSocket. The application displays received points as read-only markers, with replacement by publisher/point UUID and rejection of stale updates. [Protocol and scope](https://github.com/Flightworks/Sigma/blob/main/docs/INTEROPERABILITY.md#fakems-adoption-slice--simulated-waypoint-subscription)

For package refreshes, build and pack the workspace packages from the corresponding [SIGMA source](https://github.com/Flightworks/Sigma), update the archives and lockfile together, and repeat the browser comparison. Keep the SDK package contracts and agent instructions available at the version used. [SDK guide](https://github.com/Flightworks/Sigma/blob/main/docs/SDK.md) · [HMI Guidelines](https://github.com/Flightworks/Sigma/blob/main/docs/HMI.md)
