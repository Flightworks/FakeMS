import { PreviewButton } from './MissionPreview';
import { Toolbox } from '../hmi/ui/Toolbox';
import { useEffect, useState } from 'react';
import { SigmaButton, SigmaSelect } from '@flightworks/sigma-ui';
import type { SurfaceClassification, SurfaceTrack } from '../utils/surfaceTracks';
import { PositionFields } from './InfoPanels';

const classifications: SurfaceClassification[] = ['friend', 'neutral', 'hostile', 'suspect', 'unknown'];

export function ContactPanel({ track, classifying, onClassify, onFocus, onAdd, onDirectTo, onHide, onClose }: {
  track: SurfaceTrack;
  classifying: boolean;
  onClassify: (value: SurfaceClassification) => void;
  onFocus: () => void;
  onAdd: () => void;
  onDirectTo: () => void;
  onHide: () => void;
  onClose: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const external = track.id.startsWith('ais-');
  const observed = Date.parse(track.observedAt ?? '');
  const age = Number.isFinite(observed) ? Math.max(0, Math.floor((now - observed) / 1000)) : null;
  return (
    <Toolbox onClose={onClose} title={`${track.metadata?.sensor ?? 'Surface'} track ${track.trackNumber}`}>
      {external ? <p>{track.metadata?.source === 'openwaters' ? 'Live · Open Waters' : 'NMEA file'} · MMSI {String(track.trackNumber).padStart(9, '0')} · {track.label}</p>
        : <p className="mb-2 text-sm text-slate-300 capitalize">{track.classification} · {track.received ? 'Received synthetic · Read-only' : 'Simulated'}</p>}
      <PositionFields position={track.position} />
      <p className="mb-3 font-mono text-sm">
        {track.speedAvailable === false ? 'Speed unavailable' : `${track.speed} kt`} · {track.courseAvailable === false ? 'Course unavailable' : `${Math.round(track.course ?? track.heading) % 360}° true`}
      </p>
      <p className="mb-3 text-sm text-slate-300">{external ? 'Received' : 'Fixture age'} {age === null ? 'unavailable' : `${age} s`}</p>
      {classifying && !track.received && <SigmaSelect label="Classification" value={track.classification} onChange={event => {
        const value = classifications.find(item => item === event.target.value);
        if (value) onClassify(value);
      }}>
        {classifications.map(value => <option key={value} value={value}>{value}</option>)}
      </SigmaSelect>}
      <div className="mt-2 flex flex-wrap gap-2">
        <SigmaButton onClick={onFocus}>Focus</SigmaButton>
        <SigmaButton onClick={onAdd}>Add to route</SigmaButton>
        <SigmaButton onClick={onDirectTo}>Direct-To</SigmaButton>
        <SigmaButton onClick={onHide}>Hide track</SigmaButton>
        <PreviewButton screen="associate" subject={track.label} />

      </div>
    </Toolbox>
  );
}
