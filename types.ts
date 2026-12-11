import { MapMode } from '@flightworks/sigma-map/stabilization';
export { MapMode, StabMode } from '@flightworks/sigma-map/stabilization';
export type { ScratchpadHistoryEntry as HistoryEntry } from '@flightworks/sigma-command/scratchpad-palette';

export enum NavMode {
  REAL = 'REAL',
  SIM = 'SIM',
}

export enum EntityType {
  OWNSHIP = 'OWNSHIP',
  WAYPOINT = 'WAYPOINT',
  SURFACE_TRACK = 'SURFACE_TRACK',
  SCENARIO_TRACK = 'SCENARIO_TRACK',
  ENEMY = 'ENEMY',
  FRIENDLY = 'FRIENDLY',
  AIRPORT = 'AIRPORT'
}

export const trackDomains = ['Air', 'Surface', 'Ground'] as const;
export const trackIdentifications = ['Unknown', 'Suspect', 'Hostile', 'Friend', 'Neutral'] as const;
export interface TrackPresentation {
  domain: typeof trackDomains[number];
  identification: typeof trackIdentifications[number];
}

export interface Position {
  lat: number;
  lon: number;
}

export interface Entity {
  id: string;
  type: EntityType;
  position: Position;
  label: string;
  trackPresentation?: TrackPresentation;

  // Kinematics
  heading?: number;      // Current Heading (Degrees True)
  targetHeading?: number;// Desired Heading (Degrees True)
  turnRate?: number;     // Degrees per second
  speed?: number;        // Current Speed (Knots)
  targetSpeed?: number;  // Desired Speed (Knots)
  acceleration?: number; // Knots per second

  altitude?: number;     // Current Altitude (Feet)
  continuousTurn?: 'L' | 'R' | null; // orbit left or right indefinitely

  // Navigation
  waypoints?: Position[]; // List of coordinates to follow

  metadata?: Record<string, string | number>;
}

export interface SystemStatus {
  radar: boolean;
  adsb: boolean;
  ais: boolean;
  eots: boolean; // Electro-Optical Targeting System
}

export type OwnshipPanelPos = 'BL' | 'TL' | 'BR' | 'TR';

export interface PrototypeSettings {
  // Gestures
  tapThreshold: number;      // ms
  indicatorDelay: number;    // ms
  longPressDuration: number; // ms
  jitterTolerance: number;   // pixels
  // Visuals
  uiScale: number;           // Multiplier
  glowIntensity: number;     // 0-1
  animationSpeed: number;    // ms (base duration)
  mapDim: number;            // 0-1
  hapticEnabled: boolean;
  // Ownship Panel Prototyping
  ownshipPanelPos: OwnshipPanelPos;
  ownshipPanelScale: number;
  ownshipPanelOpacity: number;
  ownshipShowCoords: boolean;
  ownshipShowDetails: boolean; // Declutter toggle for Speed/Alt/Hdg
  // Track Management
  showSpeedVectors: boolean;   // Velocity leaders for entities
  stabAutoGndOnPan: boolean;
  stabFreezeHeadingDrop: boolean;
  stabSnapRecenter: boolean;
  stabRecenterOnOrientSwitch: boolean;
  stabAutoRecenterDelay: number;  // 0=OFF, 5000/10000/15000 ms
  stabSmoothUnfreeze: boolean;    // Animate map rotation on GND->HELICO
  stabMaintainScreenPosOnOrient: boolean;
}

export interface AppState {
  ownship: Entity;
  entities: Entity[];
  mapMode: MapMode;
  selectedEntityId: string | null;
  systems: SystemStatus;
  sidebarOpen: boolean;
  zoomLevel: number; // Scale factor
  prototypeSettings: PrototypeSettings;
}
