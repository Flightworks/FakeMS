import { describe, expect, it } from 'vitest';
import { ingestSurfaceFixtures, parseSyntheticAisPlot, SYNTHETIC_SURFACE_TRACKS } from '../../utils/surfaceTracks';

const observedAt = '2026-12-03T08:00:00Z';
const sample = {
  kind: 'ais-vessel', source: 'synthetic', id: 'fixture-1', label: 'Demo vessel',
  position: { lat: 12, lon: 8 }, mmsi: '000000001', courseDeg: 90, speedKt: 14, observedAt,
};

describe('synthetic AIS fixture boundary', () => {
  it('accepts a Sigma fixture and delivers it through the local transport', () => {
    expect(parseSyntheticAisPlot(sample)).toEqual(sample);
    const tracks = ingestSurfaceFixtures(SYNTHETIC_SURFACE_TRACKS, observedAt);
    expect(tracks).toHaveLength(4);
    expect(tracks[0]).toMatchObject({ id: 'surface-201', speed: 12, heading: 25, observedAt });
  });

  it.each([
    { source: 'real' }, { kind: 'waypoint' }, { position: { lat: 99, lon: 0 } },
    { mmsi: 'demo' }, { courseDeg: 360 }, { speedKt: -1 }, { observedAt: 'bad' },
  ])('rejects invalid or non-synthetic input %o', patch => {
    expect(parseSyntheticAisPlot({ ...sample, ...patch })).toBeNull();
  });
});
