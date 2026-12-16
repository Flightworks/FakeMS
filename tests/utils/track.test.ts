import { it, expect } from 'vitest';
import { readFix, type Fix } from '../../utils/useGps';
import { startTrack, stopTrack, appendFix, emptyTrack, elapsedMs, exportGpx } from '../../utils/track';

const fix = (time: number, lon: number): Fix => ({ time, position: { lat: 0, lon }, accuracy: 5 });

it('drops a fix that has no usable time or accuracy and withholds course at zero speed', () => {
  const raw = { coords: { latitude: 1, longitude: 2, accuracy: 4, speed: 0, heading: 10, altitude: 0 }, timestamp: 1000 } as GeolocationPosition;
  expect(readFix({ ...raw, coords: { ...raw.coords, accuracy: -1 } })).toBeNull();
  expect(readFix({ ...raw, timestamp: Number.NaN })).toBeNull();
  expect(readFix(raw)?.course).toBeUndefined();
  expect(readFix(raw)?.altitude).toBe(0);
  const unknownSpeed = readFix({ ...raw, coords: { ...raw.coords, speed: null, heading: 12 } });
  expect(unknownSpeed?.speed).toBeUndefined();
  expect(unknownSpeed?.course).toBeUndefined();
  expect(readFix({ ...raw, coords: { ...raw.coords, speed: 1, heading: 360 } })?.course).toBeUndefined();
});

it('rejects invalid coordinates and converts GPS units without inventing motion', () => {
  const raw = { coords: { latitude: 0, longitude: 0, accuracy: 6, speed: 0, heading: 150, altitude: null }, timestamp: 2000 } as GeolocationPosition;
  expect(readFix(raw)).toMatchObject({ speed: 0, course: undefined, altitude: undefined });
  expect(readFix({ ...raw, coords: { ...raw.coords, speed: null } })?.course).toBeUndefined();
  expect(readFix({ ...raw, coords: { ...raw.coords, latitude: 91 } })).toBeNull();
  const point = readFix({ ...raw, coords: { ...raw.coords, speed: 1.852, altitude: 30.48 } });
  expect(point.speed).toBeCloseTo(3.6);
  expect(point.altitude).toBeCloseTo(100);
  expect(point.course).toBe(150);
});

it('ignores jitter and late fixes, splits pauses and GPS outages and exports the resulting segments', () => {
  let track = startTrack(emptyTrack, fix(1000, 0), 1000);
  expect(appendFix(track, fix(1200, 0.00001))).toBe(track);
  expect(appendFix(track, fix(999, 2))).toBe(track);
  track = appendFix(track, fix(2000, .001));
  expect(track.meters).toBeCloseTo(111.32, 0);
  track = stopTrack(track, 'paused', 3000);
  expect(appendFix(track, fix(4000, 1))).toBe(track);
  track = startTrack(track, fix(6000, 2), 6000);
  track = appendFix(track, fix(30000, 3));
  track = stopTrack(track, 'finished', 31000);
  expect(track.meters).toBeCloseTo(111.32, 0);
  expect(elapsedMs(track, 50000)).toBe(27000);
  const xml = new DOMParser().parseFromString(exportGpx(track, 'REAL'), 'application/xml');
  expect(xml.querySelectorAll('trkseg')).toHaveLength(3);
  expect(xml.querySelectorAll('trkpt')).toHaveLength(4);
  expect(xml.querySelector('name').textContent).toBe('FakeMS REAL');
});
