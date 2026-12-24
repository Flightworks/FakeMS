# Changelog
 
 All notable changes to this project will be documented in this file.
## [1.7.4] - Dev

- Accept session-only identification changes for visible synthetic RADAR and AIS tracks from Sensors.


## [1.7.3] - Dev

- While Sensor display is enabled, keep sharing fixed REAL marks during GPS acquisition or loss. No last fix or simulated position is substituted.

## [1.7.2] - Dev

- Recover a silent or failing location watch with independent fresh requests and foreground recovery. Repeated coordinates with the same timestamp do not refresh the fix.
- Pair separate Dev installations from NAV. The optional display relay requires connectivity and an explicit GPS sharing action.

## [1.7.1] - Dev

- Cache the directory URL for offline use and normalize redirected navigation responses for WebKit.
- Draw scenario air contacts with the same symbol generator as other tracks.
- In the paired build, open Sensors from NAV. Tap ownship and choose WPT → AZ/DIST. REAL position sharing remains opt-in.

## [1.7.0] - Review candidate

- Unify keys, field states and inspectors. Move NAV by its header. Mission and Routes share space with the map.
- Open VER → HMI catalogue or Track symbols to review the two synthetic catalogues.
- Keep the GPS course and speed fixes in REAL. Hide expired ground speed.
- Prefer current online navigation and retain offline fallback for installed devices.
- Hold two fingers on the map for 450 ms to measure distance and true bearings. Lift either finger to clear.

 
## [1.6.1] - 2026-12-13

- Restore the Bootstrap storage warning when a geographic checkpoint cannot be saved or restored. A failed waypoint deletion remains available for retry.

## [1.6.0] - 2026-12-12

- Move RADAR and AIS to the top. Keep all Quick Access Keys visible without scrolling.
- Add waypoint NAV, simulated Direct-To and Tactical Direct-To guidance. Use ADD TO ROUTE on the Pie Menu.
- Share synthetic surface plots with the paired display. Let the SIM owner review waypoint change requests.

- Restore a geographic background with a bundled overview and Mediterranean coastline detail and a MAP submenu in REAL and SIM.
- Follow continuous device location, check fix age and accuracy, recenter with STAB and mark positions. Seed SIM at the last fix.
- Group NAV and Mission as Permanent Widgets. Use the same Quick Access Keys in both modes. Hold the map, tap a waypoint or press Shift+F10 for the Pie Menu.
- Keep the hook when dismissing a Pie Menu. Show compact selection and ownship data. Receive exercise plots and optionally mirror GPS to the paired display.
- Record, pause, resume, finish and export GPX. Preserve synthetic route rehearsal and the disconnected SIGMA exercise in SIM.

## [1.6.0-rc.2] - 2026-12-11

- **Radial sectors**: INFO, object actions, VIEW and NAV keep their relative order. Both rings display only available actions. The map hold offers New Waypoint and New Track.
- **Infobox and guidance**: A short tap selects the object. Direct-To draws a destination marker and shows guidance in the bottom-right infobox. Cancel from the NAV widget.
- **Track infobox**: Compact bottom-right readout with the name, position, true azimuth, distance, true course and speed.
- **Scenario tracks and BASE**: Edit local fictional track domain and identification. BASE supports Direct-To and route construction from NAV.
- **Sigma compatibility**: Reuse the same packaged SDK and Bootstrap exchange contracts. Scenario track edits stay in the local session.

## [1.6.0-rc.1] - 2026-12-11

- **Map and object menus**: Tap an object for its own actions, or hold the map to create a waypoint, inspect the coordinates, or start guidance to that position.
- **Route planning**: Append a local waypoint to the selected route or choose a leg and preview the revised order before inserting it.
- **Direct-To via**: Choose a fixed intermediate waypoint, review both legs on the map, and select **Next leg** to switch guidance to the destination.

## [1.5.0] - 2026-12-03

- **Local routes**: Create, rename and edit ordered routes from the **ROUTES** Quick Access Key. Routes are saved in the browser and show a line, true bearing, distance and estimated time for each leg.
- **Direct-To**: Preview bearing, distance and time to a local waypoint or fictional contact. The guidance line is advisory and the fictional contact can be followed or held at the selected position.
- **Simulated contacts**: Inspect position and fixture age, classify or hide a fictional track, and pin the map on it with **FOCUS**. Press the **NAV** widget to exit Focus. AIS is a demonstration and is unsuitable for navigation safety.

## [1.4.2] - 2026-12-02
### Added
- **Local waypoints**: Create a point from the map pie menu or by typing `WPT` in the Scratchpad. You can rename it, edit its coordinates, move it, and delete it after a confirmation. A local point keeps its identity and is saved in this browser. A received point stays read-only.
- **Simulated surface tracks**: The **AIS** Quick Access Key shows fictional contacts. Each one is a small square: neutral green, hostile red, suspect orange, unknown white. The label shows the track number and the speed in knots, plus a short speed vector. The vector is 1.5 screen pixels per knot so a 28 knot contact stays on a phone map.
- **Denser traffic**: When contacts overlap, the speed text drops away, then the track number. The contact you inspect keeps both labels. This is fictional display data, not a military symbology standard.
- **SIGMA SDK**: The stabilized map, pie menu, Quick Access Keys and Scratchpad now come from the shared SDK. FakeMS still owns the layout, the symbols and the mission data.

### Changed
- **Where actions live**: Time-critical actions are on the pie menu, the left-bar Quick Access Keys, or a top-bar Permanent Widget (**NAV**, **STABLN**, **HMI**). The Scratchpad remains the typed fallback.
- **Touch targets**: Controls you must tap are at least 44 CSS pixels, matching the Sigma HMI guide. Text fields stay 48 CSS pixels tall. Open panels show their explanation on the button, without a hover.

## [1.3.6] - 2026-05-10
### Added
- **Visual Recenter Logic**: Re-implemented the map recenter button using a robust screen-pixel deviation check. The button now correctly appears whenever the ownship is visually off-center, covering zoom, touch, and programmatic shifts.
- **Immediate Map Loading**: Initial simulation origin is now set immediately on mount, preventing "black map" issues when geolocation is slow or blocked.

 ## [1.3.5] - 2026-04-15
 ### Changed
 - **UI Refinement**: Removed background gradients and shadows from the top system bar and map for a cleaner, "floating" HMI interface.
 
 ## [1.3.0] - [1.3.4] - April 2026
 ### Added
 - **Map Orientation & Stabilization**: Introduced high-fidelity **Navigation (HELICO)** and **Tactical (GND)** stabilization modes.
 - **Maintain Screen Position**: Ownship now preserves its screen coordinates during North-Up/Heading-Up transitions.
 - **Tactical Ghosting**: Advanced off-screen tracking with click-to-recenter functionality.
 - **Improved Documentation**: Added comprehensive stabilization guides and architectural consistency rules.
 - **Automated Testing**: Established unit test suites for sidebar controls and stabilization logic.
 
 ### Fixed
 - **Stabilization Reliability**: Resolved issues with map rotation jitter, coordinate drift, and ownship "orbiting" during maneuvers.
 - **Interface Logic**: Fixed button toggle regressions and ghost indicator clipping issues.
 
 ## [1.2.0] - 2026-04-11
 ### Added
 - **Centralized Core Logic**: Unified stabilization, orientation, and heading freeze management in the application core.
 - **Context-Aware Mode Switching**: Added intelligent defaults for heading freeze and recentering during stabilization transitions.
 
 ## [1.1.0] - 2026-03-15
 ### Added
 - **Tactical Visibility Filtering**: Implemented sensor-based entity filtering (Radar, ADSB, etc.).
 - **Upright Map Symbology**: Added alphanumeric labels with rotation compensation to remain upright.
 - **Global UI Scale**: Established a unified scaling system across all HMI panels.
 
 ## [1.0.0] - [1.0.3] - February - March 2026
 ### Added
 - **HMI Foundation**: Integrated Command Palette, Radial Pie Menu, and Telemetry Panels.
 - **Operational Tools**: Introduced a Document Viewer with fuzzy search and operational tasking (OPTASK) reports.
 - **Tactical Math**: Implemented WGS84 geodesic math for distance, bearing, and projection calculations.
 - **Interaction Layer**: Added cross-platform pointer event support and haptic feedback.
 
 ### Fixed
 - **Simulation Integrity**: Resolved critical state-mutation leaks impacting physics and rendering fidelity.
