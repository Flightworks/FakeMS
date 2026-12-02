import { EntityType, type Entity } from '../types';

export type SurfaceClassification = 'neutral' | 'hostile' | 'suspect' | 'unknown';

export interface SurfaceTrack extends Entity {
  type: EntityType.SURFACE_TRACK;
  trackNumber: number;
  classification: SurfaceClassification;
  heading: number;
  speed: number;
}

export function isSurfaceTrack(entity: Entity): entity is SurfaceTrack {
  return entity.type === EntityType.SURFACE_TRACK;
}

// Fictional contacts near the default demonstration map center. These values are local fixtures.
export const SYNTHETIC_SURFACE_TRACKS: SurfaceTrack[] = [
  { id: 'surface-201', type: EntityType.SURFACE_TRACK, label: 'SIM 201', trackNumber: 201, classification: 'neutral', position: { lat: 34.28, lon: -118.51 }, heading: 25, speed: 12 },
  { id: 'surface-202', type: EntityType.SURFACE_TRACK, label: 'SIM 202', trackNumber: 202, classification: 'hostile', position: { lat: 34.28, lon: -117.98 }, heading: 105, speed: 20 },
  { id: 'surface-203', type: EntityType.SURFACE_TRACK, label: 'SIM 203', trackNumber: 203, classification: 'suspect', position: { lat: 33.83, lon: -118.53 }, heading: 260, speed: 28 },
  { id: 'surface-204', type: EntityType.SURFACE_TRACK, label: 'SIM 204', trackNumber: 204, classification: 'unknown', position: { lat: 33.83, lon: -117.97 }, heading: 0, speed: 0 },
];
