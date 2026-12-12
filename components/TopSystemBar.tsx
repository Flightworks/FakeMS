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
  gps?: ReturnType<typeof useGps>;
  navOpen?: boolean;
  onNav?: () => void;
  missionOpen?: boolean;
  onMission?: () => void;
  missionLabel?: string;
  focusLabel?: string;
  onExitFocus?: () => void;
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

const NavigationTools = ({ navMode, setNavMode, ownship, setOwnship, onClose, gps, mirror, onMirror }: {
  mirror?: boolean;
  onMirror?: () => void;
  gps?: ReturnType<typeof useGps>;
  navMode: NavMode;
  setNavMode: (mode: NavMode) => void;
  ownship: Entity;
  setOwnship: React.Dispatch<React.SetStateAction<Entity>>;
  onClose: () => void;
}) => {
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
    <div role="region" aria-label={navMode === NavMode.SIM ? 'Simulation settings' : 'Location settings'} className="flex max-h-[calc(100dvh-6.5rem)] w-64 flex-col gap-3 overflow-y-auto bg-slate-900 border border-slate-600 rounded-lg p-4 shadow-xl pointer-events-auto">
      <div className="flex items-center justify-between">
        <span className="text-white font-bold text-sm uppercase">{navMode === NavMode.SIM ? 'Sim Toolbox' : 'Device location'}</span>
        <button type="button" aria-label="Close navigation" onClick={onClose} className="flex min-h-11 min-w-11 items-center justify-center text-slate-400 hover:text-white transition-colors"><X size={16}/></button>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-slate-300 text-xs font-bold uppercase">Mode:</span>
        <div className="flex bg-slate-800 rounded p-1 border border-slate-700">
          <button
            type="button"
            className={`min-h-11 px-3 text-xs font-bold rounded disabled:opacity-40 ${navMode === NavMode.REAL ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:bg-slate-700'}`}
            aria-pressed={navMode === NavMode.REAL}
            onClick={(e) => { e.stopPropagation(); setNavMode(NavMode.REAL); }}
          >REAL</button>
          <button
            type="button"
            className={`min-h-11 px-3 text-xs font-bold rounded ${navMode === NavMode.SIM ? 'bg-amber-600 text-white' : 'text-slate-400 hover:bg-slate-700'}`}
            onClick={(e) => { e.stopPropagation(); setNavMode(NavMode.SIM); }}
            aria-pressed={navMode === NavMode.SIM}
          >SIM</button>
        </div>
      </div>

      {navMode === NavMode.REAL ? <>
        <p role="status" className="text-sm text-slate-100">{gps?.status}</p>
        <p className="text-xs text-slate-300">Device location stays on this device. Street map requests reveal the viewed area to OpenStreetMap.</p>
        <SigmaButton onClick={gps?.retry}>Retry location</SigmaButton>
        {onMirror && <>
          <SigmaButton onClick={onMirror} aria-pressed={mirror}>Sensor display · {mirror ? 'On' : 'Off'}</SigmaButton>
          <p className="text-xs text-slate-300">Shares position and marks with same-origin tabs on this device for this REAL session.</p>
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
        <input
          value={tempHdg}
          onChange={e => setTempHdg(e.target.value)}
          className="min-h-12 w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-sm disabled:opacity-50"
          type="number" min="0" max="359"
          disabled={navMode !== NavMode.SIM}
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
          <span className="text-slate-400 text-[10px] font-bold uppercase">Target Speed (KTS)</span>
          <span className="text-[10px] font-mono">
            <span className="text-slate-500">{actualSpd}kt →</span>
            <span className={`ml-1 ${Math.abs(targetSpd - actualSpd) < 1 ? 'text-slate-500' : 'text-blue-400'}`}>{spdIndicator}</span>
          </span>
        </div>
        <input
          value={tempSpd}
          onChange={e => setTempSpd(e.target.value)}
          className="min-h-12 w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-sm disabled:opacity-50"
          type="number"
          disabled={navMode !== NavMode.SIM}
        />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-slate-400 text-[10px] font-bold uppercase">Turn Rate (°/S)</span>
        <input
          value={tempTrn}
          onChange={e => setTempTrn(e.target.value)}
          className="min-h-12 w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-sm disabled:opacity-50"
          type="number"
          disabled={navMode !== NavMode.SIM}
        />
      </div>

      {!valid && <p role="alert" className="text-sm text-amber-300">Use heading 0–359°, nonnegative speed and a positive turn rate.</p>}
      <button
        onClick={applyParams}
        className="min-h-11 w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded font-bold text-xs text-white transition-colors uppercase tracking-wider"
        disabled={!valid}
      >Apply All</button>
      </>}
    </div>
  );
};


export function TopSystemBar({ layers, toggleLayer, navMode, setNavMode, ownship, setOwnship, gps, navOpen, onNav,
  mirror, onMirror, missionOpen, onMission, missionLabel = 'Idle', focusLabel, onExitFocus }: TopSystemBarProps) {
  const simulated = navMode === NavMode.SIM;
  return <div className="system-bar">
    <div role="group" aria-label="Permanent Widgets" className="permanent-widgets">
      <ClockWidget />
      <SigmaButton className="pw" aria-expanded={!!navOpen} data-tone={simulated || !gps?.live ? 'amber' : 'green'}
        aria-label={focusLabel ? `NAV Focus ${focusLabel}. Exit focus` : undefined}
        onClick={focusLabel ? onExitFocus : onNav}>
        <span>NAV</span>
        <strong>{focusLabel ? 'FOCUS' : simulated ? 'SIM' : 'REAL'}</strong>
      </SigmaButton>
      <SigmaButton className="pw" aria-expanded={!!missionOpen} data-tone={missionLabel === 'Idle' ? 'neutral' : 'green'}
        onClick={onMission}>
        <span>Mission</span><strong>{missionLabel}</strong>
      </SigmaButton>
      {layers && (['radar','ais'] as const).map(key =>
        <SigmaButton key={key} className="pw" aria-pressed={layers[key]} data-tone={layers[key] ? 'green' : 'neutral'}
          onClick={() => toggleLayer(key)}>
          <span>{key.toUpperCase()}</span><strong>{layers[key] ? 'ON' : 'OFF'}</strong>
        </SigmaButton>)}
    </div>
    {navOpen && <div className="nav-tools">
      <NavigationTools mirror={mirror} onMirror={onMirror} navMode={navMode} setNavMode={setNavMode} ownship={ownship} setOwnship={setOwnship} onClose={onNav} gps={gps} />
    </div>}
  </div>;
}
