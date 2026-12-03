import { isGeoPosition } from '@flightworks/sigma-contracts';
import type { Position } from '../types';
import { bearingBetween, distanceBetween, EARTH_RADIUS } from './geo';

export function navigationLeg(from: Position, to: Position, speedKt: number) {
  if (!isGeoPosition(from) || !isGeoPosition(to)) return null;
  const distanceNm = distanceBetween(from.lat, from.lon, to.lat, to.lon) / 1852;
  return {
    distanceNm,
    bearingDeg: distanceNm < 0.000001 ? null : bearingBetween(from.lat, from.lon, to.lat, to.lon),
    etaMinutes: Number.isFinite(speedKt) && speedKt > 0 ? distanceNm / speedKt * 60 : null,
  };
}

export function formatLeg(leg: ReturnType<typeof navigationLeg>) {
  if (!leg) return 'Unavailable';
  const bearing = leg.bearingDeg === null ? '—' : `${Math.round(leg.bearingDeg) % 360}° true`;
  const eta = leg.etaMinutes === null ? '—' : `${Math.round(leg.etaMinutes)} min`;
  return `${bearing} · ${leg.distanceNm.toFixed(1)} NM · ETA ${eta}`;
}

export function mapOffset(base: Position, position: Position) {
  const radians = Math.PI / 180;
  const longitudeDelta = ((position.lon - base.lon + 540) % 360) - 180;
  return {
    x: longitudeDelta * radians * EARTH_RADIUS * Math.cos(base.lat * radians),
    y: (position.lat - base.lat) * radians * EARTH_RADIUS,
  };
}

/** Keep short segments local when the Leaflet line crosses the antimeridian. */
export function linePositions(points: readonly Position[], referenceLongitude: number): [number, number][] {
  let previous = referenceLongitude;
  return points.map(({ lat, lon }) => {
    previous = lon + 360 * Math.round((previous - lon) / 360);
    return [lat, previous];
  });
}
