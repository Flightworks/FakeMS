import { afterEach, describe, expect, it } from 'vitest';
import { EntityType } from '../../types';
import { createLocalRoute, parseRoutes } from '../../utils/routes';
import { scenarioTrackPresentation } from '../../utils/scenarioTracks';
import { isSurfaceTrack, SYNTHETIC_SURFACE_TRACKS } from '../../utils/surfaceTracks';
import {
  airportRouteWaypoint, isLocalWaypoint, parseWaypointPosition, readStoredWaypoints, type LocalWaypoint,
} from '../../utils/waypoints';

const point = (patch: Partial<LocalWaypoint> = {}): LocalWaypoint => ({
  id: 'wp-1', label: 'ALPHA', position: { lat: 34, lon: -118 }, provenance: 'local', ...patch,
});

afterEach(() => localStorage.clear());

describe('waypoint and route records', () => {
  it('accepts geographic edges and rejects coordinates outside decimal degrees', () => {
    expect(parseWaypointPosition('90', '180')).toEqual({ lat: 90, lon: 180 });
    expect(parseWaypointPosition('-90', '-180')).toEqual({ lat: -90, lon: -180 });
    expect(parseWaypointPosition('+12.5', ' -0.25 ')).toEqual({ lat: 12.5, lon: -0.25 });
    expect(parseWaypointPosition('90.0001', '0')).toBeNull();
    expect(parseWaypointPosition('0', '180.0001')).toBeNull();
    expect(parseWaypointPosition('', '0')).toBeNull();
    expect(parseWaypointPosition('1e1', '0')).toBeNull();
  });

  it('keeps only complete local waypoints and the last copy of a repeated id', () => {
    expect(isLocalWaypoint(point({ label: 'A'.repeat(40), position: { lat: 90, lon: 180 } }))).toBe(true);
    expect(isLocalWaypoint(point({ label: 'A'.repeat(41) }))).toBe(false);
    expect(isLocalWaypoint(point({ label: '   ' }))).toBe(false);
    expect(isLocalWaypoint(point({ id: 'rx-wp-1' }))).toBe(false);
    expect(isLocalWaypoint({ ...point(), provenance: 'received' })).toBe(false);
    expect(isLocalWaypoint(point({ position: { lat: 91, lon: 0 } }))).toBe(false);

    const first = point({ label: 'FIRST' });
    const last = point({ label: 'LAST', position: { lat: 1, lon: 2 } });
    const other = point({ id: 'wp-2', label: 'SECOND' });
    localStorage.setItem('waypoints', JSON.stringify([first, other, last]));
    expect(readStoredWaypoints('waypoints')).toEqual([last, other]);
    expect(readStoredWaypoints('missing')).toBeUndefined();
    localStorage.setItem('waypoints', JSON.stringify([point({ id: 'apt-1' })]));
    expect(() => readStoredWaypoints('waypoints')).toThrow(TypeError);
    localStorage.setItem('waypoints', '{');
    expect(() => readStoredWaypoints('waypoints')).toThrow(SyntaxError);
  });

  it('turns an airport into a local route stop and leaves other entities alone', () => {
    expect(airportRouteWaypoint({
      id: 'apt-1', type: EntityType.AIRPORT, label: 'BASE', position: { lat: 33.94, lon: -118.4 },
    })).toEqual({ id: 'wp-airport-apt-1', label: 'BASE', position: { lat: 33.94, lon: -118.4 }, provenance: 'local' });
    expect(airportRouteWaypoint({
      id: 'en-1', type: EntityType.ENEMY, label: 'HOSTILE', position: { lat: 0, lon: 0 },
    })).toBeUndefined();
  });

  it('trims route names, drops invalid records and lets a repeated route id replace the earlier one', () => {
    expect(parseRoutes(null)).toEqual([]);
    const named = { id: 'route-1', name: '  North  ', waypointIds: ['wp-1', 'nope'] };
    expect(parseRoutes([named])).toEqual([{ id: 'route-1', name: 'North', waypointIds: ['wp-1'] }]);
    expect(parseRoutes([{ id: 'route-1', name: 'x'.repeat(41), waypointIds: [] }])).toEqual([]);
    const replacement = { id: 'route-1', name: 'Replacement', waypointIds: ['wp-2'] };
    expect(parseRoutes([named, replacement])).toEqual([replacement]);
  });

  it('names a new route from the current count and skips a name that is already taken', () => {
    const first = createLocalRoute([]);
    expect(first).toMatchObject({ name: 'Route 1', waypointIds: [] });
    expect(first.id.startsWith('route-')).toBe(true);
    const taken = { id: 'route-taken', name: 'Route 2', waypointIds: [] };
    expect(createLocalRoute([first, taken]).name).toBe('Route 3');
    expect(createLocalRoute([taken]).name).toBe('Route 3');
  });
});

describe('track presentation', () => {
  it('uses an explicit presentation, otherwise maps surface and air entities', () => {
    const hostile = SYNTHETIC_SURFACE_TRACKS[1];
    expect(isSurfaceTrack(hostile)).toBe(true);
    expect(scenarioTrackPresentation(hostile)).toEqual({ domain: 'Surface', identification: 'Hostile' });
    expect(scenarioTrackPresentation({
      ...hostile, trackPresentation: { domain: 'Ground', identification: 'Neutral' },
    })).toEqual({ domain: 'Ground', identification: 'Neutral' });
    expect(scenarioTrackPresentation({
      id: 'en-1', type: EntityType.ENEMY, label: 'HOSTILE', position: { lat: 0, lon: 0 },
    })).toEqual({ domain: 'Air', identification: 'Hostile' });
    expect(scenarioTrackPresentation({
      id: 'fr-1', type: EntityType.FRIENDLY, label: 'WING', position: { lat: 0, lon: 0 },
    })).toEqual({ domain: 'Air', identification: 'Friend' });
    expect(scenarioTrackPresentation({
      id: 'wp-1', type: EntityType.WAYPOINT, label: 'G01', position: { lat: 0, lon: 0 },
    })).toBeUndefined();
    expect(isSurfaceTrack({
      id: 'en-1', type: EntityType.ENEMY, label: 'HOSTILE', position: { lat: 0, lon: 0 },
    })).toBe(false);
  });
});
