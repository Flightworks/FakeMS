import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parseWaypointPosition, useLocalWaypoints } from '../../utils/waypoints';

afterEach(() => localStorage.clear());

describe('local waypoints', () => {
  it('accepts only decimal degrees inside the geographic range', () => {
    expect(parseWaypointPosition('34.045', '-118.230')).toEqual({ lat: 34.045, lon: -118.23 });
    expect(parseWaypointPosition('91', '0')).toBeNull();
    expect(parseWaypointPosition('0', '-181')).toBeNull();
    expect(parseWaypointPosition('34N', '-118')).toBeNull();
  });

  it('keeps a saved identity and ignores a broken store', () => {
    const saved = [{ id: 'wp-keep', label: 'Delta', position: { lat: 1, lon: 2 }, provenance: 'local' }];
    localStorage.setItem('fakems.local-waypoints.v1', JSON.stringify(saved));
    const first = renderHook(() => useLocalWaypoints());
    expect(first.result.current[0]).toEqual(saved);
    first.unmount();

    localStorage.setItem('fakems.local-waypoints.v1', '{not json');
    const fallback = renderHook(() => useLocalWaypoints());
    expect(fallback.result.current[0].map(waypoint => waypoint.id)).toEqual(['wp-1', 'wp-2']);
    expect(fallback.result.current[0].every(waypoint => waypoint.provenance === 'local')).toBe(true);
  });
});
