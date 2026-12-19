# Device settings

## REAL

Use trusted HTTPS or localhost and allow location for the site and browser. For better accuracy, enable precise location on the device if available. If permission was denied, change it in site settings and select **NAV → Retry location**. The browser can return a coarse network estimate. Check the accuracy displayed on the map.

Keep Fake MS visible and the device awake. Browsers can suspend location updates for background tabs and locked screens. Recordings stay in memory until a reload or close. Export GPX before leaving. Marked waypoints and Scratchpad history are stored locally under separate keys for REAL and SIM.

OpenStreetMap provides online street detail. Tile requests reveal the viewed area. In either mode use **Quick Access → MAP → STREETS** to switch to the bundled regional overview. The setting is remembered on this browser. The offline overview is generalized and unsuitable for street or safety-critical navigation.

## SIM

Set heading, speed and turn rate in **NAV → SIM** and choose **Apply All**. Use **VIEW → DET** to switch telemetry detail or **VIEW → VECTORS** to toggle synthetic speed vectors. The standalone build starts in REAL. Bootstrap starts in SIM with the local atlas. Use `?nav=real` to start Bootstrap with the device location. Switching from REAL to SIM seeds the exercise with the last known position. Without a fix the demo starts in California.

## Paired display

Serve the paired apps on a trusted origin in the same browser profile. In SIM, exercise positions including the starting location and synthetic waypoints are shared. In REAL, **NAV → Sensor display** opts into a temporary local mirror of the device fix, personal marks and exercise objects. Reloading or leaving REAL turns it off. Other pages on that origin can listen to the channel. A point explicitly published relative to a device fix may reveal that location.

Simulated air contacts remain available in REAL. **RADAR** shows air tracks and **AIS** shows maritime tracks. The exercise bus carries synthetic plots. External AIS uses a separate display layer. A track will expire shortly after its producer stops sending updates.

## AIS feed

FakeMS can ingest real AIS traffic and show it as local surface tracks on the map. **NAV → Import NMEA** loads an NMEA 0183 recording (`.nmea`, `.txt` or `.log`): `!AIVDM`/`!AIVDO` sentences of types 1, 2 and 3 (Class A positions) and type 5 (static data, vessel name) are decoded. Class B messages (types 18/19/24), SAR beacons (type 14) and other sentence types are silently ignored. Alternatively, select **NAV → Live AIS** to request the experimental Open Waters feed for Toulon. Vessels expire 120 seconds after their last update. Optional local sharing with Sensors uses a separate same-partition display channel. The UCI bus only carries simulated messages.

[Interface guide](03-interface-guide.md) · [Scratchpad](05-scratchpad-guide.md)
