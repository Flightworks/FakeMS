# Interface guide

## Moving map

Hold two fingers still on clear map for 450 ms to measure NM and true bearings in both directions. Move either finger to adjust, lift to clear. Start moving immediately to pinch. The demonstration uses a spherical approximation and is unsuitable for safety-critical navigation.

Drag an inspector by its header. Mission and Routes resize the workspace. Use × to close a panel. Open VER → HMI catalogue to explore controls or VER → Track symbols to review the synthetic examples. Both catalogues link to each other. Return to the map starts a new map session in that tab.


The **Permanent Widgets (PWs)** are **NAV**, **Mission**, **RADAR** and **AIS**. The clock reads UTC. Use NAV to switch between device location and simulation. The left menu opens the **Quick Access Keys (QAKs)**. Tap the compass next to it to change orientation.

Both modes use **MAP, STAB, MARK, FIND, ROUTES** and **VER**. Open **MAP** to toggle **STREETS** or choose **NIGHT**, **SLATE** or **DAY**. Pinch or use the wheel to zoom. REAL waits for the first device fix. Switching to SIM starts a synthetic aircraft at the latest available fix. Use the NAV panel to fly a continuous left or right turn.

**STAB** toggles **H/C** (follow ownship) and **GND** (hold the current area). Dragging enters GND. Tap the recenter control or the off-screen arrow to return to H/C. In heading up the map rotates with reported course over ground when available. North up keeps the map fixed to geographic north.

The blue dot is the device fix. The circle shows reported horizontal accuracy. The readout shows ground speed in knots, course in true degrees and altitude in feet. Dashes mean unavailable. A missing first fix leaves the marker hidden. If updates fail or reach 20 seconds old, the last fix turns amber. Check **NAV** for the reason or retry. See [device settings](04-configuration.md).

## Record a mission

1. Choose **Mission → Start mission** once a position is available. The Mission PW shows elapsed recording time. The green line shows the recorded trail.
2. Use **MARK** on the left or **Mission → Mark position** to save a waypoint. Tap its name in Mission to open its details. Choose **Direct-To** for an advisory straight-line bearing, distance and time at current speed. It does not account for obstacles or roads.
3. **Pause** stops recording. **Resume** begins a new segment. Changing NAV mode pauses a recording and switches to that mode’s own track. On return choose Resume to continue.
4. Choose **Finish → Save GPX** to download a time-stamped track. **Clear track** asks before discarding it. Saved marks remain. Keep the app in the foreground and export before closing or refreshing.

## Pie Menu

Tap or hold ownship to open the Pie Menu. Select **VIEW → DET** to toggle the detail line. In the paired build, select **WPT → AZ/DIST** to open the Sensors point editor. Tap a contact or waypoint to select it and open its menu. One tap outside closes the menu and retains the selection in the lower right. Tap that box to inspect or tap the empty map again to deselect.

Hold a map location or tap a waypoint. Tap a sector or slide to an action and release. On tracks and bases, the **NAV** sector includes **DIRECT-TO**. Press Shift+F10 to open the map-center menu with the keyboard. Use Tab and Enter or the numbers 1–9 to select an action in the open ring. Escape cancels. **VIEW → HIDE** hides one contact. **VIEW → UNHIDE** on empty map space restores the last hidden contact.

The mission fan uses six stable positions. Empty positions are omitted. The other angles and shortcuts stay fixed.

| Key | Sector | Purpose |
| --- | --- | --- |
| 1 | TOOLS | Measurements and calculations |
| 2 | WPT or EDIT | Actions specific to the selected object |
| 3 | VIEW | Visibility, vectors and history |
| 4 | INFO | Inspect the selection |
| 5 | NAV | Center and navigation commands |
| 6 | PLAN | Route and task actions |

Tap the transparent centre over a symbol to dismiss the menu and keep the selection. On a crowded edge, a dashed line connects the offset menu to its opening position. The fan stays still during a gesture. Rehearsal keeps its compact playback menu.

### Local drawings

Hold the map at the first vertex or centre. Choose **WPT → LINE** and tap successive vertices, or **WPT → CIRCLE** and tap the rim or enter a radius in NM. Use **Undo** to revise points. **Use as** can close a polyline as an area or designate a polygon or circle as AIRPLAN. Choose **Save drawing**. Use **PLAN → DRAWINGS** on empty map space to edit or delete a saved drawing. Escape discards edits.

Local AIRPLAN labels report ownship IN or OUT, or WAIT GPS without a fresh fix. Drawings stay in this browser, separately for SIM and REAL. **NAV → Zone** remains the paired SIM workflow for sharing rectangles with Sensors.

### Mission interface previews

An amber flask marks a preview. You can inspect fields and enter draft values. Closing the dialog discards them. Disabled controls cannot save, calculate, generate a route, associate observations or acknowledge an alert. A dash means that a result is unavailable.

| Entry | Preview |
| --- | --- |
| Hold clear map → WPT → AREA | AREA opens a separate preview fan with INFO and PLAN → SEARCH PATTERN. |
| Hold the cyan route line → EDIT → INSERT WPT | Insertion on the nearest displayed leg. PLAN → COMPARE opens plan comparison. |
| TOOLS → XTK / ETA or ENDURANCE | Route progress and estimated endurance. NAV settings also expose endurance. |
| Track → VIEW → HISTORY, TOOLS → CPA/TCPA or INFO → Track association | Track history, relative motion and association. Surface track details also expose association. |
| Mission → Mission planning or PLAN → TASK | Objective, phase and task |
| Routes → Compare plans | Route comparison |
| ALERT PREVIEW | Alert centre and acknowledgement layout |

The two-finger ruler, route editor, route rehearsal and GPX export remain available. The previews do not replay recorded tracks.

On contacts use **NAV → FOCUS**, **VIEW → HIDE** and **INFO → Classification**. External AIS identity is a temporary local annotation. The source MMSI and incoming reports stay intact. A Sensors exercise contact requires its owner to accept the change. Other received contacts remain read-only. The ownship menu offers **WPT → NEW HERE** with a valid position. See the [touch review](07-hmi.md#pie-menu-review-after-53).

### Static waypoints

Hold an empty spot on the map, then choose **WPT → NEW**. The point is created at the pressed location and selected. You can also use `WPT <latitude>, <longitude> [name]` in the [Scratchpad](./05-scratchpad-guide.md#create-a-local-waypoint).

Tap a point to open its radial menu. Choose **INFO** for details or **NAV → CENTER** to center the map on the point. With a keyboard, focus a point and press Enter to open the inspector.

On local points, **WPT → EDIT** changes the name and decimal-degree coordinates, **MOVE** places the point at the next empty spot you tap, and **DELETE** asks for confirmation. Use **Cancel move** or Escape to leave move mode. You can pan and zoom before placing the point. Local edits retain the point's identity and are saved in the browser when storage is available. Received points remain read-only. **WPT → NEW HERE** creates a separate local point at the same coordinates.

## Simulation

Open **NAV → SIM**. Set heading, speed and turn rate together. The three shortcuts change the draft heading by −90°, +90° or +180°. **Apply All** commits the targets and ends continuous turning. **Cancel** clears uncommitted edits. Left and right turn immediately at the applied rate. **Hold HDG** ends the turn at the current heading. It does not apply pending edits or cancel route guidance.

**Interop** shows the link and three data flows in Sigma-Sensors. The embedded panel works locally without a code, even offline after both apps have loaded online. For a separate device or browser profile on Dev, use **NAV → Other device** and enter the code in Sensors under **Options → Autre appareil** with the same account. This adds a Cloudflare relay over the Internet. Switching SIM/REAL preserves the session. Reloading requires pairing again. Each time you enter REAL, enable **GPS + marks** to share them. External AIS sharing stays local.

Hold a map location and release over **PLAN → ADD TO ROUTE**. This creates a local point and appends it to the selected route. With no route selected it starts a new one. On an existing local point, **PLAN → ADD TO ROUTE** reuses its identity. The keyboard alternative is Shift+F10 at map center, then Tab and Enter. Escape cancels this keyboard menu. Received points remain read-only.

Open **ROUTES** from the Quick Access Keys to review. A valid plan has at least two resolved stops with movement between each pair. A return to a previous stop is valid. The map shows the first visit number for repeated stops. The editor shows every visit. **Use sample route** is available with **None** selected. It creates the three synthetic WEST, NORTH and EAST waypoints once and reuses local edits.

**Rehearse** clears Direct-To and focus and starts a local simulation at the first stop. The aircraft moves along great-circle legs at a fixed 120 kt with instantaneous turns. Amber marks the current leg, cyan the plan and green the traveled path. Time left is simulated time. Tap the rate to cycle 30×, 1× and 10×. Pause freezes this aircraft only. Other synthetic traffic and peer updates continue. The rehearsal Pie Menu gives **CENTER**, **PAUSE** or **RESUME**, and **EXIT**. At the final stop review the distance and elapsed time, replay, or exit. Exit restores the previous aircraft and opens Routes. Reload restores the plan without restarting playback.

### Routes and Direct-To

Open the left QAK menu and select **ROUTES**. Use **New** to start a route and the pencil to rename it. Add a waypoint, a base or a track from the selector or use **ADD TO ROUTE** in the PLAN menu. Bases and tracks contribute a fixed position captured at the time of addition. These positions stay inside the route. A received waypoint is a reference and becomes unavailable when withdrawn.

Drag the grip at the left of a stop and release it in the new slot. Keep it near the panel edge to scroll. With a keyboard, focus the grip and use the arrow keys up or down. **×** removes a stop from this route. Deleting a route requires confirmation. Routes are saved in this browser by waypoint identifier. Deleting a local waypoint removes its route references.

The selected route is traced in cyan on the map. Each leg shows a true bearing, a distance in nautical miles, and an estimated time in minutes at the 120 kt rehearsal speed. Tap or hold a waypoint or simulated contact. **NAV → DIRECT-TO** steers the simulated aircraft toward the current destination at the selected turn rate. **TACT DCT** resets the course from the current position to the updated destination on every tick. Tap the active guidance strip to disengage. REAL draws a reference line from the device position when a valid fix is available. These are demonstration estimates and are unsuitable for navigation safety.

### Surface tracks

**NAV → Live AIS** connects to Open Waters near Toulon. **AIS** toggles visibility and displays the source and vessel count. **FAIL** indicates a problem. Open NAV for details. **VIEW → SHOW AIS** and the Scratchpad command `AIS` toggle the same layer. Use **NAV → Import NMEA** to replay a local file after stopping live AIS.

The normal display starts without fictional vessels. Use `?nav=sim&tracks=fixtures` for four test contacts or `?nav=sim&tracks=dense` for twelve. An external feed takes precedence over exercise surface contacts, including during a feed outage.

The course vector uses screen pixels and follows the map orientation. It is **1.5 CSS px per knot** (42 px at 28 kt). That length stays on a phone-width map. The suggested 1 cm per 10 kt is about 106 CSS px at 28 kt on the usual CSS scale and runs off that same phone view, so it is not the default. The length is a display convention, not a prediction of where the contact will be. Physical size still depends on the tablet. Use **VIEW → VECTORS** on an empty spot to hide it. Tap a track and choose **INFO** to see its classification, speed and true course.

When contacts sit close together, the speed text drops first, then the track number, so the squares stay readable. The contact you open with **INFO** keeps both labels. The letter beside the number (`N`, `H`, `S`, `U`) repeats the color for glare and for people who do not read the color. It is not a standard identity code.

| Code | Display classification | Color |
| --- | --- | --- |
| `N` | Neutral | Green |
| `H` | Hostile | Red |
| `S` | Suspect | Orange |
| `U` | Unknown | White |

The codes and colors are experimental FakeMS display conventions. See the [SIGMA adoption notes](./06-sigma-sdk.md#waypoint-and-surface-track-hmi) for the scope and validation.

The squares, letters, speed text and speed line are produced by one generator. The four colors above are unchanged. Open `?symbols=catalog` to compare the other frames, including air, ground, missing data and a dashed status. Those other frames are not on the AIS contacts. Ownship, waypoints, bases and the red aircraft diamonds are unchanged. [Track symbols](./08-track-symbols.md).

## Scratchpad

Open **FIND** or press Ctrl+K. Search for a waypoint, enter coordinates or type a command. Choose a result with Enter, tap or swipe. See the [Scratchpad guide](05-scratchpad-guide.md).

[HMI review and catalogue](07-hmi.md)
