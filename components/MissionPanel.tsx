import { SigmaButton } from '@flightworks/sigma-ui';
import { CheckCircle2, Pause, Play, RotateCcw, Square } from 'lucide-react';
import { durationLabel, rehearsalSpeedKt, type useRehearsal } from '../utils/mission';

export function MissionPanel({ rehearsal, onReplay, onExit }: {
  rehearsal: ReturnType<typeof useRehearsal>; onReplay: () => void; onExit: () => void;
}) {
  const { frame, paused, rate, setRate, togglePause } = rehearsal;
  const { mission, index, leg, complete, remainingNm, heading } = frame;
  const state = complete ? 'Complete' : paused ? 'Paused' : 'Running';
  return (
    <section aria-label="Mission rehearsal" className="mission-panel">
      <div className="flex items-center justify-between gap-3">
        <span className="mission-kicker" role="status">Simulation · {state}</span>
        <span className="text-xs font-mono text-slate-300">Plan {rehearsalSpeedKt} kt</span>
      </div>
      <h2 className="mt-1 truncate font-semibold" title={mission.name}>{mission.name}</h2>
      <div className="flex items-center gap-2 text-sm my-1">
        {complete ? <><CheckCircle2 size={17} className="text-emerald-300" /> All {mission.legs.length + 1} stops reached</> :
          <><span className="text-slate-300 shrink-0">Leg {index + 1}/{mission.legs.length}</span>
            <span className="truncate text-cyan-200">{leg.from.label} → {leg.to.label}</span></>}
      </div>
      <progress aria-label="Route progress" className="mission-progress" value={mission.totalNm - remainingNm} max={mission.totalNm} />
      <div className="my-3 flex justify-between font-mono text-sm">
        <span>{(complete ? mission.totalNm : remainingNm).toFixed(1)} NM {complete ? 'total' : 'left'}</span>
        <span>{complete ? 'Elapsed' : 'Time left'} {durationLabel(complete ? mission.totalNm : remainingNm)}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {complete ? <SigmaButton tone="primary" onClick={onReplay}><RotateCcw size={16} />Replay</SigmaButton> :
          <>
            <SigmaButton tone="primary" onClick={togglePause}>
              {paused ? <Play size={16} /> : <Pause size={16} />}{paused ? 'Resume' : 'Pause'}
            </SigmaButton>
            <SigmaButton aria-label={`Playback speed ${rate}×. Change speed`} onClick={() => setRate(rate === 1 ? 10 : rate === 10 ? 30 : 1)}>
              {rate}×
            </SigmaButton>
          </>}
        <SigmaButton onClick={onExit}><Square size={14} />Exit</SigmaButton>
      </div>
      {!complete && <p className="mt-2 text-xs text-slate-300">{Math.round(heading) % 360}° true · Times shown in simulation time</p>}
    </section>
  );
}
