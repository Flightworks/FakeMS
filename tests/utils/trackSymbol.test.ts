import { describe, expect, it } from 'vitest';
import { createSurfaceFixtureMessage, ingestSurfaceFixtures, receivedSurfaceTrack, SYNTHETIC_SURFACE_TRACKS } from '../../utils/surfaceTracks';
import {
  fakeMsTrackSymbolPolicy, generateTrackSymbol, symbolInputFromSurfaceTrack, trackSymbolCatalog,
} from '../../utils/trackSymbol';

const observedAt = '2026-12-03T08:00:00Z';
const view = { rotation: 0, selected: false, showVector: true, detail: 'full' as const, viewportWidthPx: 1280 };

function modelOf(id: string) {
  const example = trackSymbolCatalog.find(item => item.id === id);
  if (!example) throw new Error(id);
  return generateTrackSymbol(example.input);
}

describe('track symbol generator', () => {
  it('matches the ingested AIS fixtures for the neutral and unknown contacts', () => {
    const tracks = ingestSurfaceFixtures(SYNTHETIC_SURFACE_TRACKS, observedAt);
    const neutral = symbolInputFromSurfaceTrack(tracks[0], view);
    const unknown = symbolInputFromSurfaceTrack(tracks[3], view);
    expect(neutral).toEqual(trackSymbolCatalog.find(item => item.id === 'surface-neutral')?.input);
    expect(unknown).toEqual(trackSymbolCatalog.find(item => item.id === 'surface-unknown')?.input);
    expect(tracks[0]).toMatchObject({ environment: 'SEA_SURFACE', entityStatus: 'CONFIRMED' });
  });

  it('keeps the square, the letters and the 1.5 px per knot line', () => {
    const neutral = modelOf('surface-neutral');
    const hostile = modelOf('surface-hostile');
    const suspect = modelOf('surface-suspect');
    const unknown = modelOf('surface-unknown');
    expect(neutral.frame).toMatchObject({ kind: 'square', color: '#4ade80', dash: undefined });
    expect(hostile.frame.color).toBe('#f87171');
    expect(suspect.frame.color).toBe('#fb923c');
    expect(unknown.frame.color).toBe('#ffffff');
    expect(neutral.amplifiers.map(item => item.text)).toEqual(['201 N', '12 kt']);
    expect(hostile.amplifiers.map(item => item.text)).toEqual(['202 H', '20 kt']);
    expect(suspect.amplifiers.map(item => item.text)).toEqual(['203 S', '28 kt']);
    expect(unknown.amplifiers.map(item => item.text)).toEqual(['204 U', '0 kt']);
    expect(unknown.vector).toBeNull();
    expect(neutral.vector).toMatchObject({ lengthPx: 18 });
    expect(neutral.ariaLabel).toBe('Simulated surface track 201, neutral, 12 knots');
    expect(unknown.ariaLabel).toBe('Simulated surface track 204, unknown, 0 knots');
  });

  it('starts a northbound line at the top edge of the square', () => {
    const model = generateTrackSymbol({
      ...trackSymbolCatalog[0].input, courseDeg: 0, speedKt: 10,
    });
    expect(model.vector).toEqual({ x1: 24, y1: 18, x2: 24, y2: 3, lengthPx: 15 });
  });

  it('turns the square into a diamond for radar and keeps the same line anchor', () => {
    const model = modelOf('surface-radar');
    expect(model.frame.kind).toBe('diamond');
    expect(model.frame.square).toMatchObject({ rotateDeg: 45, width: 12, height: 12 });
    expect(model.ariaLabel).toBe('Simulated radar track 211, neutral, 12 knots');
    const north = generateTrackSymbol({ ...trackSymbolCatalog.find(item => item.id === 'surface-radar')!.input, courseDeg: 0, speedKt: 10 });
    expect(north.vector?.y1).toBe(18);
  });

  it('draws selection, RX, crowded labels and a hidden vector without inventing motion', () => {
    expect(modelOf('surface-selected').selection).toMatchObject({ shape: 'square', x: 14, y: 14, width: 20, height: 20 });
    expect(modelOf('surface-received').amplifiers[0].text).toBe('201 RX N');
    expect(modelOf('surface-received').ariaLabel).toBe('Received synthetic surface track 201, neutral, 12 knots');
    expect(modelOf('detail-number').amplifiers.map(item => item.text)).toEqual(['201 N']);
    expect(modelOf('detail-symbol').amplifiers).toEqual([]);
    expect(modelOf('vector-hidden').vector).toBeNull();
    expect(modelOf('vector-hidden').amplifiers.map(item => item.text)).toEqual(['201 N', '12 kt']);
    expect(modelOf('speed-missing').vector).toBeNull();
    expect(modelOf('speed-missing').amplifiers.map(item => item.text)).toEqual(['201 N']);
    expect(modelOf('speed-missing').ariaLabel).toBe('Simulated surface track 201, neutral, speed unavailable');
  });

  it('omits the line when the course is missing and caps a long line at 70 px', () => {
    const missing = modelOf('course-missing');
    expect(missing.vector).toBeNull();
    expect(missing.amplifiers.map(item => item.text)).toEqual(['201 N', '14 kt']);
    expect(missing.ariaLabel).toContain('course unavailable');
    const capped = modelOf('vector-capped');
    expect(capped.vector?.lengthPx).toBe(70);
    expect(capped.omissions).toContain('vector-capped');
    expect(capped.amplifiers[1].text).toBe('80 kt');
  });

  it('drops the speed text on a narrow screen unless the contact is selected', () => {
    const narrow = modelOf('narrow-viewport');
    expect(narrow.amplifiers.map(item => item.text)).toEqual(['201 N']);
    expect(narrow.omissions).toContain('narrow-viewport');
    const selected = generateTrackSymbol({ ...trackSymbolCatalog.find(item => item.id === 'narrow-viewport')!.input, selected: true });
    expect(selected.amplifiers.map(item => item.text)).toContain('12 kt');
    expect(selected.omissions).not.toContain('narrow-viewport');
  });

  it('does not draw a live line for dropped or unrecognized status', () => {
    const dropped = modelOf('dropped');
    expect(dropped.frame.dash).toBe('4 2.5');
    expect(dropped.vector).toBeNull();
    expect(dropped.amplifiers.map(item => item.text)).toEqual(['201 N', '12 kt']);
    expect(dropped.ariaLabel).toContain('dropped');
    const status = modelOf('status-unrecognized');
    expect(status.frame.dash).toBe('1.5 2');
    expect(status.vector).toBeNull();
    expect(status.ariaLabel).toContain('status unrecognized');
  });

  it('refuses a sea square when the environment, identity or kind is not recognized', () => {
    const environment = modelOf('environment-unrecognized');
    expect(environment.frame.kind).toBe('unrecognized');
    expect(environment.frame.color).toBe('#4ade80');
    expect(environment.frame.dash).toBe('3 2');
    expect(environment.amplifiers[0].text).toBe('401 N');
    const identity = modelOf('identification-unrecognized');
    expect(identity.frame).toMatchObject({ kind: 'square', color: '#94a3b8' });
    expect(identity.amplifiers[0].text).toBe('402 ?');
    expect(identity.ariaLabel).toContain('identification unavailable');
    const disagree = modelOf('characteristics-disagree');
    expect(disagree.frame.kind).toBe('unrecognized');
    expect(disagree.omissions).toContain('characteristics-disagree');
    const mission = modelOf('mission-track');
    expect(mission.frame.kind).toBe('unrecognized');
    expect(mission.omissions).toContain('type-unrecognized');
    const other = generateTrackSymbol({ plotKind: 'waypoint', identification: 'Neutral', speedKt: 5, courseDeg: 0, trackNumber: 1 });
    expect(other.frame.kind).toBe('unrecognized');
    expect(other.omissions).toContain('type-not-a-track');
  });

  it('does not let an unknown sensor or a bad environment borrow the radar diamond', () => {
    expect(modelOf('sensor-unrecognized').frame.kind).toBe('square');
    expect(modelOf('sensor-unrecognized').omissions).toContain('sensor-unrecognized');
    const both = generateTrackSymbol({ environment: 'SPACE', sensor: 'RADAR', identification: 'Hostile', speedKt: 10, courseDeg: 0, trackNumber: 7 });
    expect(both.frame.kind).toBe('unrecognized');
  });

  it('keeps confidence and the display label off the symbol', () => {
    const confidence = modelOf('confidence-withheld');
    expect(confidence.omissions).toContain('confidence-not-displayed');
    expect(confidence.amplifiers.map(item => item.text).join(' ')).not.toContain('100');
    const invalid = generateTrackSymbol({ ...trackSymbolCatalog.find(item => item.id === 'confidence-withheld')!.input, environmentConfidence: 140 });
    expect(invalid.omissions).toContain('confidence-invalid');
    expect(JSON.stringify(invalid.amplifiers)).not.toContain('140');
    const labelled = generateTrackSymbol({ identification: 'Neutral', label: 'DEMO', trackNumber: 201, speedKt: 12, courseDeg: 25 });
    expect(labelled.omissions).toContain('label-not-displayed');
    expect(labelled.amplifiers.map(item => item.text).join(' ')).not.toContain('DEMO');
  });

  it('draws the review frames from domain and identification', () => {
    expect(modelOf('friend-surface').frame).toMatchObject({ kind: 'square', color: '#38bdf8' });
    expect(modelOf('friend-surface').amplifiers[0].text).toBe('221 F');
    const air = modelOf('air-hostile');
    expect(air.frame.kind).toBe('air');
    expect(air.frame.circle).toMatchObject({ cx: 24, cy: 24, r: 7 });
    expect(air.ariaLabel).toBe('Simulated air track 231, hostile, 40 knots');
    expect(modelOf('air-selected').selection).toMatchObject({ shape: 'circle', r: 12 });
    expect(modelOf('air-radar').frame.kind).toBe('diamond');
    const ground = modelOf('ground-neutral');
    expect(ground.frame.kind).toBe('ground');
    expect(ground.frame.rect).toMatchObject({ width: 16, height: 8 });
    expect(ground.vector?.x1).toBe(32);
  });

  it('reads colors from the policy object', () => {
    const policy = {
      ...fakeMsTrackSymbolPolicy,
      identifications: { ...fakeMsTrackSymbolPolicy.identifications, Neutral: { color: '#123456', code: 'N' } },
    };
    const model = generateTrackSymbol(trackSymbolCatalog[0].input, policy);
    expect(model.frame.color).toBe('#123456');
  });

  it('dashes a dropped published status and does not keep its speed line', () => {
    const { Entity } = createSurfaceFixtureMessage(SYNTHETIC_SURFACE_TRACKS[0], observedAt);
    const track = receivedSurfaceTrack({
      Entity: { ...Entity, MessageData: { ...Entity.MessageData, EntityStatus: 'DROPPED' } },
    });
    const model = generateTrackSymbol(symbolInputFromSurfaceTrack(track, view));
    expect(track.entityStatus).toBe('DROPPED');
    expect(track.received).toBe(true);
    expect(model.frame.dash).toBe('4 2.5');
    expect(model.vector).toBeNull();
    expect(model.ariaLabel).toContain('Received synthetic');
    expect(model.ariaLabel).toContain('dropped');
  });

  it('rejects a negative speed instead of drawing it backwards', () => {
    const model = generateTrackSymbol({ identification: 'Neutral', domain: 'Surface', speedKt: -4, speedAvailable: true, courseDeg: 10, trackNumber: 9 });
    expect(model.vector).toBeNull();
    expect(model.omissions).toContain('speed-invalid');
    expect(model.ariaLabel).toContain('speed unavailable');
  });

  it('covers every catalogue case with a picture and no conformity claim', () => {
    const ids = trackSymbolCatalog.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const group of ['map', 'guard', 'review']) {
      expect(trackSymbolCatalog.some(item => item.group === group)).toBe(true);
    }
    for (const example of trackSymbolCatalog) {
      const model = generateTrackSymbol(example.input);
      expect(example.look.length).toBeGreaterThan(40);
      expect(example.title.length).toBeGreaterThan(3);
      expect(`${example.look} ${model.ariaLabel}`).not.toMatch(/APP-6|MIL-STD|conformant|compliant|OMS-compliant|UCI-compliant/i);
      expect(model.frame.kind).toBeTruthy();
    }
  });
});
