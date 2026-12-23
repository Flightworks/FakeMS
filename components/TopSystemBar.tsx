import { Toolbox } from '../hmi/ui/Toolbox';
import { TouchKey, InputField, Segments, KeyGroup } from '../hmi/ui/Controls';
import React, { useEffect, useState } from 'react';
import { SigmaButton } from '@flightworks/sigma-ui';
import { Link2, Plane, Radio, SatelliteDish, Workflow } from 'lucide-react';
import sensorsDiagram from '../docs/sim-toolbox-sensors.svg';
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
  onZone?: () => void;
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

function SensorsDiagram() {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  return <>
    <SigmaButton aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <Workflow size={16} /> Diagram
    </SigmaButton>
    <dialog ref={dialog} className="sensor-diagram" aria-label="SIM Toolbox and Sigma-Sensors"
      onKeyDown={event => event.stopPropagation()} onClose={() => setZoomed(false)}>
      <div className="actions">
        <SigmaButton onClick={() => setZoomed(value => !value)}>{zoomed ? 'Fit to screen' : 'Zoom in'}</SigmaButton>
        <SigmaButton onClick={() => dialog.current?.close()}>Close diagram</SigmaButton>
      </div>
      <div className="diagram-view" tabIndex={0}>
        <img src={sensorsDiagram} data-zoomed={zoomed} lang="fr" draggable={false}
          alt="La Toolbox pilote le vol dans FakeMS. Sensors reçoit l’état de l’avion et la zone AIRPLAN et transmet des pistes simulées. Les deux applications échangent des points et des identifications. L’AIS externe reste local. Le GPS réel exige un accord."/>
      </div>
    </dialog>
  </>;
}

function SimFlightControls({ownship, setOwnship}: Pick<TopSystemBarProps, 'ownship' | 'setOwnship'>) {
  // Continuous turns update the target on every tick. Only keep fields the pilot edited.
  const [draft, setDraft] = useState<Partial<Record<'heading' | 'speed' | 'rate', string>>>({});
  const actual = Math.round(ownship.heading ?? 0) % 360;
  const target = Math.round(ownship.targetHeading ?? actual) % 360;
  const speed = Math.round(ownship.speed ?? 0);
  const targetSpeed = ownship.targetSpeed ?? speed;
  const turnRate = ownship.turnRate ?? 3;
  const heading = draft.heading ?? String(target);
  const airspeed = draft.speed ?? String(targetSpeed);
  const rate = draft.rate ?? String(turnRate);
  const validHeading = heading.trim() !== '' && +heading >= 0 && +heading < 360;
  const validSpeed = airspeed.trim() !== '' && Number.isFinite(+airspeed) && +airspeed >= 0;
  const validRate = Number.isFinite(+rate) && +rate > 0;
  const turn = ownship.continuousTurn;
  const changingHeading = target !== actual;

  function apply() {
    setOwnship(prev => ({
      ...prev, targetHeading: draft.heading === undefined ? prev.targetHeading : +heading,
      targetSpeed: +airspeed, turnRate: +rate, continuousTurn: null,
    }));
    setDraft({});
  }

  function steer(direction: 'L' | 'R' | null) {
    setOwnship(prev => ({
      ...prev, continuousTurn: direction,
      targetHeading: direction ? prev.targetHeading : prev.heading ?? prev.targetHeading,
    }));

  }

  return <>
    <section className="nav-section" aria-label="Flight targets">
      <div className="nav-caption">
        <h3><Plane size={15}/> Flight targets</h3>
        <span className="nav-actual">Now {String(actual).padStart(3,'0')}°T · {speed} kt</span>
      </div>
      <div className="nav-targets">
        <InputField type="number" label="Heading" unit="°T" min={0} step="any"
          value={heading} applied={String(target)} onDraft={heading => setDraft({...draft, heading})}
          error={validHeading ? undefined : '0 to <360°'} />
        <InputField type="number" label="Speed" unit="kt" min={0} step="any"
          value={airspeed} applied={String(targetSpeed)} onDraft={speed => setDraft({...draft, speed})}
          error={validSpeed ? undefined : 'Min 0 kt'} />
        <InputField type="number" label="Turn rate" unit="°/s" step="any"
          value={rate} applied={String(turnRate)} onDraft={rate => setDraft({...draft, rate})}
          error={validRate ? undefined : 'Above 0°/s'} />
      </div>
      <div role="group" aria-label="Heading change in degrees" className="actions">
        {[-90, 90, 180].map(delta =>
          <SigmaButton key={delta} disabled={!validHeading}
            onClick={() => setDraft({...draft, heading: String((Math.round(+heading) + delta + 360) % 360)})}>
            {delta > 0 ? '+' : ''}{delta}
          </SigmaButton>)}
      </div>
      <div className="actions">
        <SigmaButton tone="primary" onClick={apply} disabled={!validHeading || !validSpeed || !validRate}>Apply All</SigmaButton>
        <SigmaButton onClick={() => setDraft({})}>Cancel</SigmaButton>
      </div>
    </section>
    <section className="nav-section" aria-label="Immediate turn controls">
      <div className="nav-caption">
        <h3>Continuous turn</h3>
        <span>{turn ? (turn === 'L' ? 'Turning left' : 'Turning right') :
          changingHeading ? 'To ' + target + '°T' : 'Holding heading'}</span>
      </div>
      <div className="actions">
        <SigmaButton onClick={() => steer('L')} aria-pressed={turn === 'L'}>↺ L</SigmaButton>
        <SigmaButton onClick={() => steer(null)}>Hold HDG</SigmaButton>
        <SigmaButton onClick={() => steer('R')} aria-pressed={turn === 'R'}>↻ R</SigmaButton>
      </div>
    </section>
  </>;
}

const NavigationTools = ({ navMode, setNavMode, ownship, setOwnship, onClose, gps, mirror, onMirror, pair, aisControls, onZone, onSensors }: {
  mirror?: boolean;
  onMirror?: () => void;
  aisControls?: React.ReactNode;
  onZone?: () => void;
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
  return (
    <Toolbox onClose={onClose} closeLabel="Close navigation" name={navMode===NavMode.SIM?'Simulation settings':'Location settings'}
      title={navMode===NavMode.SIM?'Sim Toolbox':'Device location'}>
      <div className="nav-fields">
      <div className="nav-keys">
        <Segments label="Mode" value={navMode} options={[NavMode.REAL,NavMode.SIM]} onChange={setNavMode}/>
        {navMode === NavMode.SIM && <SensorsDiagram />}
      </div>
      {navMode === NavMode.SIM ? (
        <SimFlightControls ownship={ownship} setOwnship={setOwnship} />
      ) : (
        <div className="nav-section">
          <p role="status">{gps?.status}</p>
          <p>Street map requests reveal the viewed area to OpenStreetMap.</p>
          <SigmaButton onClick={gps?.retry}>Retry location</SigmaButton>
          {onMirror && <>
            <SigmaButton onClick={onMirror} aria-pressed={mirror}>Sensor display · {mirror ? 'On' : 'Off'}</SigmaButton>
            <p>Share GPS and marks for this REAL session, including with a paired PWA via Cloudflare.</p>
          </>}
        </div>
      )}
      {(onSensors || pair || onZone) && <section className="nav-section" aria-label="Sigma Sensors">
        <div className="nav-caption">
          <h3><Radio size={15} /> Sigma Sensors</h3>
          <span>{offlineReady ? 'PWA ready' : 'PWA not confirmed'}</span>
        </div>
        <div className="nav-keys">
          {onSensors && <SigmaButton onClick={onSensors}>Open Sensors</SigmaButton>}
          {onZone && <SigmaButton onClick={onZone}>Zone</SigmaButton>}
          {pair && <SigmaButton onClick={pair.toggle} aria-pressed={!!pair.code}>
            <Link2 size={15}/>{pair.code ? 'End PWA link' : 'Pair Sensors PWA'}
          </SigmaButton>}
        </div>
        {pair && <p>Dev · Same login · Shared data via Cloudflare.</p>}
        {pair?.code && <strong role="status">PWA · {pair.code} · {pair.state || 'connecting'}{pair.state === 'waiting' && ' · Enter code in Sensors'}</strong>}
      </section>}
      {aisControls && <section className="nav-section nav-ais" aria-label="External AIS">
        <h3><SatelliteDish size={15}/> External AIS</h3>
        {aisControls}
      </section>}
      </div>
    </Toolbox>
  );
};


export function TopSystemBar({ layers, toggleLayer, navMode, setNavMode, ownship, setOwnship, gps, navOpen, onNav,
  mirror, onMirror, pair, aisControls, onZone, onSensors, missionOpen, onMission, missionLabel = 'Idle', focusLabel, onExitFocus,
  aisLive, aisConnecting, aisPaused, aisTrackCount = 0, aisError }: TopSystemBarProps) {
  const simulated = navMode === NavMode.SIM;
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
    </KeyGroup>
    {navOpen && <div className="nav-tools">
      <NavigationTools aisControls={aisControls} onZone={onZone} pair={pair} onSensors={onSensors} mirror={mirror} onMirror={onMirror} navMode={navMode} setNavMode={setNavMode} ownship={ownship} setOwnship={setOwnship} onClose={onNav} gps={gps} />
    </div>}
  </div>;
}
