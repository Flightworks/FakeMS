import {useEffect, useRef, type Dispatch, type SetStateAction} from 'react';
import {EntityType, trackIdentifications, type Entity} from '../types';
import {scenarioTrackPresentation} from './scenarioTracks';
import {isSurfaceTrack, type SurfaceClassification} from './surfaceTracks';
import {releaseToPeer} from './displaySession';

export const identityTopic = 'sigma.demo.identification.v1';
export const validIdentity = (value:unknown): value is SurfaceClassification =>
  trackIdentifications.some(name=>name.toLowerCase()===value);

function current(entity:Entity) {
  if (entity.type===EntityType.ENEMY || (isSurfaceTrack(entity) && !entity.received))
    return scenarioTrackPresentation(entity)?.identification.toLowerCase();
}

export function withIdentity(entity: Entity, identity: SurfaceClassification): Entity {
  if (isSurfaceTrack(entity)) {
    const updated: typeof entity = { ...entity, classification: identity };
    return updated;
  }
  const presentation = scenarioTrackPresentation(entity);
  if (!presentation) return entity;
  const identification = trackIdentifications.find(name => name.toLowerCase() === identity)!;
  return { ...entity, label: entity.label.replace(/^(SIM )?HOSTILE /, '$1RADAR '),
    trackPresentation: { ...presentation, identification } };
}

// Only scenario entities on the shared display are addressable. Never touch
// the geographic provider, ownship, or another producer's contacts.
export function useIdentification(enabled:boolean, real:boolean, visible:Entity[],
  update:Dispatch<SetStateAction<Entity[]>>, onLocate:(id:string)=>void) {
  const locate=useRef(onLocate);
  locate.current=onLocate;
  const view=useRef(visible);
  view.current=visible;
  useEffect(()=>{
    if (!enabled || typeof BroadcastChannel==='undefined') return;
    const channel=new BroadcastChannel(identityTopic);
    const session=crypto.randomUUID();
    const key=(e:Entity)=>real ? e.id : 'fakems/'+e.id;
    function send() {
      const items=view.current.filter(current).map(e=>({id:key(e),identity:current(e)}));
      const state={kind:'map',session,time:Date.now(),items};
      channel.postMessage(state);
      releaseToPeer('identity',state);
    }
    channel.onmessage=({data})=>{
      if (data?.kind==='locate' && data.session===session && Number.isFinite(data.time) && Math.abs(Date.now()-data.time)<4500) {
        const match=view.current.find(e=>key(e)===data.id && current(e));
        if (match) locate.current(match.id);
        return;
      }
      if (data?.kind!=='change' || data.session!==session || !Number.isFinite(data.time)
        || Math.abs(Date.now()-data.time)>4500 || !validIdentity(data.identity)
        || !validIdentity(data.expected) || !view.current.some(e=>key(e)===data.id && current(e)===data.expected)) return;
      const identity:SurfaceClassification=data.identity;
      update(list => list.map(e => key(e) === data.id && current(e) === data.expected
        ? withIdentity(e, identity) : e));
    };
    send();
    const timer=setInterval(send,500);
    return ()=>{clearInterval(timer);channel.close();};
  },[enabled,real,update]);
}
