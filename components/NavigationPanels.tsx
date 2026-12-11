import { useState } from 'react';
import { SigmaButton, SigmaPanel, SigmaSelect, SigmaStatus, SigmaTextField } from '@flightworks/sigma-ui';
import { X } from 'lucide-react';
import { trackDomains, trackIdentifications, type Entity, type Position, type TrackPresentation } from '../types';
import { formatLeg, navigationLeg } from '../utils/navigation';
import { isSurfaceTrack } from '../utils/surfaceTracks';
import { MAX_WAYPOINT_LABEL_LENGTH, type LocalWaypoint } from '../utils/waypoints';

function formatTrackAngle(angle: number | null | undefined) {
  if (angle == null || !Number.isFinite(angle)) return '—';
  const degrees = ((Math.round(angle) % 360) + 360) % 360;
  return `${String(degrees).padStart(3, '0')}°`;
}

export function ContactPanel({ track, ownshipPosition, onClose }: {
  track: Entity;
  ownshipPosition: Position;
  onClose: () => void;
}) {
  const surface = isSurfaceTrack(track) ? track : undefined;
  const { lat, lon } = track.position;
  const leg = navigationLeg(ownshipPosition, track.position, 0);
  const course = surface?.courseAvailable === false ? undefined : track.heading;
  const speed = track.speed === undefined || !Number.isFinite(track.speed) || surface?.speedAvailable === false
    ? '—' : `${Number(track.speed.toFixed(1))} kt`;
  return (
    <section aria-label={track.label} className="map-infobox track-infobox rounded border border-slate-600 bg-slate-950/90 px-2.5 py-2 text-xs text-slate-100 shadow-sm">
      <h2 className="truncate pr-9 text-sm font-semibold" title={track.label}>{track.label}</h2>
      <p className="pr-9 font-mono tabular-nums text-slate-300" aria-label="Position">{lat.toFixed(5)}°, {lon.toFixed(5)}°</p>
      <button type="button" className="sigma-focus absolute right-0 top-0 grid size-11 place-items-center text-slate-400 hover:text-white"
        aria-label="Close" onClick={onClose}>
        <X size={15} aria-hidden="true" />
      </button>
      <dl className="mt-1 grid grid-cols-4 gap-x-1 whitespace-nowrap font-mono tabular-nums">
        <div><dt className="text-[10px] text-slate-400">AZ TRUE</dt><dd>{formatTrackAngle(leg?.bearingDeg)}</dd></div>
        <div><dt className="text-[10px] text-slate-400">DIST</dt><dd>{leg ? `${leg.distanceNm.toFixed(1)} NM` : '—'}</dd></div>
        <div><dt className="text-[10px] text-slate-400">CRS TRUE</dt><dd>{formatTrackAngle(course)}</dd></div>
        <div><dt className="text-[10px] text-slate-400">SPD</dt><dd>{speed}</dd></div>
      </dl>
    </section>
  );
}

export function TrackEditor({ label, presentation, onSave, onClose }: {
  label: string;
  presentation: TrackPresentation;
  onSave: (label: string, presentation: TrackPresentation) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(label);
  const [domain, setDomain] = useState(presentation.domain);
  const [identification, setIdentification] = useState(presentation.identification);
  return (
    <SigmaPanel title={`Edit ${label}`} className="map-inspector">
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        if (name.trim()) onSave(name.trim(), { domain, identification });
      }}>
        <SigmaTextField label="Name" autoFocus maxLength={MAX_WAYPOINT_LABEL_LENGTH} value={name} onChange={event => setName(event.target.value)} />
        <SigmaSelect label="Domain" value={domain} onChange={event => {
          const value = trackDomains.find(item => item === event.target.value);
          if (value) setDomain(value);
        }}>
          {trackDomains.map(item => <option key={item}>{item}</option>)}
        </SigmaSelect>
        <SigmaSelect label="Identification" value={identification} onChange={event => {
          const value = trackIdentifications.find(item => item === event.target.value);
          if (value) setIdentification(value);
        }}>
          {trackIdentifications.map(item => <option key={item}>{item}</option>)}
        </SigmaSelect>
        <div className="flex flex-wrap gap-2">
          <SigmaButton type="submit" tone="primary" disabled={!name.trim()}>Save track</SigmaButton>
          <SigmaButton onClick={onClose}>Cancel</SigmaButton>
        </div>
      </form>
    </SigmaPanel>
  );
}

export function DirectToViaPicker({ waypoint, waypoints, onStart, onClose }: {
  waypoint: LocalWaypoint;
  waypoints: LocalWaypoint[];
  onStart: (viaId: string) => void;
  onClose: () => void;
}) {
  const [viaId, setViaId] = useState('');
  const eligible = waypoints.filter(point => point.id !== waypoint.id);
  const via = eligible.find(point => point.id === viaId);
  return (
    <SigmaPanel title="Direct-To via" className="map-inspector">
      <p className="mb-3">Destination: {waypoint.label}</p>
      {eligible.length ? (
        <SigmaSelect autoFocus label="Intermediate waypoint" value={via?.id ?? ''} onChange={event => setViaId(event.target.value)}>
          <option value="">Choose a local waypoint</option>
          {eligible.map(point => <option key={point.id} value={point.id}>{point.label}</option>)}
        </SigmaSelect>
      ) : <SigmaStatus>Add a second local waypoint to guide through an intermediate point.</SigmaStatus>}
      <div className="mt-3 flex flex-wrap gap-2">
        <SigmaButton tone="primary" disabled={!via} onClick={() => via && onStart(via.id)}>Start Direct-To</SigmaButton>
        <SigmaButton autoFocus={eligible.length === 0} onClick={onClose}>Cancel</SigmaButton>
      </div>
    </SigmaPanel>
  );
}

export function DirectToPanel({ label, origin, destination, speed, finalLabel, onNextLeg, onCancel }: {
  label: string;
  origin: Position;
  destination: Position;
  speed: number;
  finalLabel?: string;
  onNextLeg?: () => void;
  onCancel: () => void;
}) {
  return (
    <SigmaPanel title="Direct-To" className="map-infobox">
      <p>{label}</p>
      {finalLabel && <p className="mt-1 text-sm text-slate-300">Next destination: {finalLabel}</p>}
      <p className="my-2 font-mono text-sm">{formatLeg(navigationLeg(origin, destination, speed))}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {onNextLeg && <SigmaButton onClick={onNextLeg}>Next leg</SigmaButton>}
        <SigmaButton onClick={onCancel}>Cancel Direct-To</SigmaButton>
      </div>
    </SigmaPanel>
  );
}
