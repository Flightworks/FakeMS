import { memo, useEffect, useState } from 'react';
import { CircleMarker, Rectangle, Tooltip } from 'react-leaflet';
import { SigmaButton, SigmaSelect, SigmaTextField } from '@flightworks/sigma-ui';
import { zoneBounds, zoneRectangle, UCI_GEOGRAPHIC_SCHEMA_VERSION, type UciZoneMessage } from '@flightworks/sigma-contracts/uci-geographic';
import type { Position } from '../types';
import { fakeMsSystemId } from '../utils/geographicIdentity';
import { Toolbox } from '../hmi/ui/Toolbox';

type Shape = UciZoneMessage['OpZone']['MessageData']['Zone']['Shape']['Rectangle'];
type Draft = { bounds?:ReturnType<typeof zoneBounds>; name:string; category:'MISSION_AREA'|'SEARCH'; first?:Position; shape?:Shape; drawing:boolean };

export function useAirplan(enabled:boolean, saved:UciZoneMessage|undefined, save:(value?:UciZoneMessage)=>boolean) {
  const [draft,setDraft]=useState<Draft>();
  const [error,setError]=useState('');
  const prior=saved?.OpZone;
  const data=prior?.MessageData;
  const close=()=>{setDraft(undefined);setError('');};
  useEffect(()=>{ if (!enabled) close(); },[enabled]);
  useEffect(()=>{
    if (!draft) return;
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape') close();};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[!!draft]);
  function open() {
    setError('');
    setDraft({name:data?.OpZoneID.DescriptiveLabel ?? 'AIRPLAN 01',category:data?.Category ?? 'MISSION_AREA',
      shape:data?.Zone.Shape.Rectangle,bounds:saved && zoneBounds(saved),drawing:false});
  }
  function place(point:Position) {
    if (!draft?.drawing) return;
    setError('');
    if (!draft.first) return setDraft({...draft,first:point});
    try {
      const {lat,lon}=draft.first;
      const bounds={south:Math.min(lat,point.lat),north:Math.max(lat,point.lat),
        east:Math.max(lon,point.lon),west:Math.min(lon,point.lon)};
      setDraft({...draft,first:undefined,shape:zoneRectangle(draft.first,point),bounds,drawing:false});
    } catch { setError('Choose a different corner. Avoid poles and the date line.'); }
  }
  const name=draft?.name.trim() ?? '';
  const shape=draft?.shape;
  function submit() {
    if (!shape || !draft) return;
    const Timestamp=new Date(Math.max(Date.now(),prior ? Date.parse(prior.MessageHeader.Timestamp)+1 : 0)).toISOString();
    if (save({OpZone:{
      SecurityInformation:{Classification:'U',OwnerProducer:[{GovernmentIdentifier:'FGI'}]},
      MessageHeader:{SystemID:{UUID:fakeMsSystemId},Timestamp,Mode:'SIMULATION',SchemaVersion:UCI_GEOGRAPHIC_SCHEMA_VERSION},
      ObjectState:prior?'UPDATED':'NEW',
      MessageData:{OpZoneID:{UUID:data?.OpZoneID.UUID ?? crypto.randomUUID(),DescriptiveLabel:name},
        Category:draft.category,Zone:{Shape:{Rectangle:shape}},SituationalAwareness:false},
    }})) close();
    else setError('Unable to publish. Check storage and reopen Zone.');
  }
  const panel=enabled && draft && <Toolbox title="AIRPLAN · SIM" onClose={close}>
    {draft.drawing ? <p role="status">{draft.first?'Tap opposite corner':'Tap first corner'}</p> : <>
      <SigmaTextField label="Zone name" maxLength={40} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/>
      <SigmaSelect label="Purpose" value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value==='SEARCH'?'SEARCH':'MISSION_AREA'})}>
        <option value="MISSION_AREA">Mission area</option><option value="SEARCH">Search</option>
      </SigmaSelect>
      {shape && <p>{(shape.Width/1852).toFixed(2)} × {(shape.Height/1852).toFixed(2)} NM</p>}
      <div className="flex flex-wrap gap-2 mt-2">
        <SigmaButton onClick={()=>setDraft({...draft,drawing:true})}>{shape?'Resize':'Rectangle'}</SigmaButton>
        <SigmaButton tone="primary" disabled={!shape || !/^[ -~]{1,40}$/.test(name)} onClick={submit}>Share zone</SigmaButton>
        {saved && <SigmaButton tone="danger" onClick={()=>{
          if (!window.confirm('Remove this AIRPLAN from both displays?')) return;
          if (save()) close(); else setError('Unable to remove zone.');
        }}>Remove zone</SigmaButton>}
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </Toolbox>;
  return {open:enabled?open:undefined, panel, place:enabled&&draft?.drawing?place:undefined,
    first:draft?.first,bounds:enabled ? draft?.bounds ?? (saved && zoneBounds(saved)) : undefined,
    label:draft ? name+' · draft' : data?.OpZoneID.DescriptiveLabel};
}

export const AirplanLayer=memo(function AirplanLayer({bounds,first,label}:{
  bounds?:ReturnType<typeof zoneBounds>; first?:Position; label?:string;
}) {
  return <>
    {first && <CircleMarker center={[first.lat,first.lon]} radius={6} interactive={false}/>}
    {bounds && <Rectangle interactive={false} bounds={[[bounds.south,bounds.west],[bounds.north,bounds.east]]}
      pathOptions={{color:'#2dd4bf',weight:2,fillOpacity:0.08,dashArray:'8 4'}}>
      <Tooltip permanent direction="center">{label}</Tooltip>
    </Rectangle>}
  </>;
});
