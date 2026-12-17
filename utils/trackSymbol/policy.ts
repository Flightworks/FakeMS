import { VECTOR_PIXELS_PER_KNOT } from '../surfaceTracks';

/**
 * FakeMS presentation preset for the track-symbol composer.
 * Colors, the radar diamond and the square size continue the issue #24 experiment.
 * The composer reads this object and does not hard-code a second palette.
 * APP-6, OMS, UCI and CAL conformity remain unestablished.
 */
export interface TrackSymbolPolicy {
  fill: string;
  strokeWidth: number;
  unavailableColor: string;
  vectorPxPerKnot: number;
  vectorMaxPx: number;
  narrowViewportPx: number;
  center: number;
  square: { x: number; y: number; width: number; height: number };
  airRadius: number;
  ground: { x: number; y: number; width: number; height: number };
  selectionSquare: { x: number; y: number; width: number; height: number };
  selectionAirRadius: number;
  selectionGround: { x: number; y: number; width: number; height: number };
  identityLabel: { x: number; y: number };
  speedLabel: { x: number; y: number };
  identifications: Record<string, { color: string; code: string }>;
  /** Verified environment value → local domain it agrees with. */
  environmentDomain: Record<string, 'Air' | 'Surface' | 'Ground'>;
  domains: readonly string[];
  /** Foundation plot kinds whose domain is explicit in this preset. */
  trackKinds: Record<string, 'Air' | 'Surface' | 'Ground'>;
  /** Track-like kinds with no verified symbol. They must not borrow another frame. */
  unverifiedTrackKinds: readonly string[];
  /** Plot kinds that are not tracks. */
  notTrackKinds: readonly string[];
  radarSensor: string;
  plainSensors: readonly string[];
  droppedDash: string;
  unrecognizedDash: string;
  statusDash: string;
  confirmedStatus: string;
  droppedStatus: string;
}

export const fakeMsTrackSymbolPolicy: TrackSymbolPolicy = {
  fill: '#020617',
  strokeWidth: 2,
  unavailableColor: '#94a3b8',
  vectorPxPerKnot: VECTOR_PIXELS_PER_KNOT,
  vectorMaxPx: 70,
  narrowViewportPx: 360,
  center: 24,
  square: { x: 18, y: 18, width: 12, height: 12 },
  airRadius: 7,
  ground: { x: 16, y: 20, width: 16, height: 8 },
  selectionSquare: { x: 14, y: 14, width: 20, height: 20 },
  selectionAirRadius: 12,
  selectionGround: { x: 12, y: 16, width: 24, height: 16 },
  identityLabel: { x: 35, y: 15 },
  speedLabel: { x: 35, y: 42 },
  identifications: {
    Neutral: { color: '#4ade80', code: 'N' },
    Hostile: { color: '#f87171', code: 'H' },
    Suspect: { color: '#fb923c', code: 'S' },
    Unknown: { color: '#ffffff', code: 'U' },
    // Friend already exists on local scenario tracks. It is not an AIS fixture color.
    Friend: { color: '#38bdf8', code: 'F' },
  },
  environmentDomain: { SEA_SURFACE: 'Surface' },
  domains: ['Air', 'Surface', 'Ground'],
  trackKinds: { 'ais-vessel': 'Surface', 'air-track': 'Air' },
  unverifiedTrackKinds: ['mission-track'],
  notTrackKinds: ['waypoint', 'airfield', 'runway', 'reference-point'],
  radarSensor: 'RADAR',
  plainSensors: ['AIS'],
  droppedDash: '4 2.5',
  unrecognizedDash: '3 2',
  statusDash: '1.5 2',
  confirmedStatus: 'CONFIRMED',
  droppedStatus: 'DROPPED',
};
