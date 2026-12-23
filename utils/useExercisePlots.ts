import { identityTopic, validIdentity } from './useIdentification';
import { releaseToPeer } from './displaySession';
import { useEffect, useRef, useState } from 'react';
import { type Plot } from '@flightworks/sigma-contracts';
import { createExerciseBus, createExercisePublisher } from '@flightworks/sigma-interop/exercise';
import type { ExerciseSample } from '@flightworks/sigma-contracts/exercise';
import { fakeMsSystemId, bootstrapPeerSystemId } from './geographicIdentity';
import { scenarioTrackPresentation } from './scenarioTracks';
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

// Live exercise entities expire independently of durable geographic objects.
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
    const bus = createExerciseBus(fakeMsSystemId, bootstrapPeerSystemId, frame=>releaseToPeer('plots',frame),
      ({plot,time,removed,identity})=>{
        const track=sensorTrack(plot);
        if (!track) return;
        if (removed) { leases.delete(track.id); setTracks(items=>items.filter(item=>item.id!==track.id)); return; }
        if (validIdentity(identity)) track.classification=identity;
        leases.set(track.id,{track,time});
      });
    function tick() {
      const { ownship, objects, systems } = latest.current;
      const now = new Date().toISOString();
      // Never publish the device fix to the simulation bus.
      if (!real) {
        const samples:ExerciseSample[]=[];
        for (const entity of [ownship, ...objects]) {
          if ((entity.type === EntityType.SURFACE_TRACK && !systems.ais) || (entity.type === EntityType.ENEMY && !systems.radar)) continue;
          const plot=fixture(entity,now);
          if(plot.kind==='airfield') bus.airfield(plot,now);
          else if(plot.kind==='air-track'||plot.kind==='ais-vessel')
            samples.push({plot,identity:scenarioTrackPresentation(entity)?.identification});
        }
        bus.publish(samples,now);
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
    return () => { clearInterval(timer); overrides.clear(); control.current=null; identity.close(); bus.close(); };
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
    const publish=createExercisePublisher(fakeMsSystemId);
    const send = () => {
      const { fix, entities, marks } = view.current;
      // A shared fixed mark remains valid without a current device position.
      // Null payload still means the operator has stopped sharing altogether.
      const rows = [
        ...marks.map(({id,label,position})=>({id,label,position,kind:'point'})),
        ...(fix ? entities.filter(entity=>entity.type===EntityType.AIRPORT).map(({id,label,position,type})=>({id,label,position,kind:type})) : []),
      ];
      const time=Date.now();
      const stamp=new Date(time).toISOString();
      const samples:ExerciseSample[]=[];
      if(fix) for(const entity of entities) {
        const plot=fixture(entity,stamp);
        if(plot.kind==='air-track'||plot.kind==='ais-vessel')
          samples.push({plot:{...plot,id:entity.id},identity:scenarioTrackPresentation(entity)?.identification});
      }
      const payload = {time,fix,rows,tracks:publish(samples,stamp)};
      channel.postMessage(payload);
      releaseToPeer('display',payload);
    };
    send();
    const timer = window.setInterval(send, 500);
    return () => { clearInterval(timer); channel.postMessage(null); releaseToPeer('display',null); channel.close(); };
  }, [enabled]);
}
