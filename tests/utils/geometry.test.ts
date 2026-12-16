import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS, ORIGIN_SHIFT, getDestinationPoint, latLonToMeters, metersToLatLon, projectPoint, bearingBetween, distanceBetween } from '../../utils/geo';
import { linePositions, mapOffset } from '../../utils/navigation';

const degreeMetres = EARTH_RADIUS * Math.PI / 180;

describe('local map offsets and screen projection', () => {
  it('scales east by latitude and takes the short step across the antimeridian', () => {
    const north = mapOffset({ lat: 0, lon: 0 }, { lat: 1, lon: 0 });
    const east = mapOffset({ lat: 0, lon: 0 }, { lat: 0, lon: 1 });
    expect(north.x).toBeCloseTo(0, 6);
    expect(north.y).toBeCloseTo(degreeMetres, 4);
    expect(east.y).toBeCloseTo(0, 6);
    expect(east.x).toBeCloseTo(degreeMetres, 4);
    expect(mapOffset({ lat: 60, lon: 0 }, { lat: 60, lon: 1 }).x).toBeCloseTo(degreeMetres * Math.cos(60 * Math.PI / 180), 4);
    expect(mapOffset({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }).x).toBeCloseTo(2 * degreeMetres, 3);
    expect(mapOffset({ lat: 0, lon: -179 }, { lat: 0, lon: 179 }).x).toBeCloseTo(-2 * degreeMetres, 3);
  });

  it('projects cardinal bearings in the local x-east y-north plane', () => {
    const start = { x: 5, y: -2 };
    const north = projectPoint(start, 0, 10);
    const south = projectPoint(start, 180, 10);
    const west = projectPoint(start, 270, 10);
    expect(north.x).toBeCloseTo(5, 8);
    expect(north.y).toBeCloseTo(8, 8);
    expect(south.y).toBeCloseTo(-12, 8);
    expect(west.x).toBeCloseTo(-5, 8);
    expect(west.y).toBeCloseTo(-2, 8);
  });

  it('unwraps a route line so a short antimeridian crossing stays continuous', () => {
    expect(linePositions([
      { lat: 0, lon: 170 },
      { lat: 1, lon: 175 },
      { lat: 2, lon: -175 },
    ], 170)).toEqual([[0, 170], [1, 175], [2, 185]]);
  });
});

describe('geodesic helpers', () => {
  it('moves one degree east at the equator and farther in longitude at 60°N', () => {
    const east = getDestinationPoint(0, 10, degreeMetres, 90);
    expect(east.lat).toBeCloseTo(0, 6);
    expect(east.lon).toBeCloseTo(11, 6);
    const high = getDestinationPoint(60, 10, degreeMetres, 90);
    expect(high.lat).toBeCloseTo(60, 6);
    expect(high.lon - 10).toBeCloseTo(2, 6);
    const south = getDestinationPoint(1, 2, degreeMetres, 180);
    expect(south.lat).toBeCloseTo(0, 6);
    expect(south.lon).toBeCloseTo(2, 6);
    expect(getDestinationPoint(4, 5, 0, 45)).toEqual({ lat: 4, lon: 5 });
  });

  it('measures the short antimeridian distance and its east or west bearing', () => {
    expect(distanceBetween(0, 179, 0, -179)).toBeCloseTo(2 * degreeMetres, 3);
    expect(bearingBetween(0, 179, 0, -179)).toBeCloseTo(90, 6);
    expect(bearingBetween(0, -179, 0, 179)).toBeCloseTo(270, 6);
    expect(distanceBetween(0, 179, 0, -179)).toBeLessThan(degreeMetres * 90);
  });

  it('round-trips Mercator metres, including the dateline and the southern hemisphere', () => {
    expect(latLonToMeters(0, 180).x).toBeCloseTo(ORIGIN_SHIFT, 4);
    expect(latLonToMeters(0, -180).x).toBeCloseTo(-ORIGIN_SHIFT, 4);
    const south = latLonToMeters(-45, 20);
    expect(south.y).toBeLessThan(0);
    const back = metersToLatLon(south.x, south.y);
    expect(back.lat).toBeCloseTo(-45, 6);
    expect(back.lon).toBeCloseTo(20, 6);
  });
});
