import { useEffect, useState } from 'react';
import { isGeoPosition } from '@flightworks/sigma-contracts';
import { EntityType, type Entity } from '../types';
import type { Position } from '../types';

export interface LocalWaypoint {
  id: string;
  label: string;
  position: Position;
  provenance: 'local';
}

export type DisplayWaypoint = LocalWaypoint | (Omit<LocalWaypoint, 'provenance'> & {
  provenance: 'received';
});

export type WaypointAction = 'details' | 'edit' | 'move' | 'delete';

export function airportRouteWaypoint(entity: Entity): LocalWaypoint | undefined {
  if (entity.type !== EntityType.AIRPORT) return undefined;
  return { id: `wp-airport-${entity.id}`, label: entity.label, position: entity.position, provenance: 'local' };
}

const STORAGE_KEY = 'fakems.local-waypoints.v1';
export const initialWaypoints: readonly LocalWaypoint[] = [
  { id: 'wp-1', label: 'G01', position: { lat: 34.1, lon: -118.2 }, provenance: 'local' },
  { id: 'wp-2', label: 'BRAVO', position: { lat: 34.08, lon: -118.15 }, provenance: 'local' },
];

export const MAX_WAYPOINT_LABEL_LENGTH = 40;

export function parseWaypointPosition(latitude: string, longitude: string): Position | null {
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  if (!decimal.test(latitude.trim()) || !decimal.test(longitude.trim())) return null;
  const lat = Number(latitude);
  const lon = Number(longitude);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export function isLocalWaypoint(value: unknown): value is LocalWaypoint {
  if (!value || typeof value !== 'object') return false;
  const waypoint = value as Partial<LocalWaypoint>;
  return waypoint.provenance === 'local' && typeof waypoint.id === 'string' && waypoint.id.startsWith('wp-')
    && typeof waypoint.label === 'string' && waypoint.label.trim().length > 0
    && waypoint.label.length <= MAX_WAYPOINT_LABEL_LENGTH
    && isGeoPosition(waypoint.position);
}

export function readStoredWaypoints(storageKey: string): LocalWaypoint[] | undefined {
  const saved = localStorage.getItem(storageKey);
  if (saved === null) return;
  const value: unknown = JSON.parse(saved);
  if (!Array.isArray(value) || !value.every(isLocalWaypoint)) throw new TypeError('Invalid saved waypoints');
  return [...new Map(value.map(waypoint => [waypoint.id, waypoint])).values()];
}

function loadWaypoints(storageKey: string, seed: boolean): LocalWaypoint[] {
  try {
    return readStoredWaypoints(storageKey) ?? (seed ? [...initialWaypoints] : []);
  } catch {
    return (seed ? [...initialWaypoints] : []);
  }
}

export function useLocalWaypoints(storageKey = STORAGE_KEY, seed = true, enabled = true) {
  const [waypoints, setWaypoints] = useState(() => enabled ? loadWaypoints(storageKey, seed) : []);

  const [storageFailed, setStorageFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(waypoints));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }, [waypoints, storageKey, enabled]);

  return [waypoints, setWaypoints, storageFailed] as const;
}
