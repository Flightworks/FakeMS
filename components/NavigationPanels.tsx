import { PreviewButton } from './MissionPreview';
import { Toolbox } from '../hmi/ui/Toolbox';
import { useEffect, useState } from 'react';
import { SigmaButton, SigmaSelect, SigmaTextField } from '@flightworks/sigma-ui';
import type { SurfaceClassification, SurfaceTrack } from '../utils/surfaceTracks';
import { PositionFields } from './InfoPanels';

const classifications: SurfaceClassification[] = ['friend', 'neutral', 'hostile', 'suspect', 'unknown'];

export function ContactPanel({ track, aisNote, onNote, editablePeer, pending, feedback, onDetails, onClassify, onFocus, onAdd, onDirectTo, onHide, onClose }: {
  track: SurfaceTrack;
  aisNote?: string;
  onNote?: (note:string,expected:string)=>void;
  editablePeer?: boolean;
  pending?: boolean;
  feedback?: string;
  onDetails?: () => void;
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
  const observed = Date.parse(track.observedAt ?? '');
  const age = Number.isFinite(observed) ? Math.max(0, Math.floor((now - observed) / 1000)) : null;
  return (
    <Toolbox onClose={onClose} title={`${track.metadata?.sensor ?? 'Surface'} track ${track.trackNumber}`}>
      {aisNote!==undefined ? <>
        <p>{track.metadata?.source==='openwaters'?'Live · Open Waters':'NMEA file'} · MMSI {String(track.trackNumber).padStart(9,'0')} · {track.label}</p>
        <form key={aisNote} onSubmit={e=>{e.preventDefault();onNote?.(String(new FormData(e.currentTarget).get('note')),aisNote);}}>
          <SigmaTextField name="note" label="AIS note" defaultValue={aisNote} maxLength={100}/>
          <SigmaButton type="submit">Save note</SigmaButton>
        </form>
      </> : <p className="mb-2 text-sm text-slate-300 capitalize">{track.classification} · {editablePeer ? 'Sensors · Simulated' : track.received ? 'Received synthetic · Read-only' : 'Simulated'}</p>}
      <PositionFields position={track.position} />
      <p className="mb-3 font-mono text-sm">
        {track.speedAvailable === false ? 'Speed unavailable' : `${track.speed} kt`} · {track.courseAvailable === false ? 'Course unavailable' : `${Math.round(track.course ?? track.heading) % 360}° true`}
      </p>
      <p className="mb-3 text-sm text-slate-300">{aisNote!==undefined?'Received':'Fixture age'} {age === null ? 'unavailable' : `${age} s`}</p>
      {feedback && <p role="status">{feedback}</p>}
      {(!track.received || editablePeer || aisNote !== undefined) &&
        <IdentitySelect value={track.classification} disabled={editablePeer && pending}
          localOnly={aisNote !== undefined} onChange={onClassify} />}
      <div className="mt-2 flex flex-wrap gap-2">
        {onDetails && <SigmaButton onClick={onDetails}>Show in Sensors</SigmaButton>}
        <SigmaButton onClick={onFocus}>Focus</SigmaButton>
        <SigmaButton onClick={onAdd}>Add to route</SigmaButton>
        <SigmaButton onClick={onDirectTo}>Direct-To</SigmaButton>
        <SigmaButton onClick={onHide}>Hide track</SigmaButton>
        <PreviewButton screen="associate" subject={track.label} />

      </div>
    </Toolbox>
  );
}

export function IdentitySelect({value, disabled, localOnly, onChange}: {
  value: SurfaceClassification; disabled?: boolean; localOnly?: boolean;
  onChange: (value: SurfaceClassification) => void;
}) {
  return <SigmaSelect disabled={disabled} label={localOnly ? 'Classification · local only' : 'Classification'}
    value={value} onChange={event => {
      const next = classifications.find(item => item === event.target.value);
      if (next) onChange(next);
    }}>
    {classifications.map(item => <option key={item} value={item}>{item}</option>)}
  </SigmaSelect>;
}
