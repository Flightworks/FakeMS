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

Hold a spot on the map and choose **NEW WPT**. The point is created at the pressed location and selected. You can also use `WPT <latitude>, <longitude> [name]` in the [Scratchpad](./05-scratchpad-guide.md#create-a-local-waypoint).

Tap a point to open its radial menu. Choose **INFO** for details or **CENTER** to center the map on the point. With a keyboard, focus a point and press Enter to open the inspector.

On local points, **WPT → EDIT** changes the name and decimal-degree coordinates, **MOVE** places the point at the next empty spot you tap, and **DELETE** asks for confirmation. Use **Cancel move** or Escape to leave move mode. You can pan and zoom before placing the point. Local edits retain the point's identity and are saved in the browser when storage is available. Received points are read-only. **COPY WPT** creates a separate local point at the same coordinates.

### Routes and Direct-To

To start with a point on the map, choose **START ROUTE** in its pie menu. You can also open **ROUTES** on the left bar and choose **New route**, or select an existing route and choose **Build on map**. In build mode, tap local waypoints in the order you want. To add a new point, hold its map position and choose **ADD STOP**. The build panel shows the number of stops and the last one added. **Remove last** detaches the last stop. **Done** opens the route summary.

Rename the route in the summary, reorder the stops with **Up** and **Down**, or detach a stop with **Remove**. Deleting a route requires confirmation. Routes are saved in this browser by waypoint identifier. Deleting a local waypoint removes its route references. The selected route is traced in cyan as you build it. Each leg shows a true bearing, a distance in nautical miles, and an estimated time in minutes at the displayed speed.

Choose **DIRECT-TO** in the first ring for an amber guidance line to a map position, a local waypoint, the demonstration airfield or a simulated contact. For a simulated contact, **Follow simulated contact** switches the line between the selected position and the updated simulated position. **Cancel Direct-To** clears the line. These are demonstration estimates and are unsuitable for navigation safety.

### Simulated surface tracks

Open the left bar and select the **AIS** Quick Access Key to show or hide the simulated contacts. You can also use `AIS` in the Scratchpad. Each activation places the fictional contacts in the currently visible map area at the current zoom. The usual set is four contacts. A denser fictional set is available for review with `?tracks=dense`.

The course vector uses screen pixels and follows the map orientation. It is **1.5 CSS px per knot** (42 px at 28 kt). That length stays on a phone-width map. The suggested 1 cm per 10 kt is about 106 CSS px at 28 kt on the usual CSS scale and runs off that same phone view, so it is not the default. The length is a display convention, not a prediction of where the contact will be. Physical size still depends on the tablet. Use the **HMI** Permanent Widget under **HUD → VEC** to hide it. Tap a track and choose **INFO** to see its classification, speed and true course.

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

The pie menu is for the thing under your finger. The Scratchpad is the typed fallback for the same actions, not the only way to reach them. A second path is kept only when the hand is already somewhere else, or when the second step is the form or the confirmation. Delete is the only waypoint action that asks you to confirm. Setup that is not time-critical (gesture timing, glow, map dim) stays in the **HMI** Permanent Widget.

Touch targets you must hit are at least **44 CSS px**, the Sigma HMI-03 floor. An older FakeMS note used 48×48 CSS px. Buttons now follow 44 CSS px. Text fields stay 48 CSS px tall because that is the Sigma field height, which is already above the floor. Quick Access Keys stay 64 CSS px and map markers stay 48 CSS px. Nothing already larger was shrunk.

| Function | Primary path | Fallback |
| --- | --- | --- |
| Create a local waypoint on the map | Hold a position, then choose **NEW WPT** | Scratchpad `WPT <latitude>, <longitude> [name]` |
| Rename or edit coordinates | Pie menu on the point: **WPT → EDIT** | **Edit** inside the inspector, once it is open |
| Move a local waypoint | Pie menu: **WPT → MOVE**, then tap the map | **Move** inside the inspector, then the same tap. Escape or **Cancel move** leaves it where it was |
| Delete a local waypoint | Pie menu: **WPT → DELETE**, then confirm | **Delete** inside the inspector, then confirm |
| Read a received waypoint | Tap it and choose **INFO** | The inspector is read-only. **COPY WPT** makes a separate local point |
| Show or hide simulated tracks | Quick Access Key **AIS** | Scratchpad `AIS` |
| Build a local route | Pie menu **START ROUTE** or **ADD STOP**. In build mode, tap local waypoints to append them | Quick Access Key **ROUTES** then **New route** or **Build on map** |
| Rename, reorder or delete a route | Quick Access Key **ROUTES** | **Done** in build mode opens the same summary |
| Inspect or classify a simulated contact | Pie menu **INFO** or **TRACK → CLASSIFY** | Inspect by keyboard from the marker |
| Direct-To | First ring **DIRECT-TO** on a position, local waypoint, demonstration airfield or simulated contact | Waypoint and contact inspectors. Cancel and follow options are in the Direct-To panel |
| Pin the map to a simulated contact | Pie menu **FOCUS** | **NAV** shows **FOCUS** and exits it when pressed. Escape also exits |
| Hide a simulated contact | Pie menu **TRACK → HIDE** | Inspector action. Toggle the AIS layer off and on to restore hidden contacts |
| Speed vectors | Permanent Widget **HMI → HUD → VEC** | |
| Ownship declutter | Permanent Widget **HMI → HUD → DET** | Scratchpad `DET` |
| North-up or heading-up | Compass on the left bar | Scratchpad `North Up` or `Heading Up` |
| Ground or helicopter stabilization | Quick Access Key **STAB** | Permanent Widget **STABLN** for the finer options |
| Center the map on a point | Pie menu **CENTER** | Ownship menu **CENTER** recenters on the helicopter |
| Open the Scratchpad | Quick Access Key **FIND** | `Ctrl+K`, Space or `\` |
| Version and changelog | Quick Access Key **VER** | Scratchpad `changelog` |
| Simulated heading and speed | Permanent Widget **NAV** | No second path. This is the simulation toolbox |
| Gesture timing, glow, dim, panel corner | Permanent Widget **HMI** | No pie copy. These are setup, not a time-critical action |

## 2. The Pie Menu (Radial Actions)

The Pie Menu is a fast way to perform actions without looking for tiny buttons.

A short press on a marker opens the actions for that object. A long press opens the actions for the geographic position, including when a marker is under your finger. **INFO**, **DIRECT-TO** and **CENTER** occupy the same sectors wherever they are available. The neighboring action sector holds **NEW WPT** for a position, **WPT** for a local waypoint or **TRACK** for a simulated contact. A contact inspector shows the number, classification, WGS84 position, true course, speed and time since the fixture was placed.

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
*   **HMI** opens display and gesture setup. The **HUD** section contains speed vectors and ownship declutter.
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
