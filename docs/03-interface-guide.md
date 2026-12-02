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

Hold an empty spot on the map, then choose **WPT → NEW**. The point is created at the pressed location and selected. You can also use `WPT <latitude>, <longitude> [name]` in the [Scratchpad](./05-scratchpad-guide.md#create-a-local-waypoint).

Tap a point to open its radial menu. Choose **INFO** for details or **VIEW → CENTER** to center the map on the point. With a keyboard, focus a point and press Enter to open the inspector.

On local points, **WPT → EDIT** changes the name and decimal-degree coordinates, **MOVE** places the point at the next empty spot you tap, and **DELETE** asks for confirmation. Use **Cancel move** or Escape to leave move mode. You can pan and zoom before placing the point. Local edits retain the point's identity and are saved in the browser when storage is available. Received points remain read-only. **WPT → NEW HERE** creates a separate local point at the same coordinates.

### Simulated surface tracks

Open the left QAK menu and select **AIS** to show or hide the simulated contacts. You can also use **VIEW → SHOW AIS** in the empty-map menu or `AIS` in the Scratchpad. Each activation places the four fictional contacts in the currently visible map area at the current zoom. The course vector uses screen pixels and follows the map orientation. Use **VIEW → VECTORS** in the empty-map menu or **HMI CFG → HUD → VEC** to hide it. Tap a track and choose **INFO** to see its classification, speed and true course.

| Code | Display classification | Color |
| --- | --- | --- |
| `N` | Neutral | Green |
| `H` | Hostile | Red |
| `S` | Suspect | Orange |
| `U` | Unknown | White |

The codes and colors are experimental FakeMS display conventions. See the [SIGMA adoption notes](./06-sigma-sdk.md#waypoint-and-surface-track-hmi) for the scope and validation.

## 2. The Pie Menu (Radial Actions)

The Pie Menu is a fast way to perform actions without looking for tiny buttons.

Tap a marker to open its menu, or hold an empty spot to open the map menu. **INFO**, **WPT** and **VIEW** occupy the same sectors in every menu. **INFO** shows details, **WPT** groups waypoint actions, and **VIEW** groups map display actions. The available actions depend on what you pressed.

Tap the sector you want, then tap its action if a second ring appears. You can also slide to an action and release.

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
