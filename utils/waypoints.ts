import { useEffect, useState } from 'react';
import { isGeoPosition } from '@flightworks/sigma-contracts';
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

const STORAGE_KEY = 'fakems.local-waypoints.v1';
const INITIAL_WAYPOINTS: LocalWaypoint[] = [
  { id: 'wp-1', label: 'G01', position: { lat: 34.1, lon: -118.2 }, provenance: 'local' },
  { id: 'wp-2', label: 'BRAVO', position: { lat: 34.08, lon: -118.15 }, provenance: 'local' },
];

export const MAX_WAYPOINT_LABEL_LENGTH = 40;

export function newLocalWaypoint(position: Position, label?: string): LocalWaypoint {
  const suffix = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
  return { id: `wp-${suffix}`, label: label ?? `WP-${suffix.slice(0, 5).toUpperCase()}`, position, provenance: 'local' };
}

export function parseWaypointPosition(latitude: string, longitude: string): Position | null {
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  if (!decimal.test(latitude.trim()) || !decimal.test(longitude.trim())) return null;
  const lat = Number(latitude);
  const lon = Number(longitude);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

function isLocalWaypoint(value: unknown): value is LocalWaypoint {
  if (!value || typeof value !== 'object') return false;
  const waypoint = value as Partial<LocalWaypoint>;
  return waypoint.provenance === 'local' && typeof waypoint.id === 'string' && waypoint.id.startsWith('wp-')
    && typeof waypoint.label === 'string' && waypoint.label.trim().length > 0
    && waypoint.label.length <= MAX_WAYPOINT_LABEL_LENGTH
    && isGeoPosition(waypoint.position);
}

function loadWaypoints(): LocalWaypoint[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (Array.isArray(saved) && saved.every(isLocalWaypoint)) {
      return [...new Map(saved.map(waypoint => [waypoint.id, waypoint])).values()];
    }
  } catch {
    // Storage can be unavailable or contain an invalid previous value.
  }
  return INITIAL_WAYPOINTS;
}

export function useLocalWaypoints() {
  const [waypoints, setWaypoints] = useState(loadWaypoints);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(waypoints));
    } catch {
      // The current session remains usable when storage is unavailable.
    }
  }, [waypoints]);

  return [waypoints, setWaypoints] as const;
}
