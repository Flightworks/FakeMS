import { useEffect, useState } from 'react';
import { SigmaButton, SigmaPanel, SigmaSelect, SigmaStatus } from '@flightworks/sigma-ui';
import type { Position } from '../types';
import { formatLeg, navigationLeg } from '../utils/navigation';
import type { SurfaceClassification, SurfaceTrack } from '../utils/surfaceTracks';
import { PositionFields } from './InfoPanels';

const classifications: SurfaceClassification[] = ['neutral', 'hostile', 'suspect', 'unknown'];

export function ContactPanel({ track, classifying, onClassify, onFocus, onDirectTo, onHide, onClose }: {
  track: SurfaceTrack;
  classifying: boolean;
  onClassify: (value: SurfaceClassification) => void;
  onFocus: () => void;
  onDirectTo: () => void;
  onHide: () => void;
  onClose: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const observed = Date.parse(track.observedAt ?? '');
  const age = Number.isFinite(observed) ? Math.max(0, Math.floor((now - observed) / 1000)) : null;
  return (
    <SigmaPanel title={`Surface track ${track.trackNumber}`} className="map-inspector">
      <p className="mb-2 text-sm text-slate-300 capitalize">{track.classification} · {track.received ? 'Received synthetic · Read-only' : 'Simulated'}</p>
      <PositionFields position={track.position} />
      <p className="mb-3 font-mono text-sm">
        {track.speedAvailable === false ? 'Speed unavailable' : `${track.speed} kt`} · {track.courseAvailable === false ? 'Course unavailable' : `${Math.round(track.heading) % 360}° true`}
      </p>
      <p className="mb-3 text-sm text-slate-300">Fixture age {age === null ? 'unavailable' : `${age} s`}</p>
      {classifying && !track.received && <SigmaSelect label="Classification" value={track.classification} onChange={event => {
        const value = classifications.find(item => item === event.target.value);
        if (value) onClassify(value);
      }}>
        {classifications.map(value => <option key={value} value={value}>{value}</option>)}
      </SigmaSelect>}
      <div className="mt-2 flex flex-wrap gap-2">
        <SigmaButton onClick={onFocus}>Focus</SigmaButton>
        {!track.received && <SigmaButton onClick={onDirectTo}>Direct-To</SigmaButton>}
        <SigmaButton onClick={onHide}>Hide track</SigmaButton>
        <SigmaButton onClick={onClose}>Close</SigmaButton>
      </div>
    </SigmaPanel>
  );
}

export function DirectToPanel({ label, origin, destination, speed, following, onFollow, onCancel }: {
  label: string;
  origin: Position;
  destination: Position;
  speed: number;
  following?: boolean;
  onFollow: () => void;
  onCancel: () => void;
}) {
  return (
    <SigmaPanel title="Direct-To" className="map-inspector">
      <p>{label}</p>
      <p className="my-2 font-mono text-sm">{formatLeg(navigationLeg(origin, destination, speed))}</p>
      <SigmaStatus>Demonstration only. Unsuitable for navigation safety.</SigmaStatus>
      <div className="mt-2 flex flex-wrap gap-2">
        {following !== undefined && <SigmaButton aria-pressed={following} onClick={onFollow}>Follow simulated contact</SigmaButton>}
        <SigmaButton onClick={onCancel}>Cancel Direct-To</SigmaButton>
      </div>
    </SigmaPanel>
  );
}
