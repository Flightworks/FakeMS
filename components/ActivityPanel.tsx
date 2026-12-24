import { PreviewButton } from './MissionPreview';
import {ControlPanel} from '../hmi/ui/Layout';
import { Collection } from '../hmi/ui/Collection';
import { useState } from 'react';
import { SigmaButton, SigmaStatus } from '@flightworks/sigma-ui';
import { Download, MapPin, Pause, Play, Square, X } from 'lucide-react';
import { NavMode } from '../types';
import { exportGpx, type Track } from '../utils/track';
import type { LocalWaypoint } from '../utils/waypoints';

export function trackTime(ms: number) {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export function ActivityPanel({ track, elapsed, mode, ready, onClose, onStart, onStop, onClear, onMark,
  points, onView, onRoutes, storageFailed }: {
  track: Track; elapsed: number; mode: NavMode; ready: boolean;
  onClose(): void; onStart(): void; onStop(phase: 'paused' | 'finished'): void;
  onClear(): void; onMark(): void; points: LocalWaypoint[]; onView(id: string): void;
  onRoutes(): void; storageFailed: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const { phase } = track;
  function download() {
    const href = URL.createObjectURL(new Blob([exportGpx(track, mode)], { type: 'application/gpx+xml' }));
    const anchor = document.createElement('a');
    anchor.download = `FakeMS-${mode}-${new Date(track.segments[0][0].time).toISOString().replaceAll(':', '-')}.gpx`;
    anchor.href = href;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return <ControlPanel title="Mission" className="activity-panel" onClose={onClose} closeLabel="Close mission">
    <div className="mission-brief">
      <span className="mission-kicker">{mode === NavMode.SIM ? 'Simulation' : 'Device GPS'} · {phase}</span>
      <p className="font-mono text-lg my-2">{trackTime(elapsed)} · {(track.meters / 1852).toFixed(2)} NM</p>
      <div className="flex flex-wrap gap-2">
        {(phase === 'idle' || phase === 'paused') &&
          <SigmaButton tone="primary" disabled={!ready} onClick={onStart}><Play size={16} />{phase === 'idle' ? 'Start mission' : 'Resume'}</SigmaButton>}
        {phase === 'recording' && <SigmaButton tone="primary" onClick={() => onStop('paused')}><Pause size={16} />Pause</SigmaButton>}
        {(phase === 'paused' || phase === 'recording') &&
          <SigmaButton onClick={() => onStop('finished')}><Square size={14} />Finish</SigmaButton>}
        {phase === 'finished' && <SigmaButton tone="primary" onClick={download}><Download size={16} />Save GPX</SigmaButton>}
        {phase === 'finished' && !confirm && <SigmaButton onClick={() => setConfirm(true)}>Clear track</SigmaButton>}
      </div>
      {confirm && <div className="mt-2 space-y-2">
        <p>Discard the recorded track? Saved waypoints will stay.</p>
        <div className="flex gap-2"><SigmaButton onClick={() => setConfirm(false)}>Cancel</SigmaButton>
          <SigmaButton tone="danger" onClick={() => { setConfirm(false); onClear(); }}>Discard track</SigmaButton></div>
      </div>}
      <p className="mt-3 text-xs text-slate-300">{!ready ? 'Waiting for a fresh position. ' : ''}
        Keep the app open. Save your track before reloading.</p>
    </div>
    <div className="flex flex-wrap gap-2">
      <SigmaButton onClick={onMark} disabled={!ready}><MapPin size={16} />Mark position</SigmaButton>
      <PreviewButton screen="mission" />
      {mode === NavMode.SIM && <SigmaButton disabled={phase === 'recording'} onClick={onRoutes}>Routes</SigmaButton>}
    </div>
    <h3 className="mt-4 mb-2 mission-kicker">Saved waypoints · {points.length}</h3>
    {storageFailed && <SigmaStatus level="warning">Storage unavailable. Points are temporary.</SigmaStatus>}
    {!points.length && <p className="text-sm text-slate-300">Mark your position or hold a location on the map.</p>}
    {points.length>0&&<Collection items={[...points].reverse()} idOf={p=>p.id}
      columns={[{label:'Name',value:p=>p.label},
        {label:'Lat °',numeric:true,value:p=>p.position.lat,render:p=>p.position.lat.toFixed(5)},
        {label:'Lon °',numeric:true,value:p=>p.position.lon,render:p=>p.position.lon.toFixed(5)}]}
      onActivate={p=>onView(p.id)}/>}
  </ControlPanel>;
}
