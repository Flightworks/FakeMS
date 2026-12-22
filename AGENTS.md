# Fake MS - HMI Design & Prototyping Engine

Fake MS is a high-fidelity, tactile-first interface designed for **Human-Machine Interface (HMI) thought experiments**. It prioritizes rapid spatial awareness, gesture-driven interaction, and real-time design manipulation through a "Heads-Down Display" (HDD) metaphor.

---

## Technical & Functional Modules

### 1. Experimental Tactical Map
*   **Stabilization Modes**: Implements `NORTH-UP` and `HEADING-UP`. Supports **Maintain Screen Position** which ensures the ownship remains at consistent screen coordinates during orientation switches and continuous maneuvers.
*   **Stabilization & Feedback Protection**: Avoid updating global `panOffset` from `moveend` events triggered by programmatic `setView` calls. This prevents "stabilization feedback loops" where the system overwrites the panned coordinates on every frame.
*   **Visual Synchronization**: Map rotation transitions (CSS `transition`) should be `none` during active stabilization to ensure the visual state perfectly matches the ground-relative calculations.
*   **Symbology**: Uses a top-down helicopter silhouette for ownship and simplified, non-standard symbology as high-contrast visual anchors for tracking experiments.
*   **Projection & Math**: Uses Mercator-based tile mapping with **WGS84 Geodesic math** for distance and bearing calculations (`utils/geo.ts`). `MapDisplay.tsx` handles the conversion from World Coordinates (Meters) -> Mercator -> Screen (Pixels). **Note**: Ghosting distance and boundary clipping MUST be calculated relative to the parent viewport dimensions (`mapContainerRef.current?.parentElement`), as the `MapContainer` itself is oversized for tile buffering.
*   **Offline Resilience**: Dynamic loading and caching of dark-mode geographic tiles (CartoDB) via Service Worker for simulation stability.

### 2. Radial Interaction Lab (Pie Menu)
The Pie Menu is the primary research tool for testing spatial memory and rapid release tasking.
*   **Activation Delay**: Uses an emerald "Progress Ring" with `indicatorDelay` to signal menu opening.
*   **Interaction Paradigm**: Uses a "Pointer-Release" selection system. Highlighting sectors triggers haptic "ticks" via `navigator.vibrate` for tactile feedback.
*   **Safety (Ghost Buster)**: Prevents mobile "double-trigger" issues by ignoring emulated mouse events that follow touch events. **Crucial**: Always prioritize `PointerEvents` and use CSS `touch-action: none` on interactive canvases.

### 3. Smart Command Bar (Tactical Scratchpad)
Combines NLP-style input with navigation projection tools.
*   **Swipe-to-Execute**: High-list items in the palette support a "Swipe Right" gesture (using Framer Motion `drag`) to trigger actions instantly without the primary button.
*   **Drag-to-Map**: Command results (like coordinates or entities) can be dragged directly onto the map as `application/json` payloads, where `MapDisplay` resolves the drop into tactical actions.
*   **Math & Trig**: Native support for degrees (e.g., `cos45`). Math parser is resilient to missing parentheses and integrates **WGS84 Earth Radius** for accurate unit conversions.
*   **Fuzzy Search**: Implements generalized fuzzy search (via `fuse.js`) for finding entities and registry commands.

### 4. Info Panels & Telemetry
*   **Dynamic Anchoring**: Panels can be repositioned to any corner (`TL`, `TR`, `BL`, `BR`). 
*   **Stacking Guard**: In the `BR` corner, `OwnshipPanel` must stack vertically above the `TargetPanel`.
*   **Declutter (DET)**: A boolean state that toggles between full telemetry and "high-importance only" views.

---

## Agent & Developer Workflow

### 🚀 Parallel Branching (Git Worktree)
This codebase supports working on multiple branches simultaneously via **Git Worktrees**.
*   **Benefit**: Allows an agent to have `main` and a feature branch (e.g., `scratchpad`) checked out in separate directories.
*   **Workflow**: Use `git worktree add ../FakeMS-fix branch-name` to create a parallel workspace. This avoids the need to stash/commit when context switching.

### 🏗️ Build & CI/CD Awareness
*   **Dependency Management**: Always run `npm install` after a merge/pull. The project relies on `framer-motion` and `mathjs`, which can cause CI/CD failures if the lockfile or environment is out of sync.
*   **Deployment**: GitHub Pages is temporarily disabled by owner decision. Use the central SIGMA Cloudflare workflow for Dev. Do not re-enable Pages or bump versions to trigger a publication.

### 🛡️ Code Consistency Rules
*   **Pointer Events**: Never use `mousedown/mouseup` alone. Use `PointerEvent` to ensure cross-platform compatibility (Touch + Mouse).
*   **Memoization**: Map layers must be memoized. A frame drop during a 360-degree rotation breaks the HMI "feel."
*   **Z-Index**: Keep `CommandPalette` at the highest level (`z-[100]`), followed by `Sidebars/TopBars` (`z-50`).
*   **React Strict Mode / State Closures**: When deriving geographic coordinate shifts (or any mathematical delta) inside a `useEffect`, do not chain multiple specific `setState` calls inside a hook closure like `setOwnship(prev => { ... setEntities(...) })`. React 18 tests pure functions by firing them twice, causing compounding math shifts. Decouple your state updates, and use a `useRef` (like `lastOriginRef`) to construct idempotent deltas.
*   **Stabilization Performance (HUP)**: To maintain the ownship's screen position during continuous heading changes in `HEADING-UP` mode, avoid updating global `panOffset` state on every frame via Leaflet `move` events. Instead, derive the center from the internal `panOffset` and map rotation.
*   **Rotation Math**: Stabilization requires counter-rotating the user's `panOffset` by `+deltaDeg` (or just `deltaDeg`) relative to the map rotation to compensate for the Leaflet y-axis inversion versus screen CSS coordinates. 
*   **Transition Lock**: Never use CSS animations/transitions on the `MapContainer` during continuous stabilization, as the 300ms delay causes perceived drift and "orbiting" behavior.

*   **Ghost Tracker Stability**: The `GhostTracker` (or any viewport-wide overlays) must remain as a stable, high-level child of the `MapDisplay` to prevent unnecessary re-mounting and event listener churn during ownship position updates.
*   **Recenter Coordination**: Manual recovery actions (sidebar button, ghost click) must trigger a coordinated sequence via `App.tsx`: Glide to target $\rightarrow$ Stabilize to `HELICO` $\rightarrow$ Restore previous orientation (NUP/HUP). Avoid raw `setStabMode` calls for recovery.

## Codebase Structure
*   `components/`: Core HMI elements (Map, PieMenu, Sidebar, InfoPanels).
*   `utils/CommandRegistry.ts`: Central registry for Smart Command Bar logic.
*   `types.ts`: Shared interfaces for entity states and interface settings.

## SIGMA SDK adoption

FakeMS is the Bootstrap HMI reference. Preserve the existing layout, gestures, feedback, and observable behavior. Update reusable behavior in the versioned SIGMA packages, and keep FakeMS's layout, action catalogs, simulation and state here. Follow the shared HMI and applicable runtime contract rules before changing any integration. [SIGMA agent instructions](https://github.com/Flightworks/Sigma/blob/main/AGENTS.md) · [SDK adoption guide](docs/06-sigma-sdk.md)

## Cross-repository SDK feedback workflow

The canonical cross-repository workflow is documented in [SIGMA AGENTS.md](https://github.com/Flightworks/Sigma/blob/main/AGENTS.md#cross-repository-sdk-feedback-workflow). Apply it when deciding whether a change belongs in this app or the SDK. In particular, link shared SDK requests to SIGMA, keep application-only behavior here, and record the SDK version and integration evidence for each affected adoption. Retain FakeMS-specific HMI reference and regression requirements. All shared SDK evaluation examples must remain synthetic and non-operational.

## Post-merge integration deployment

When merging to main, the merging agent must arrange a central Dev rebuild and publication from the SIGMA main branch, using the current main revisions of the three paired repositories. PR updates run tests only. No polling or deployment credentials in this repository. Follow the central SIGMA AGENTS.md deployment handoff. Batch related merges only when coordinated. Record the deployment evidence or report **Dev deployment pending** with the blocker and next action in the issue/PR and handoff. Never infer deployment from a successful merge or CI. Stable promotion requires explicit owner approval after Dev validation. The existing public GitHub Pages workflow remains independent and must not be changed by this process.
