import { describe, expect, it } from 'vitest';
import { formatLeg, linePositions, navigationLeg } from '../../utils/navigation';

describe('Direct-To and route leg estimates', () => {
  it('uses true bearing, nautical miles and minutes at constant speed', () => {
    const leg = navigationLeg({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }, 120)!;
    expect(leg.bearingDeg).toBeCloseTo(90);
    expect(leg.distanceNm).toBeCloseTo(60.108, 2);
    expect(leg.etaMinutes).toBeCloseTo(30.054, 2);
    expect(formatLeg(leg)).toContain('90° true');
  });

  it('reports an undefined bearing for coincident points and no ETA at zero speed', () => {
    const point = { lat: 1, lon: 2 };
    expect(navigationLeg(point, point, 0)).toEqual({ distanceNm: 0, bearingDeg: null, etaMinutes: null });
    expect(navigationLeg(point, { lat: 91, lon: 0 }, 100)).toBeNull();
    expect(navigationLeg(point, { lat: 1, lon: 3 }, Infinity)?.etaMinutes).toBeNull();
  });

  it('keeps the short line across the antimeridian and computes the eastbound leg', () => {
    const from = { lat: 0, lon: 179.5 };
    const to = { lat: 0, lon: -179.5 };
    expect(linePositions([from, to], 179)).toEqual([[0, 179.5], [0, 180.5]]);
    expect(navigationLeg(from, to, 60)?.bearingDeg).toBeCloseTo(90);
  });
});
