import { describe, expect, it } from 'vitest';
import {
  DENSE_SURFACE_TRACKS,
  FULL_LABEL_SEPARATION_PX,
  NUMBER_LABEL_SEPARATION_PX,
  SYNTHETIC_SURFACE_TRACKS,
  VECTOR_PIXELS_PER_KNOT,
  amplifierVisibility,
  surfaceScreenOffsets,
} from '../../utils/surfaceTracks';

describe('surface track display', () => {
  it('keeps the short vector scale that fits a phone', () => {
    expect(VECTOR_PIXELS_PER_KNOT).toBe(1.5);
    expect(28 * VECTOR_PIXELS_PER_KNOT).toBe(42);
  });

  it('places the four demo contacts on the existing corners', () => {
    const points = surfaceScreenOffsets(1024, 768, 4);
    expect(points).toEqual([
      { x: 512 - 115, y: 384 - 100 },
      { x: 512 + 115, y: 384 - 100 },
      { x: 512 - 115, y: 384 + 100 },
      { x: 512 + 115, y: 384 + 100 },
    ]);
  });

  it('drops amplifiers when contacts sit on top of each other', () => {
    const spaced = [{ x: 0, y: 0 }, { x: FULL_LABEL_SEPARATION_PX, y: 0 }];
    expect(amplifierVisibility(0, spaced)).toBe('full');
    const numbered = [{ x: 0, y: 0 }, { x: NUMBER_LABEL_SEPARATION_PX, y: 0 }];
    expect(amplifierVisibility(0, numbered)).toBe('number');
    const stacked = [{ x: 0, y: 0 }, { x: 24, y: 0 }];
    expect(amplifierVisibility(0, stacked)).toBe('symbol');
    expect(amplifierVisibility(0, stacked, true)).toBe('full');
  });

  it('packs a denser set with a readable grid and one tight cluster', () => {
    const count = SYNTHETIC_SURFACE_TRACKS.length + DENSE_SURFACE_TRACKS.length;
    const points = surfaceScreenOffsets(1024, 768, count);
    expect(points).toHaveLength(12);
    expect(DENSE_SURFACE_TRACKS.filter(track => track.speed === 0)).toHaveLength(3);
    const cluster = points.slice(-3);
    const clusterGap = Math.hypot(cluster[1].x - cluster[0].x, cluster[1].y - cluster[0].y);
    expect(clusterGap).toBeLessThan(NUMBER_LABEL_SEPARATION_PX);
    const gridGap = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
    expect(gridGap).toBeGreaterThanOrEqual(FULL_LABEL_SEPARATION_PX);
    for (const point of points) {
      expect(point.x).toBeGreaterThan(24);
      expect(point.x).toBeLessThan(1000);
      expect(point.y).toBeGreaterThan(24);
      expect(point.y).toBeLessThan(744);
    }
  });
});
