import { Fragment, memo, useEffect, useState } from 'react';
import { Circle, CircleMarker, Polygon, Polyline, Tooltip } from 'react-leaflet';
import { SigmaButton, SigmaSelect, SigmaTextField } from '@flightworks/sigma-ui';
import { Toolbox } from '../hmi/ui/Toolbox';
import type { Position } from '../types';
import { distanceBetween } from '../utils/geo';
import { linePositions } from '../utils/navigation';

type Drawing = {
  id:string; name:string; kind:'line'|'circle'; points:Position[];
  radius:string; purpose:'drawing'|'area'|'airplan';
};
const distance = (a:Position,b:Position) => distanceBetween(a.lat,a.lon,b.lat,b.lon);
const validPoint = (p:Position) => p && Number.isFinite(p.lat) && Math.abs(p.lat)<86 && Number.isFinite(p.lon);
function complete(d:Drawing) {
  if (!d || typeof d.id!=='string' || typeof d.name!=='string' || !d.name.trim() ||
      !Array.isArray(d.points) || !d.points.every(validPoint) || !['drawing','area','airplan'].includes(d.purpose)) return false;
  if (d.kind==='circle') return d.points.length===1 && +d.radius>0 && +d.radius<=5400;
  if (d.kind!=='line' || d.points.length<2) return false;
  if (d.purpose==='drawing') return true;
  const [[y,x],[b,a],...rest]=linePositions(d.points,d.points[0].lon);
  return rest.some(([v,u])=>Math.abs((a-x)*(v-y)-(b-y)*(u-x))>1e-12);
}

function inside(d:Drawing,position:Position) {
  if (d.kind==='circle') return distance(d.points[0],position)<=+d.radius*1852;
  const ring=linePositions(d.points,position.lon);
  let hit=false;
  const {lat,lon}=position;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [y,x]=ring[i], [v,u]=ring[j];
    if ((y>lat)!==(v>lat) && lon<x+(u-x)*(lat-y)/(v-y)) hit=!hit;
  }
  return hit;
}

export function useDrawings(real:boolean) {
  const key='fakems.drawings.v1.'+(real?'real':'sim');
  const [items,setItems]=useState<Drawing[]>(()=>{
    try { return JSON.parse(localStorage.getItem(key) ?? '[]').filter(complete); }
    catch { return []; }
  });
  const [draft,setDraft]=useState<Drawing>();
  const [listing,setListing]=useState(false);
  const [error,setError]=useState('');
  function close() { setDraft(undefined); setListing(false); setError(''); }
  const active=!!draft||listing;
  useEffect(()=>{
    if(!active) return;
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape') close();};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[active]);
  function start(kind:Drawing['kind'],point:Position) {
    close();
    setDraft({id:crypto.randomUUID(),kind,name:(kind==='line'?'Line ':'Circle ')+(items.length+1),
      radius:'',points:[point],purpose:'drawing'});
  }
  function save(next:Drawing[]) {
    try { localStorage.setItem(key,JSON.stringify(next)); }
    catch { setError('Unable to save drawings on this device.'); return; }
    setItems(next);
    close();
  }
  function place(point:Position) {
    if (!draft || !validPoint(point)) return;
    const last=draft.points.at(-1);
    if(last && distance(last,point)<1) return;
    if(draft.kind==='circle' && last) setDraft({...draft,radius:(distance(last,point)/1852).toFixed(3)});
    else setDraft({...draft,points:[...draft.points,point]});
  }
  const circle=draft?.kind==='circle';
  const others=items.filter(item=>item.id!==draft?.id);
  const panel=draft ? <Toolbox title={circle?'Circle · local':'Polyline · local'} onClose={close}>
    <p role="status">{!draft.points.length?'Tap a starting point':circle?'Tap the rim or enter a radius':draft.points.length+' points · tap to add'}</p>
    <SigmaTextField label="Drawing name" maxLength={40} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/>
    {circle && <SigmaTextField label="Radius · NM" type="number" min="0.001" max="5400" step="any"
      value={draft.radius} onChange={e=>setDraft({...draft,radius:e.target.value})}/>}
    <SigmaSelect label="Use as" value={draft.purpose}
      onChange={e=>setDraft({...draft,purpose:e.target.value as Drawing['purpose']})}>
      <option value="drawing">{circle?'Circle':'Open line'}</option>
      {!circle && <option value="area">Closed area</option>}
      <option value="airplan">AIRPLAN · local</option>
    </SigmaSelect>
    {draft.purpose==='airplan' && <p>Ownship inside/outside · this device only</p>}
    {!circle && draft.purpose!=='drawing' && !complete(draft) && <p>Choose three non-collinear points.</p>}
    <div className="flex flex-wrap gap-2 mt-2">
      <SigmaButton disabled={!draft.points.length} onClick={()=>setDraft({...draft,
        points:circle && draft.radius?draft.points:draft.points.slice(0,-1),radius:''})}>Undo</SigmaButton>
      <SigmaButton tone="primary" disabled={!complete(draft)} onClick={()=>save([...others,{...draft,name:draft.name.trim()}])}>Save drawing</SigmaButton>
      {others.length<items.length && <SigmaButton tone="danger" onClick={()=>{
        if(window.confirm('Delete '+draft.name+'?')) save(others);
      }}>Delete</SigmaButton>}
    </div>
    {error && <p role="alert">{error}</p>}
  </Toolbox> : listing && <Toolbox title="Local drawings" onClose={close}>
    {items.map(item=><SigmaButton key={item.id} onClick={()=>{setListing(false);setDraft(item);}}>{item.name}</SigmaButton>)}
  </Toolbox>;
  return {items,draft,start,panel,place:draft?place:undefined,open:items.length?()=>setListing(true):undefined};
}

export const DrawingLayer=memo(function DrawingLayer({items,draft,position,longitude}:{
  items:Drawing[];draft?:Drawing;position?:Position;longitude:number;
}) {
  return <>{[...items.filter(item=>item.id!==draft?.id),...(draft?[draft]:[])].map(item=>{
    const points=linePositions(item.points,longitude);
    if (!points.length) return null;
    const editing=item===draft;
    const airplan=item.purpose==='airplan';
    const pathOptions={color:airplan?'#2dd4bf':'#fbbf24',weight:2,fillOpacity:0.08,dashArray:editing?'5 5':undefined};
    const title=airplan?'AIRPLAN · '+item.name+' · '+(!position?'WAIT GPS':inside(item,position)?'IN':'OUT'):item.name;
    const label=editing?null:<Tooltip permanent direction="center">{title}</Tooltip>;
    const Path=item.purpose==='drawing'||points.length<3?Polyline:Polygon;
    return <Fragment key={item.id}>
      {editing && points.map((center,i)=><CircleMarker key={i} center={center} radius={5} pathOptions={pathOptions} interactive={false}/>)}
      {item.kind==='circle' ? complete(item) && <Circle center={points[0]} radius={+item.radius*1852} pathOptions={pathOptions} interactive={false}>{label}</Circle>
        : points.length>1 && <Path positions={points} pathOptions={pathOptions} interactive={false}>{label}</Path>}
    </Fragment>;
  })}</>;
});
