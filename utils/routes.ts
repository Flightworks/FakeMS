import { useState } from 'react';
import { isLocalWaypoint, MAX_WAYPOINT_LABEL_LENGTH, type LocalWaypoint } from './waypoints';

export interface LocalRoute {
  id: string;
  name: string;
  waypointIds: string[];
  fixes?: LocalWaypoint[];
}

const STORAGE_KEY = 'fakems.local-routes.v1';
export const MAX_ROUTE_NAME_LENGTH = MAX_WAYPOINT_LABEL_LENGTH;

export function createLocalRoute(routes: readonly LocalRoute[]): LocalRoute {
  const id = `route-${crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
  const names = new Set(routes.map(route => route.name));
  let number = routes.length + 1;
  while (names.has(`Route ${number}`)) number += 1;
  return { id, name: `Route ${number}`, waypointIds: [] };
}

export function parseRoutes(input: unknown): LocalRoute[] {
  if (!Array.isArray(input)) return [];
  const routes = new Map<string, LocalRoute>();
  for (const value of input) {
    if (!value || typeof value !== 'object') continue;
    const { id, name, waypointIds, fixes } = value as Partial<LocalRoute>;
    if (typeof id !== 'string' || !id.startsWith('route-') || typeof name !== 'string'
      || !name.trim() || name.length > MAX_ROUTE_NAME_LENGTH || !Array.isArray(waypointIds)) continue;
    const ids = waypointIds.filter((key): key is string =>
      typeof key === 'string' && /^(wp-|rx-wp-|uci:[a-f0-9-]{36})/.test(key));
    const valid = Array.isArray(fixes) ? fixes.filter(isLocalWaypoint)
      .filter(fix => fix.id.startsWith('wp-fix-') && ids.includes(fix.id)) : [];
    routes.set(id, { id, name: name.trim(), waypointIds: ids, ...(valid.length && { fixes: valid }) });
  }
  return [...routes.values()];
}

export function resolveRoute(route: LocalRoute | undefined, waypoints: readonly LocalWaypoint[]) {
  const byId = new Map([...waypoints, ...(route?.fixes ?? [])].map(point => [point.id, point]));
  return route?.waypointIds.map(id => byId.get(id)).filter((point): point is LocalWaypoint => !!point) ?? [];
}

export function appendRouteWaypoint(route: LocalRoute, waypointId: string): LocalRoute {
  if (!waypointId.startsWith('wp-') || route.waypointIds.at(-1) === waypointId) return route;
  return { ...route, waypointIds: [...route.waypointIds, waypointId] };
}

export function insertRouteWaypoint(route: LocalRoute, legIndex: number, waypointId: string): LocalRoute {
  const { waypointIds } = route;
  if (!Number.isInteger(legIndex) || legIndex < 0 || legIndex >= waypointIds.length - 1
    || !waypointId.startsWith('wp-') || waypointIds[legIndex] === waypointId
    || waypointIds[legIndex + 1] === waypointId) return route;

  const insertionIndex = legIndex + 1;
  return {
    ...route,
    waypointIds: [...waypointIds.slice(0, insertionIndex), waypointId, ...waypointIds.slice(insertionIndex)],
  };
}

export function moveRouteStop(ids: string[], from: number, to: number) {
  if (from < 0 || from >= ids.length || to < 0 || to >= ids.length) return ids;
  const result = [...ids];
  const [id] = result.splice(from, 1);
  result.splice(to, 0, id);
  return result;
}

export function removeWaypointFromRoutes(routes: LocalRoute[], id: string) {
  return routes.map(route => route.waypointIds.includes(id)
    ? { ...route, waypointIds: route.waypointIds.filter(waypointId => waypointId !== id) } : route);
}

export function useLocalRoutes(storageKey = STORAGE_KEY) {
  const [routes, setRoutes] = useState(() => {
    try {
      return parseRoutes(JSON.parse(localStorage.getItem(storageKey) ?? 'null'));
    } catch {
      return [];
    }
  });
  const [storageFailed, setStorageFailed] = useState(false);
  function saveRoutes(next: LocalRoute[]) {
    setRoutes(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }
  return { routes, saveRoutes, storageFailed };
}

export function newRoute(routes: LocalRoute[], waypointIds: string[] = []): LocalRoute {
  const id = `route-${crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
  let number = routes.length + 1;
  while (routes.some(route => route.name === `Route ${number}`)) number++;
  return { id, name: `Route ${number}`, waypointIds };
}

// Stable IDs allow a deleted sample route to reuse its local points, including user edits.
export const sampleStops: LocalWaypoint[] = [
  { id: 'wp-demo-west', label: 'WEST', position: { lat: 34.005, lon: -118.53 }, provenance: 'local' },
  { id: 'wp-demo-north', label: 'NORTH', position: { lat: 34.26, lon: -118.34 }, provenance: 'local' },
  { id: 'wp-demo-east', label: 'EAST', position: { lat: 33.935, lon: -117.985 }, provenance: 'local' },
];
