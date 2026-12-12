import { distanceBetween } from './geo';
import { type Fix, staleMs } from './useGps';

export interface Track {
  phase: 'idle' | 'recording' | 'paused' | 'finished';
  segments: Fix[][];
  meters: number;
  elapsed: number;
  since: number;
}

export const emptyTrack: Track = { phase: 'idle', segments: [], meters: 0, elapsed: 0, since: 0 };

export function elapsedMs(track: Track, now: number) {
  return track.elapsed + (track.phase === 'recording' ? Math.max(0, now - track.since) : 0);
}

export function startTrack(track: Track, point: Fix, now: number): Track {
  return { ...track, phase: 'recording', since: now, segments: [...track.segments, [point]] };
}

export function stopTrack(track: Track, phase: 'paused' | 'finished', now: number): Track {
  return { ...track, phase, elapsed: elapsedMs(track, now) };
}

export function appendFix(track: Track, point: Fix): Track {
  if (track.phase !== 'recording') return track;
  const segment = track.segments.at(-1)!;
  const previous = segment.at(-1)!;
  const gap = point.time - previous.time;
  if (gap <= 0) return track;
  // A pause or long outage must not create a straight line through missing data.
  if (gap > staleMs) return { ...track, segments: [...track.segments, [point]] };
  const { lat, lon } = previous.position;
  const meters = distanceBetween(lat, lon, point.position.lat, point.position.lon);
  const noise = Math.max(2, Math.min(point.accuracy, previous.accuracy) * 0.5);
  if (meters < noise && gap < 10000) return track;
  return { ...track, meters: track.meters + (meters < noise ? 0 : meters),
    segments: [...track.segments.slice(0, -1), [...segment, point]] };
}

export function exportGpx(track: Track, source: 'REAL' | 'SIM') {
  const segments = track.segments.map(segment => '<trkseg>' + segment.map(point => {
    const elevation = point.altitude == null ? '' : `<ele>${(point.altitude * 0.3048).toFixed(1)}</ele>`;
    return `<trkpt lat="${point.position.lat}" lon="${point.position.lon}">${elevation}<time>${new Date(point.time).toISOString()}</time></trkpt>`;
  }).join('') + '</trkseg>').join('');
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="FakeMS" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>FakeMS ${source}</name>${segments}</trk></gpx>`;
}
