import { identityTopic, validIdentity } from './useIdentification';
import { releaseToPeer } from './displaySession';
import { useEffect, useRef, useState } from 'react';
import { createPlotEvent, PLOT_TOPIC, type Plot } from '@flightworks/sigma-contracts';
import { createBroadcastPlotBus } from '@flightworks/sigma-interop';
import { EntityType, type Entity, type SystemStatus } from '../types';
import type { SurfaceClassification, SurfaceTrack } from './surfaceTracks';

function fixture(entity: Entity, observedAt: string): Plot {
  const { position, label, speed, heading, altitude } = entity;
  const base = { source: 'synthetic' as const, id: 'fakems/' + entity.id, position, label };
  if (entity.type === EntityType.SURFACE_TRACK) return { ...base, kind: 'ais-vessel',
    mmsi: String(990000000 + (entity as SurfaceTrack).trackNumber), observedAt, speedKt: speed ?? 0, courseDeg: heading ?? 0 };
  if (entity.type === EntityType.AIRPORT) return { ...base, kind: 'airfield', icaoCode: 'ZZZZ' };
  return { ...base, kind: 'air-track', callsign: label, courseDeg: heading ?? 0,
    speedKt: speed ?? 0, altitudeFt: altitude ?? 0, observedAt };
}

function sensorTrack(plot: Plot): SurfaceTrack | undefined {
  if (plot.kind !== 'air-track' && plot.kind !== 'ais-vessel') return;
  const match = /^sensors\/(friend|neutral|hostile|suspect|unknown)\/(\d{1,4})\/[a-f0-9-]{36}$/.exec(plot.id);
  if (!match || plot.label.length > 40 || plot.speedKt > 999) return;
  return {
    id: plot.id, label: plot.label, position: plot.position, type: EntityType.SURFACE_TRACK,
    speed: plot.speedKt, heading: plot.courseDeg, classification: match[1] as SurfaceClassification,
    trackNumber: Number(match[2]), observedAt: plot.observedAt, received: true,
    metadata: { sensor: plot.kind === 'air-track' ? 'RADAR' : 'AIS' },
  };
}

// A short lease on the SDK plot bus represents active exercise producers.
// Persistent point and sample-track lifecycles stay on the geographic service.
export function useExercisePlots(enabled: boolean, real: boolean, ownship: Entity, objects: Entity[], systems: SystemStatus,
  onLocate: (id: string) => void) {
  const locate = useRef(onLocate);
  locate.current = onLocate;
  const control = useRef<BroadcastChannel | null>(null);
  const owners = useRef(new Map<string, {time: number; value: SurfaceClassification; session: string}>());
  const [request, setRequest] = useState<{id: string; identity: SurfaceClassification; session: string; time: number}>();
  function send(frame: unknown) {
    control.current?.postMessage(frame);
    releaseToPeer('identity', frame);
  }
  const latest = useRef({ ownship, objects, systems });
  latest.current = { ownship, objects, systems };
  const [tracks, setTracks] = useState<SurfaceTrack[]>([]);
  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === 'undefined' || location.search.includes('sigma=owp-geographic')) return;
    const bus = createBroadcastPlotBus();
    const leases = new Map<string, { track: SurfaceTrack; time: number }>();
    const identity = new BroadcastChannel(identityTopic);
    control.current = identity;
    const overrides = owners.current;
    identity.onmessage=({data})=>{
      if (!Number.isFinite(data?.time) || Math.abs(Date.now()-data.time)>4500) return;
      if (data.kind==='locate' && typeof data.id==='string') {
        const owner = overrides.get(data.id);
        if (owner && owner.session===data.session && leases.has(data.id)) locate.current(data.id);
        return;
      }
      if (data.kind!=='sensor' || typeof data.session!=='string' || !Array.isArray(data.items)) return;
      for (const item of data.items) {
        if (typeof item?.id==='string' && item.id.startsWith('sensors/') && validIdentity(item.identity)
          && data.time>(overrides.get(item.id)?.time??0))
          overrides.set(item.id,{time:data.time,value:item.identity,session:data.session});
      }
    };
    const unsubscribe = bus.subscribe(PLOT_TOPIC, event => {
      const track = sensorTrack(event.plot);
      const time = Date.parse(event.emittedAt);
      if (!track || Math.abs(Date.now() - time) > 5000 || time <= (leases.get(track.id)?.time ?? 0)) return;
      leases.set(track.id, { track, time });
    });
    function tick() {
      const { ownship, objects, systems } = latest.current;
      const now = new Date().toISOString();
      // Never publish the device fix to the simulation bus.
      if (!real) {
        for (const entity of [ownship, ...objects]) {
          if ((entity.type === EntityType.SURFACE_TRACK && !systems.ais) || (entity.type === EntityType.ENEMY && !systems.radar)) continue;
          const event=createPlotEvent(fixture(entity, now), crypto.randomUUID(), now);
          bus.publish(event);
          releaseToPeer('plots',event);
        }
      }
      for (const [id,item] of overrides) {
        if (Date.now()-item.time>4500 && !leases.has(id)) overrides.delete(id);
      }
      setRequest(previous => {
        if (!previous) return previous;
        const echo = overrides.get(previous.id);
        return (echo?.session===previous.session && echo.value===previous.identity && echo.time>=previous.time)
          || Date.now()-previous.time>10000 ? undefined : previous;
      });
      if (leases.size) {
        for (const [key, lease] of leases) if (Date.now() - lease.time > 4500) leases.delete(key);
        setTracks([...leases.values()].map(({track}) => ({
          ...track, classification:overrides.get(track.id)?.value ?? track.classification
        })));
      }
    }
    tick();
    const timer = window.setInterval(tick, 500);
    return () => { clearInterval(timer); overrides.clear(); control.current=null; identity.close(); unsubscribe(); bus.close(); };
  }, [enabled, real]);
  function ownerOf(id: string) {
    const owner=owners.current.get(id);
    return owner && Date.now()-owner.time<4500 ? owner : undefined;
  }
  function change(track: SurfaceTrack, identity: SurfaceClassification) {
    const owner=ownerOf(track.id);
    if (!owner || track.classification!==owner.value || identity===owner.value) return;
    const next={id:track.id,identity,session:owner.session,time:Date.now()};
    setRequest(next);
    send({...next,kind:'change-sensor',expected:owner.value});
  }
  function details(id:string) {
    send({kind:'details',id,time:Date.now(),session:ownerOf(id)?.session});
  }
  const pending=!!request && Date.now()-request.time<4500;
  return {tracks,change,details,pending,ownerOf,
    feedback:(id:string)=>request?.id===id ? pending?'Waiting for Sensors':'Unconfirmed by Sensors':''};

}

// Optional second display in the paired build. This local view never enters
// the synthetic plot bus, the geographic provider, or persisted snapshots.
export function useDeviceDisplay(enabled: boolean, fix: import('./useGps').Fix | null, entities: Entity[],
  marks: import('./waypoints').LocalWaypoint[]) {
  const view = useRef({ fix, entities, marks });
  view.current = { fix, entities, marks };
  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('fakems.device-display.v1');
    const send = () => {
      const { fix, entities, marks } = view.current;
      // A shared fixed mark remains valid without a current device position.
      // Null payload still means the operator has stopped sharing altogether.
      const rows = [
        ...marks.map(({id,label,position})=>({id,label,position,kind:'point'})),
        ...(fix ? entities.map(({id,label,position,type})=>({id,label,position,kind:type})) : []),
      ];
      const payload = {time:Date.now(), fix, rows};
      channel.postMessage(payload);
      releaseToPeer('display',payload);
    };
    send();
    const timer = window.setInterval(send, 500);
    return () => { clearInterval(timer); channel.postMessage(null); releaseToPeer('display',null); channel.close(); };
  }, [enabled]);
}
