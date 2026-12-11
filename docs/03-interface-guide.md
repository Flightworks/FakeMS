# Interface Guide

The Fake MS interface is divided into several key areas designed for easy access during flight operations.

## 1. Tactical Moving Map

The map is the heart of the application.

*   **Navigation**: Pan by dragging with one finger (or mouse) and zoom using the scroll wheel or pinch gestures.
*   **Stabilization Modes**:
    *   **NORTH-UP**: The top of the map is always North.
    *   **HEADING-UP**: The map rotates so that your ownship heading is at the top.
    *   **Transition Logic**: By default, switching modes will recenter the map on your ownship. This can be toggled in the **STABLN CFG** menu.
*   **Stabilization States**:
    *   **HELICO (Centered)**: The map is locked to your ownship. The ship stays in the center while the world moves underneath.
    *   **GND (Panned)**: The map is anchored to a point on the ground. This occurs automatically when you pan the map manually.
*   **Symbology**:
    *   **Cyan helicopter (Viper 1-1)** represents ownship.
    *   **Red diamond** represents a legacy simulated target.
    *   **Amber circle with `WP`** represents a local waypoint. A dashed cyan circle with `RX` represents a received waypoint. A white ring indicates selection.
    *   **Small square** represents a simulated surface track. The labels show track number, classification code and speed in knots. A white frame indicates selection.

### Static waypoints

Hold a spot on the map, then choose **NEW → NEW WAYPOINT**. The point is created at the pressed location and selected. You can also use `WPT <latitude>, <longitude> [name]` in the [Scratchpad](./05-scratchpad-guide.md#create-a-local-waypoint).

Tap a point to select it in the bottom-right infobox and open its radial menu. Tap outside the menu to dismiss it and keep the selection. Choose **VIEW → CENTER** to center the map on the point. With a keyboard, focus a point and press Enter to select it.

On local points, **WPT → EDIT** changes the name and decimal-degree coordinates, **MOVE** places the point at the next empty spot you tap, and **DELETE** asks for confirmation. Use **Cancel move** or Escape to leave move mode. You can pan and zoom before placing the point. Local edits retain the point's identity and are saved in the browser when storage is available. Received points remain read-only. **WPT → NEW HERE** creates a separate local point at the same coordinates.

### Routes and Direct-To

Open the left QAK menu and select **ROUTES**. Create a route, give it a name and add local waypoints in order. **Up** and **Down** reorder the selected entries. **Remove** detaches a stop from the route. Deleting a route requires confirmation. Routes are saved in this browser by waypoint identifier. Deleting a local waypoint removes its route references.

You can build a route directly on the map. Tap a local waypoint and choose **NAV → ADD TO ROUTE** to append it to the displayed route. The first addition creates a route if none exists. If routes exist and none is selected, choose which route to update. **NAV → INSERT INTO ROUTE** lets you select a numbered leg and preview the revised stop order before applying it.

The selected route is traced in cyan. BASE supports Direct-To, Add to Route and Insert Into Route. Each leg shows a true bearing, a distance in nautical miles, and an estimated time at the displayed speed. Tap a local waypoint and choose **NAV → DIRECT-TO**, or hold a map location and choose **NAV → DIRECT-TO HERE**, to draw an amber line and display these estimates. **NAV → DIRECT-TO VIA** on a local waypoint lets you choose a fixed local intermediate point. The map shows both legs and **Next leg** switches guidance to the destination. These actions leave the saved route as it was. **Cancel Direct-To** clears guidance.

A destination marker and bottom-right infobox show active guidance. The permanent **NAV** widget shows **DCT** and cancels guidance when tapped. The displayed route is a planning view. Roadmap task 2.1.7 tracks representative-tablet review separately.

### Simulated surface tracks

Open the left bar and select the **AIS** Quick Access Key to show or hide the simulated contacts. You can also use **VIEW → SHOW AIS** in the empty-map menu, or `AIS` in the Scratchpad. Each activation places the fictional contacts in the currently visible map area at the current zoom. The usual set is four contacts. A denser fictional set is available for review with `?tracks=dense`.

The course vector uses screen pixels and follows the map orientation. It is **1.5 CSS px per knot** (42 px at 28 kt). That length stays on a phone-width map. The suggested 1 cm per 10 kt is about 106 CSS px at 28 kt on the usual CSS scale and runs off that same phone view, so it is not the default. The length is a display convention, not a prediction of where the contact will be. Physical size still depends on the tablet. Use **VIEW → VECTORS** on an empty spot, or the **HMI** Permanent Widget under **HUD → VEC**, to hide it. Tap a track to show its name, position, true azimuth, distance, true course and speed in the bottom-right infobox. Hold the map and choose **NEW → NEW TRACK** to add a fictional local track. **TRACK → EDIT** lets you change its name, domain and identification during the session. Received tracks are read-only. Track presentation edits stay local to FakeMS and do not change the Sigma exchange contracts.

When contacts sit close together, the speed text drops first, then the track number, so the squares stay readable. The contact you open with **INFO** keeps both labels. The letter beside the number (`N`, `H`, `S`, `U`) repeats the color for glare and for people who do not read the color. It is not a standard identity code.

| Code | Display classification | Color |
| --- | --- | --- |
| `N` | Neutral | Green |
| `H` | Hostile | Red |
| `S` | Suspect | Orange |
| `U` | Unknown | White |

The codes and colors are experimental FakeMS display conventions. See the [SIGMA adoption notes](./06-sigma-sdk.md#waypoint-and-surface-track-hmi) for the scope and validation.

### Where each action lives

Two names used in this prototype:

*   **Quick Access Keys** (QAK) are the buttons on the left bar. The code is `components/LeftSidebar.tsx`. The menu key and the compass are always visible. Opening the menu shows **STAB**, **VER**, **FIND**, **AIS** and **ROUTES**.
*   A **Permanent Widget** (PW) is a button on the top bar. The code is `components/TopSystemBar.tsx`. The buttons are **NAV**, **STABLN** and **HMI**. The clock beside them is a readout, not a Permanent Widget.

The pie menu provides actions for the object or map location under your finger. The Scratchpad provides typed shortcuts. Delete asks for confirmation, and inserting a waypoint asks you to choose and confirm a leg. Setup such as gesture timing, glow and map dim stays in the **HMI** Permanent Widget.

Touch targets you must hit are at least **44 CSS px**, the Sigma HMI-03 floor. An older FakeMS note used 48×48 CSS px. Buttons now follow 44 CSS px. Text fields stay 48 CSS px tall because that is the Sigma field height, which is already above the floor. Quick Access Keys stay 64 CSS px and map markers stay 48 CSS px. Nothing already larger was shrunk.

| Function | Primary path | Fallback |
| --- | --- | --- |
| Create a local waypoint on the map | Hold the map, then **NEW → NEW WAYPOINT** | Scratchpad `WPT <latitude>, <longitude> [name]` |
| Rename or edit coordinates | Pie menu on the point: **WPT → EDIT** | **Edit** inside the inspector, once it is open |
| Move a local waypoint | Pie menu: **WPT → MOVE**, then tap the map | **Move** inside the inspector, then the same tap. Escape or **Cancel move** leaves it where it was |
| Delete a local waypoint | Pie menu: **WPT → DELETE**, then confirm | **Delete** inside the inspector, then confirm |
| Read a received waypoint | Pie menu: **INFO** | The inspector is read-only. **WPT → NEW HERE** makes a separate local point |
| Show or hide simulated tracks | Quick Access Key **AIS** | Pie menu **VIEW → SHOW AIS** / **HIDE AIS** while your hand is on the map. Scratchpad `AIS` |
| Create, edit or show a local route | Quick Access Key **ROUTES** | Route panel shows order, leg estimates and delete confirmation |
| Create or edit a fictional track | **NEW → NEW TRACK** on the map or **TRACK → EDIT** on the track | Focus a track and open its menu with **Shift+F10** |
| Append or insert a local waypoint in a route | Tap the waypoint, then **NAV → ADD TO ROUTE** or **NAV → INSERT INTO ROUTE** | Use **ROUTES** to review and edit the saved stop order |
| Direct-To | **NAV → DIRECT-TO** on a local waypoint or **NAV → DIRECT-TO HERE** after holding the map | **Direct-To** in the local waypoint inspector. Cancel in the Direct-To panel |
| Direct-To via a fixed waypoint | Tap the destination, then **NAV → DIRECT-TO VIA** | Select the intermediate point, then use **Next leg** in the guidance panel |
| Pin the map to a simulated contact | Pie menu **VIEW → FOCUS** | **NAV** shows **FOCUS** and exits it when pressed. Escape also exits |
| Hide a simulated contact | Pie menu **VIEW → HIDE** | Inspector action. Toggle the AIS layer off and on to restore hidden contacts |
| Speed vectors | Pie menu **VIEW → VECTORS** | Permanent Widget **HMI → HUD → VEC** |
| Ownship declutter | Pie menu **VIEW → DET** | Permanent Widget **HMI → HUD → DET**. Scratchpad `DET` |
| North-up or heading-up | Compass on the left bar | Scratchpad `North Up` or `Heading Up` |
| Ground or helicopter stabilization | Quick Access Key **STAB** | Permanent Widget **STABLN** for the finer options |
| Center the map on a point | Pie menu **VIEW → CENTER** | Ownship menu **VIEW → CENTER** recenters on the helicopter |
| Open the Scratchpad | Quick Access Key **FIND** | `Ctrl+K`, Space or `\` |
| Version and changelog | Quick Access Key **VER** | Scratchpad `changelog` |
| Simulated heading and speed | Permanent Widget **NAV** | No second path. This is the simulation toolbox |
| Gesture timing, glow, dim, panel corner | Permanent Widget **HMI** | No pie copy. These are setup, not a time-critical action |

## 2. The Pie Menu (Radial Actions)

The Pie Menu is a fast way to perform actions without looking for tiny buttons.

Tap a marker to open actions for that object. Hold to open generic map actions at the pressed coordinates, including when a marker is under your finger. The first ring keeps the order **INFO**, **NEW/WPT/TRACK**, **VIEW**, **NAV**, with each ring sized to its available actions. NAV groups guidance to fixed positions and route actions where available. To open the same menu by keyboard, focus a marker or the map and press **Shift+F10** or the context-menu key.

Tap the sector you want, then tap its action if a second ring appears. You can also slide to an action and release.

## 3. Info Panels (HUD & Telemetry)

These panels show your current status (Heading, Height, Airspeed, Altitude).

*   **Customization**: You can move these panels to any of the four corners (Top-Left, Top-Right, etc.) using the settings.
*   **Declutter (DET)**: Toggle the "DET" button in settings or use the `DET` command to hide or show detailed information, keeping only the most important numbers visible.
*   **Dynamic Stacking**: When panels are moved to the same corner, they automatically stack to prevent overlap (e.g., Target Panel stacks below Ownship in the Bottom-Right).

## 4. Top bar (Permanent Widgets)

The buttons on the top bar are the Permanent Widgets. They stay available without opening the pie menu.

*   **NAV** opens the simulation toolbox (real position or simulated heading and speed).
*   **STABLN** opens the finer stabilization options. The everyday ground/helicopter switch stays on the **STAB** Quick Access Key.
*   **HMI** opens display and gesture setup. Speed vectors and ownship declutter are also on the empty-map pie menu, so those two are not buried in this panel.
*   **Zulu time** is the clock beside the buttons. It is not a Permanent Widget.

Each choice in an open panel is a 44 CSS px target and shows its meaning on the button. You do not need a hover to read it.

## 5. Left bar (Quick Access Keys)

`components/LeftSidebar.tsx` is the left bar.

*   The menu key opens the Quick Access Keys: **STAB**, **VER**, **FIND**, **AIS** and **ROUTES**.
*   The compass beside the menu key switches North-up and Heading-up. It is always visible.
*   **FIND** opens the Scratchpad. **VER** opens the changelog. **AIS** shows the fictional surface tracks.

## 6. Smart Command Bar (Command Palette)

The Smart Command Bar is a powerful tool for quickly executing commands and performing calculations.

*   **How to Open**: Use the keyboard shortcut (`Ctrl+K`, `Space`, or `\`) or click the command icon.
*   **Gestures & Interaction**:
    *   **Swipe Right**: Swipe an item to the right to trigger its primary action (Direct-To) instantly.
    *   **Drag-to-Map**: Results can be dragged directly onto the map to drop coordinates or entities.
    *   **Arrow Keys**: Use Up/Down to navigate results or previous command history.
    *   **Copy Result**: Calculation results can be clicked to copy them to the clipboard.

👉 **View the [Detailed Command & Scratchpad Guide](./05-scratchpad-guide.md) for more examples.**

---
[Back to Getting Started](./02-getting-started.md) | [Next: Configuration](./04-configuration.md)
