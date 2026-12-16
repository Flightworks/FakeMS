import React from 'react';
import { Entity, Position, PrototypeSettings } from '../types';
import { distanceBetween, bearingBetween } from '../utils/geo';
import type { useGps } from '../utils/useGps';

export function PositionFields({ position }: { position: Position }) {
  return (
    <dl className="mb-3 grid grid-cols-2 gap-2 text-sm">
      <div><dt className="text-slate-300">Latitude</dt><dd className="font-mono">{position.lat.toFixed(5)}°</dd></div>
      <div><dt className="text-slate-300">Longitude</dt><dd className="font-mono">{position.lon.toFixed(5)}°</dd></div>
    </dl>
  );
}

const display = (n?: number) => Number.isFinite(n) ? Math.round(n) : '—';
const degrees = (value?: number) => value == null ? '—' : String(Math.round(value) % 360).padStart(3, '0');

function coordinates({ lat, lon }: Position) {
  return lat.toFixed(5) + '°, ' + lon.toFixed(5) + '°';
}

export function OwnshipPanel({ ownship, prototypeSettings: settings, gps }: {
  ownship: Entity; origin: Position; prototypeSettings: PrototypeSettings; gps?: ReturnType<typeof useGps>;
}) {
  const valid = !gps || gps.live;
  return <section className={'flight-box own-box' + (gps ? ' gps-readout' : '')} aria-label="Ownship">
    <strong className={valid ? '' : 'stale'}>{gps ? (valid ? 'GPS ±' + Math.round(gps.fix.accuracy) + ' m' : gps.status)
      + ' · ' + gps.age + 's' : ownship.label}</strong>
    <div>{coordinates(ownship.position)}</div>
    {settings.ownshipShowDetails && <div className="flight-data">
      <span>{gps ? 'COG' : 'HDG'} <b>{valid ? degrees(ownship.heading) : '—'}</b>°T</span>
      <span>{gps ? 'GS' : 'TAS'} <b>{valid ? display(ownship.speed) : '—'}</b> kt</span>
      <span><span className="alt-label">ALT </span>{valid ? display(ownship.altitude) : '—'} ft</span>
    </div>}
  </section>;
}

export function TargetPanel({ ownship, entity, onInspect }: {
  ownship: Entity | null; entity: Entity | null; animationSpeed?: number; onInspect?: (id: string) => void;
}) {
  if (!entity || !ownship) return null;
  const from = ownship.position, to = entity.position;
  const nm = distanceBetween(from.lat, from.lon, to.lat, to.lon) / 1852;
  const bearing = nm < .00001 ? '—' : degrees(bearingBetween(from.lat, from.lon, to.lat, to.lon));
  return <button type="button" className="flight-box hook-box" aria-label={'Inspect ' + entity.label}
    onClick={() => onInspect?.(entity.id)}>
    <strong>{entity.label}</strong>
    <div>{coordinates(entity.position)}</div>
    <div className="flight-data"><span>BRG {bearing}°T</span><span>DIST {nm.toFixed(2)} NM</span></div>
  </button>;
}
