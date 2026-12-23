import { PreviewButton, usePreview } from "./MissionPreview";
import { Toolbox } from '../hmi/ui/Toolbox';
import { TouchKey, InputField, Segments, KeyGroup } from '../hmi/ui/Controls';
import React, { useEffect, useState } from 'react';
import { SigmaButton } from '@flightworks/sigma-ui';
import { X } from 'lucide-react';
import { Entity, NavMode } from '../types';
import type { useGps } from '../utils/useGps';

interface TopSystemBarProps {
  layers?: { radar: boolean; ais: boolean };
  toggleLayer?: (layer: 'radar'|'ais') => void;
  navMode: NavMode;
  setNavMode: (mode: NavMode) => void;
  ownship: Entity;
  setOwnship: React.Dispatch<React.SetStateAction<Entity>>;
  mirror?: boolean;
  onMirror?: () => void;
  aisControls?: React.ReactNode;
  onSensors?: () => void;
  pair?: ReturnType<typeof import('../utils/displaySession').useDisplaySession>;
  gps?: ReturnType<typeof useGps>;
  navOpen?: boolean;
  onNav?: () => void;
  missionOpen?: boolean;
  onMission?: () => void;
  missionLabel?: string;
  focusLabel?: string;
  onExitFocus?: () => void;
  aisLive?: boolean;
  aisConnecting?: boolean;
  /** Positions Open Waters conservées après une coupure volontaire du flux. */
  aisPaused?: boolean;
  aisTrackCount?: number;
  aisError?: string;
}

const ClockWidget = () => {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="system-clock h-12 px-4 flex items-center justify-center bg-slate-900 border-2 border-slate-600 rounded mr-4 shadow-lg">
      <span className="text-xl font-mono font-bold text-white tracking-widest">
        {time.toISOString().substring(11, 19)} <span className="text-sm text-slate-400">Z</span>
      </span>
    </div>
  );
};

const NavigationTools = ({ navMode, setNavMode, ownship, setOwnship, onClose, gps, mirror, onMirror, pair, aisControls, onSensors }: {
  mirror?: boolean;
  onMirror?: () => void;
  aisControls?: React.ReactNode;
  onSensors?: () => void;
  pair?: ReturnType<typeof import('../utils/displaySession').useDisplaySession>;
  gps?: ReturnType<typeof useGps>;
  navMode: NavMode;
  setNavMode: (mode: NavMode) => void;
  ownship: Entity;
  setOwnship: React.Dispatch<React.SetStateAction<Entity>>;
  onClose: () => void;
}) => {
  const [offlineReady, setOfflineReady] = useState(false);
  useEffect(()=>{
    if ('serviceWorker' in navigator) void navigator.serviceWorker.ready.then(()=>setOfflineReady(true));
  },[]);
  const [tempHdg, setTempHdg] = useState<string>('0');
  const [tempSpd, setTempSpd] = useState<string>('120');
  const [tempTrn, setTempTrn] = useState<string>('3');
  const [isHeadingLocked, setIsHeadingLocked] = useState(false);


  useEffect(() => {
    setTempHdg(ownship.targetHeading !== undefined ? Math.round(ownship.targetHeading).toString() : (ownship.heading !== undefined ? Math.round(ownship.heading).toString() : '0'));
    setTempSpd(ownship.targetSpeed !== undefined ? Math.round(ownship.targetSpeed).toString() : (ownship.speed !== undefined ? Math.round(ownship.speed).toString() : '120'));
    setTempTrn(ownship.turnRate !== undefined ? ownship.turnRate.toString() : '3');
  }, [ownship.targetHeading, ownship.targetSpeed, ownship.turnRate]);

  useEffect(() => {
    if (!isHeadingLocked || navMode !== NavMode.SIM) return;
    setOwnship(prev => ({ ...prev, targetHeading: prev.heading ?? prev.targetHeading, continuousTurn: null }));
  }, [isHeadingLocked, ownship.heading, navMode, setOwnship]);

  const valid = [tempHdg, tempSpd, tempTrn].every(value => value.trim() !== '' && Number.isFinite(Number(value)))
    && +tempHdg >= 0 && +tempHdg < 360 && +tempSpd >= 0 && +tempTrn > 0;
  const applyParams = () => {
    const hdg = parseFloat(tempHdg);
    const spd = parseFloat(tempSpd);
    const trn = parseFloat(tempTrn);
    setOwnship(prev => ({
      ...prev,
      targetHeading: !isNaN(hdg) ? hdg : prev.targetHeading,
      targetSpeed: !isNaN(spd) ? spd : prev.targetSpeed,
      turnRate: !isNaN(trn) ? trn : prev.turnRate,
      continuousTurn: null // Clear continuous turn on manual override
    }));
    setIsHeadingLocked(false);
  };

  const applyHeadingPreset = (delta: number) => {
    const base = parseFloat(tempHdg);
    const newHdg = Math.round(((isNaN(base) ? 0 : base) + delta + 360) % 360);
    setTempHdg(newHdg.toString());
  };

  const setContinuousTurn = (dir: 'L' | 'R' | null) => {
    setOwnship(prev => ({ ...prev, continuousTurn: dir }));
    if (dir) setIsHeadingLocked(false);
  };

  const actualHdg = Math.round(ownship.heading ?? 0);
  const targetHdg = Math.round(ownship.targetHeading ?? actualHdg);
  const hdgDiff = ((targetHdg - actualHdg + 180 + 360) % 360) - 180;
  const turnIndicator = ownship.continuousTurn === 'R' ? '↻ R (CONT)' : ownship.continuousTurn === 'L' ? '↺ L (CONT)' : Math.abs(hdgDiff) < 1 ? '—' : hdgDiff > 0 ? '↻ R' : '↺ L';

  const actualSpd = Math.round(ownship.speed ?? 0);
  const targetSpd = Math.round(ownship.targetSpeed ?? actualSpd);
  const spdIndicator = Math.abs(targetSpd - actualSpd) < 1 ? '—' : targetSpd > actualSpd ? '▲' : '▼';

  return (
    <Toolbox onClose={onClose} closeLabel="Close navigation" name={navMode===NavMode.SIM?'Simulation settings':'Location settings'}
      title={navMode===NavMode.SIM?'Sim Toolbox':'Device location'}>
      <div className="nav-fields">
      <Segments label="Mode" value={navMode} options={[NavMode.REAL,NavMode.SIM]} onChange={setNavMode}/>
      {onSensors && <div className="flex items-center justify-between gap-2">
        <SigmaButton onClick={onSensors}>Open Sensors</SigmaButton>
        <span className="text-xs text-slate-300">{offlineReady ? 'PWA ready' : 'PWA not confirmed'}</span>
      </div>}
      {aisControls}
      {pair && <>
        <SigmaButton onClick={pair.toggle}>{pair.code?'End PWA link':'Pair Sensors PWA'}</SigmaButton>
        {pair.code && <strong role="status" className="text-white">PWA · {pair.code} · {pair.state || 'connecting'}</strong>}
        <p className="text-xs text-slate-300">Dev · Same login. Enter code in Sensors. Released data travels via Cloudflare.</p>
      </>}
      {navMode === NavMode.REAL ? <>
        <p role="status" className="text-sm text-slate-100">{gps?.status}</p>
        <p className="text-xs text-slate-300">Street map requests reveal the viewed area to OpenStreetMap.</p>
        <SigmaButton onClick={gps?.retry}>Retry location</SigmaButton>
        {onMirror && <>
          <SigmaButton onClick={onMirror} aria-pressed={mirror}>Sensor display · {mirror ? 'On' : 'Off'}</SigmaButton>
          <p className="text-xs text-slate-300">Share GPS and marks for this REAL session, including with a paired PWA via Cloudflare.</p>
        </>}
      </> : <>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-slate-400 text-[10px] font-bold uppercase">Target Heading (°T)</span>
          <span className="text-[10px] font-mono">
            <span className="text-slate-500">{actualHdg}° →</span>
            <span className={`ml-1 ${ownship.continuousTurn ? 'text-emerald-400' : Math.abs(hdgDiff) < 1 ? 'text-slate-500' : 'text-amber-400'}`}>{turnIndicator}</span>
          </span>
        </div>
        <InputField type="number" label="Heading" unit="°T" layout="inline" value={tempHdg} applied={String(targetHdg)}
          onDraft={setTempHdg} error={!tempHdg.trim()||+tempHdg<0||+tempHdg>=360?'Check heading':undefined}
        />
        <div className="flex gap-1 mt-0.5">
          {[{label: '+90', delta: 90}, {label: '+180', delta: 180}, {label: 'RCPL', delta: 180}].map(p => (
            <button
              key={p.label}
              onClick={(e) => { e.stopPropagation(); applyHeadingPreset(p.delta); }}
              disabled={navMode !== NavMode.SIM}
              className="min-h-11 flex-1 text-xs font-bold rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-slate-300 transition-colors"
            >{p.label}</button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-slate-400 text-[10px] font-bold uppercase">Continuous Turn</span>
        <div className="flex gap-1">
          <button
            onClick={() => setContinuousTurn('L')}
            disabled={navMode !== NavMode.SIM}
            className={`min-h-11 flex-1 text-xs font-bold rounded border transition-colors ${ownship.continuousTurn === 'L' ? 'bg-emerald-600 border-emerald-500 text-white' : 'bg-slate-800 border-slate-600 text-slate-400'}`}
          >↺ L</button>
          <button
            onClick={() => setContinuousTurn(null)}
            disabled={navMode !== NavMode.SIM}
            className={`min-h-11 flex-1 text-xs font-bold rounded border transition-colors ${!ownship.continuousTurn ? 'bg-slate-700 border-slate-500 text-white' : 'bg-slate-800 border-slate-600 text-slate-400'}`}
          >OFF</button>
          <button
            onClick={() => setContinuousTurn('R')}
            disabled={navMode !== NavMode.SIM}
            className={`min-h-11 flex-1 text-xs font-bold rounded border transition-colors ${ownship.continuousTurn === 'R' ? 'bg-emerald-600 border-emerald-500 text-white' : 'bg-slate-800 border-slate-600 text-slate-400'}`}
          >↻ R</button>
        </div>
      </div>

      <button
        onClick={(e) => { e.stopPropagation(); setIsHeadingLocked(v => !v); }}
        disabled={navMode !== NavMode.SIM}
        className={`min-h-11 w-full text-xs font-bold rounded border transition-colors disabled:opacity-40 ${
          isHeadingLocked
            ? 'bg-amber-600/20 border-amber-500 text-amber-400'
            : 'bg-slate-800 border-slate-600 text-slate-400 hover:border-amber-600 hover:text-amber-400'
        }`}
      >
        {isHeadingLocked ? '🔒 HDG LOCKED — Flying Straight' : 'LOCK HDG (Stop Rotation)'}
      </button>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-slate-400 text-[10px] font-bold uppercase">Target speed</span>
          <span className="text-[10px] font-mono">
            <span className="text-slate-500">{actualSpd}kt →</span>
            <span className={`ml-1 ${Math.abs(targetSpd - actualSpd) < 1 ? 'text-slate-500' : 'text-blue-400'}`}>{spdIndicator}</span>
          </span>
        </div>
        <InputField type="number" label="Speed" unit="kt" layout="inline" value={tempSpd} applied={String(targetSpd)}
          onDraft={setTempSpd} error={!tempSpd.trim()||+tempSpd<0?'Check speed':undefined}
        />
      </div>

      <div className="flex flex-col gap-1">

        <InputField type="number" label="Turn rate" unit="°/s" layout="inline" value={tempTrn} applied={String(ownship.turnRate??3)}
          onDraft={setTempTrn} error={!tempTrn.trim()||+tempTrn<=0?'Check turn rate':undefined}
        />
      </div>

      {!valid && <p role="alert" className="text-sm text-amber-300">Use heading 0–359°, nonnegative speed and a positive turn rate.</p>}
      <div className="actions">
        <SigmaButton tone="primary" onClick={applyParams} disabled={!valid}>Apply All</SigmaButton>
        <SigmaButton onClick={()=>{setTempHdg(String(targetHdg));setTempSpd(String(targetSpd));setTempTrn(String(ownship.turnRate??3));}}>Cancel</SigmaButton>
      </div>
      </>}
      </div>
      <PreviewButton screen="endurance" />
    </Toolbox>
  );
};


export function TopSystemBar({ layers, toggleLayer, navMode, setNavMode, ownship, setOwnship, gps, navOpen, onNav,
  mirror, onMirror, pair, aisControls, onSensors, missionOpen, onMission, missionLabel = 'Idle', focusLabel, onExitFocus,
  aisLive, aisConnecting, aisPaused, aisTrackCount = 0, aisError }: TopSystemBarProps) {
  const simulated = navMode === NavMode.SIM;
  const preview = usePreview();
  const aisStatus = aisError ? 'FAIL' : aisConnecting ? '…' : aisLive ? `LIVE ${aisTrackCount}`
    : aisPaused ? `PAUSED ${aisTrackCount}` : aisTrackCount ? `NMEA ${aisTrackCount}` : 'ON';
  return <div className="system-bar">
    <KeyGroup direction="row" aria-label="Permanent Widgets" className="permanent-widgets">
      <ClockWidget />
      <TouchKey label="NAV" subLabel={focusLabel?'FOCUS':simulated?'SIM':'REAL'} format="wide"  className="pw" aria-expanded={!!navOpen} data-tone={simulated || !gps?.live ? 'amber' : 'green'}
        aria-label={focusLabel ? `NAV Focus ${focusLabel}. Exit focus` : undefined}
        onClick={focusLabel ? onExitFocus : onNav} />
      <TouchKey label="Mission" subLabel={missionLabel} format="wide" className="pw" aria-expanded={!!missionOpen} data-tone={missionLabel === 'Idle' ? 'neutral' : 'green'}
        onClick={onMission} />
      {layers && <>
        <TouchKey label="RADAR" subLabel={layers.radar ? 'ON' : 'OFF'} format="wide" className="pw"
          aria-pressed={layers.radar} data-tone={layers.radar ? 'green' : 'neutral'} onClick={() => toggleLayer('radar')} />
        <TouchKey label="AIS" subLabel={layers.ais ? aisStatus : 'OFF'} format="wide" className="pw"
          aria-pressed={layers.ais} title={aisError || aisStatus}
          data-tone={aisError ? 'amber' : layers.ais ? 'green' : 'neutral'} onClick={() => toggleLayer('ais')} />
      </>}
      <TouchKey label="ALERT" subLabel="PREVIEW" format="wide" className="pw" data-tone="neutral" onClick={() => preview("alerts")} />
    </KeyGroup>
    {navOpen && <div className="nav-tools">
      <NavigationTools aisControls={aisControls} pair={pair} onSensors={onSensors} mirror={mirror} onMirror={onMirror} navMode={navMode} setNavMode={setNavMode} ownship={ownship} setOwnship={setOwnship} onClose={onNav} gps={gps} />
    </div>}
  </div>;
}
