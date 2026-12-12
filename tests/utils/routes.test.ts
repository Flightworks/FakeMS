import { describe, expect, it } from 'vitest';
import { appendRouteWaypoint, insertRouteWaypoint, moveRouteStop, parseRoutes, removeWaypointFromRoutes, resolveRoute } from '../../utils/routes';
import type { LocalWaypoint } from '../../utils/waypoints';

const a: LocalWaypoint = { id: 'wp-a', label: 'A', position: { lat: 0, lon: 1 }, provenance: 'local' };
const b: LocalWaypoint = { id: 'wp-b', label: 'B', position: { lat: 0, lon: 2 }, provenance: 'local' };
const route = { id: 'route-1', name: 'Example', waypointIds: [a.id, b.id, a.id] };

describe('local routes', () => {
  it('round-trips an ordered list of references and rejects RX references and invalid records', () => {
    expect(parseRoutes(JSON.parse(JSON.stringify([route])))).toEqual([route]);
    expect(parseRoutes([null, { ...route, name: '' }, {
      ...route, waypointIds: [b.id, 'uci:rx', 12, a.id],
    }])).toEqual([{ ...route, waypointIds: [b.id, a.id] }]);
    expect(resolveRoute(route, [a, b])).toEqual([a, b, a]);
  });

  it('restores fixed objects and resolves shared waypoint references only while available', () => {
    const fix = {...a, id:'wp-fix-1', label:'Base'};
    const shared = {...b, id:'rx-wp-123'};
    const [saved] = parseRoutes([{...route, waypointIds:[shared.id,fix.id], fixes:[fix,a]}]);
    expect(saved.fixes).toEqual([fix]);
    expect(resolveRoute(saved,[shared])).toEqual([shared,fix]);
    expect(resolveRoute(saved,[])).toEqual([fix]);
  });

  it('reorders without mutating the route and removes all references to a deleted waypoint', () => {
    expect(moveRouteStop(route.waypointIds, 1, 0)).toEqual([b.id, a.id, a.id]);
    expect(moveRouteStop(route.waypointIds, 0, -1)).toBe(route.waypointIds);
    expect(removeWaypointFromRoutes([route], a.id)).toEqual([{ ...route, waypointIds: [b.id] }]);
    expect(route.waypointIds).toEqual([a.id, b.id, a.id]);
  });

  it('inserts into the selected occurrence of a leg and rejects adjacent duplicates', () => {
    expect(appendRouteWaypoint(route, b.id).waypointIds).toEqual([a.id, b.id, a.id, b.id]);
    expect(appendRouteWaypoint(route, a.id)).toBe(route);
    expect(appendRouteWaypoint(route, 'received:point')).toBe(route);
    expect(insertRouteWaypoint(route, 1, 'wp-c').waypointIds).toEqual([a.id, b.id, 'wp-c', a.id]);
    expect(insertRouteWaypoint(route, 1, b.id)).toBe(route);
    expect(insertRouteWaypoint(route, 2, 'wp-c')).toBe(route);
    expect(insertRouteWaypoint(route, 0.5, 'wp-c')).toBe(route);
    expect(route.waypointIds).toEqual([a.id, b.id, a.id]);
  });
});
