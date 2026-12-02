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

Hold an empty spot on the map, then choose **DROP → WPT**. The point is created at the menu's anchor and selected. You can also use `WPT <latitude>, <longitude> [name]` in the [Scratchpad](./05-scratchpad-guide.md#create-a-local-waypoint).

Tap a point or focus it and press Enter to open its details. For a local point, **Edit** changes its name and decimal-degree coordinates, **Move** places it at the next empty spot you tap, and **Delete** asks for confirmation. Use **Cancel move** or Escape to leave the move mode. You can pan and zoom before placing the point. Local edits retain the point's identity and are saved in the browser when storage is available. The details for received points show their origin and coordinates in read-only mode.

### Simulated surface tracks

Choose **TRACKS → SURFACE** on the map or run `AIS` in the Scratchpad to show or hide four fictional contacts near the default demonstration area. Start the app with browser geolocation disabled to open the map in that area. The course vector uses screen pixels and follows the map orientation. Use **TRACKS → VECTOR** or **HMI CFG → HUD → VEC** to hide it. Select a track to see its full classification, speed and true course.

| Code | Display classification | Color |
| --- | --- | --- |
| `N` | Neutral | Green |
| `H` | Hostile | Red |
| `S` | Suspect | Orange |
| `U` | Unknown | White |

The codes and colors are experimental FakeMS display conventions. See the [SIGMA adoption notes](./06-sigma-sdk.md#waypoint-and-surface-track-hmi) for the scope and validation.

## 2. The Pie Menu (Radial Actions)

The Pie Menu is a fast way to perform actions without looking for tiny buttons.

*   **How to Activate**:
    *   **Tap on an icon**: Opens details for a waypoint or surface track, or the existing radial menu for other entities.
    *   **Long-press on the map**: Opens a general map menu (e.g., Drop Waypoint, Ruler Tool).
*   **How to Select**: Slide your finger toward the action you want and release. You will feel a small vibration (on touch devices) when you highlight an item.
*   **Safety (Ghost Buster)**: The menu uses advanced pointer filtering to prevent accidental "double-triggers" common on high-refresh-rate touch devices.

## 3. Info Panels (HUD & Telemetry)

These panels show your current status (Heading, Height, Airspeed, Altitude).

*   **Customization**: You can move these panels to any of the four corners (Top-Left, Top-Right, etc.) using the settings.
*   **Declutter (DET)**: Toggle the "DET" button in settings or use the `DET` command to hide or show detailed information, keeping only the most important numbers visible.
*   **Dynamic Stacking**: When panels are moved to the same corner, they automatically stack to prevent overlap (e.g., Target Panel stacks below Ownship in the Bottom-Right).

## 4. Top System Bar

Located at the top of the screen, this shows:
*   **Zulu Time**: Universal coordinated time used in aviation.
*   **System Health**: Quick status indicators for Radar (RDR), Electronic Warfare (EWS), and Sensors (EOS). Indicators glow when active.

## 5. Left Sidebar (Quick Access)

The sidebar on the left allows you to quickly:
*   Toggle stabilization modes.
*   Access HUD settings.
*   Calibrate touch gestures.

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
