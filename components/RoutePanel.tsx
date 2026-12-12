import { useEffect, useRef, useState } from 'react';
import { SigmaButton, SigmaPanel, SigmaSelect, SigmaStatus, SigmaTextField } from '@flightworks/sigma-ui';
import { GripVertical, Pencil, Play, Plus, Route, Trash2, X, Check } from 'lucide-react';
import type { Entity } from '../types';
import { durationLabel, rehearsalSpeedKt, type Mission } from '../utils/mission';
import { formatLeg, navigationLeg } from '../utils/navigation';
import { MAX_ROUTE_NAME_LENGTH, moveRouteStop, newRoute, type LocalRoute } from '../utils/routes';
import type { LocalWaypoint } from '../utils/waypoints';

export function RoutePanel({ live, routes, selected, waypoints, objects, onAdd, plan, onStart, onSample, storageFailed, onSelect, onSave, onClose }: {
  live?: boolean;
  objects: Entity[];
  onAdd: (id: string) => void;
  routes: LocalRoute[];
  selected: LocalRoute | undefined;
  waypoints: LocalWaypoint[];
  plan: Mission | null;
  onStart: (plan: Mission) => void;
  onSample: () => void;
  storageFailed: boolean;
  onSelect: (id: string) => void;
  onSave: (routes: LocalRoute[]) => void;
  onClose: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  function save(route: LocalRoute) {
    onSave(routes.map(existing => existing.id === route.id ? route : existing));
  }

  return (
    <SigmaPanel title="Routes" className="map-inspector route-editor">
      <div className="route-head">
        <SigmaButton aria-label="New route" title="New route" onClick={() => {
          const route = newRoute(routes);
          onSave([...routes, route]);
          setConfirmDelete(false);
          onSelect(route.id);
        }}><Plus size={18}/>New</SigmaButton>
        <SigmaButton aria-label="Close" onClick={onClose}><X size={18}/></SigmaButton>
      </div>
      {!selected && !live && (
        <div className="mission-brief">
          <span className="mission-kicker">Mission rehearsal</span>
          <p className="my-2 text-sm">Hold the map and choose WPT → ADD TO ROUTE to build a route. Choose an object or waypoint to include it.</p>
          <SigmaButton tone="primary" onClick={onSample}><Route size={17} />Use sample route</SigmaButton>
          <p className="mt-2 text-xs text-slate-300">Uses three local demo points. Bootstrap shares these points with its peer.</p>
        </div>
      )}
      {storageFailed && <SigmaStatus level="warning">Storage unavailable. Changes are kept for this session.</SigmaStatus>}
      {routes.length > 0 && (
        <SigmaSelect label="Route shown on map" value={selected?.id ?? ''} onChange={event => {
          setConfirmDelete(false);
          onSelect(event.target.value);
        }}>
          <option value="">None</option>
          {routes.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}
        </SigmaSelect>
      )}
      {selected && <RouteEditor key={selected.id} route={selected} waypoints={waypoints} objects={objects}
        onAdd={onAdd} speed={rehearsalSpeedKt} onSave={save} />}
      {selected && <div className="route-summary">
        {plan ? <span>{plan.legs.length+1} stops · {plan.totalNm.toFixed(1)} NM · {durationLabel(plan.totalNm)}</span>
          : <span role="status">{selected.waypointIds.length < 2 ? 'Add two stops to begin' : 'Check missing or coincident stops'}</span>}
        {plan && !live && <SigmaButton tone="primary" aria-label="Start rehearsal" onClick={() => onStart(plan)}>
          <Play size={15}/>Rehearse</SigmaButton>}
      {selected && (confirmDelete ? (
        <div className="mt-3 space-y-2">
          <SigmaStatus level="warning">Delete {selected.name}?</SigmaStatus>
          <div className="flex flex-wrap gap-2">
            <SigmaButton onClick={() => setConfirmDelete(false)}>Cancel</SigmaButton>
            <SigmaButton tone="danger" onClick={() => {
              onSave(routes.filter(route => route.id !== selected.id));
              onSelect('');
              setConfirmDelete(false);
            }}>Confirm route deletion</SigmaButton>
          </div>
        </div>
      ) : <SigmaButton aria-label="Delete route" title="Delete route" tone="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16}/></SigmaButton>)}
      </div>}
    </SigmaPanel>
  );
}

function RouteEditor({ route, waypoints, objects, onAdd, speed, onSave }: {
  objects: Entity[]; onAdd: (id: string) => void;
  route: LocalRoute; waypoints: LocalWaypoint[]; speed: number; onSave: (route: LocalRoute) => void;
}) {
  const [name, setName] = useState(route.name);
  const [waypointId, setWaypointId] = useState('');
  const [rename, setRename] = useState(false);
  const byId = new Map([...waypoints, ...(route.fixes ?? [])].map(point => [point.id, point]));
  const saveStops = (waypointIds: string[]) => onSave({ ...route, waypointIds,
    fixes: route.fixes?.filter(fix => waypointIds.includes(fix.id)) });
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<{from:number; pointer:number; start:number; y:number; frame:number; to:number} | null>(null);
  const [message,setMessage] = useState('');

  function move(from:number,to:number) {
    if (from === to || to < 0 || to >= route.waypointIds.length) return;
    saveStops(moveRouteStop(route.waypointIds, from, to));
    setMessage('Moved to position ' + (to + 1));
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLButtonElement>('.route-grip')[to]?.focus());
  }

  function finish(commit:boolean) {
    const current = drag.current;
    if (!current) return;
    cancelAnimationFrame(current.frame);
    drag.current = null;
    const ol = list.current;
    if (ol) {
      for (const row of Array.from(ol.children) as HTMLElement[]) {
        row.style.transform = '';
        row.classList.remove('lifted');
      }
    }
    if (commit) move(current.from,current.to);
  }

  useEffect(() => () => finish(false), [route.waypointIds]);

  // Keep the DOM order stable under pointer capture. Move neighbours to
  // preview the insertion slot, persisting only on an intentional drop.
  function preview() {
    const d = drag.current, ol = list.current;
    if (!d || !ol) return;
    const panel = ol.closest<HTMLElement>('.route-editor')!;
    const bounds = panel.getBoundingClientRect();
    const edge = d.y < bounds.top+42 ? -1 : d.y > bounds.bottom-42 ? 1 : 0;
    if (edge) panel.scrollTop += edge * 8;
    const height = ol.firstElementChild!.getBoundingClientRect().height;
    const delta = Math.min((ol.children.length-1-d.from)*height,
      Math.max(-d.from*height, d.y - ol.getBoundingClientRect().top - d.start));
    d.to = d.from + Math.round(delta/height);
    Array.from(ol.children).forEach((row:HTMLElement,i) => {
      const offset = i === d.from ? delta : i > d.from && i <= d.to ? -height :
        i < d.from && i >= d.to ? height : 0;
      row.style.transform = 'translateY('+offset+'px)';
    });
    if (edge) d.frame = requestAnimationFrame(preview);
  }

  return <>
    <div className="route-add">
      {rename ? <form onSubmit={event => {
        event.preventDefault();
        if (name.trim()) { onSave({...route,name:name.trim()}); setRename(false); }
      }}>
        <SigmaTextField autoFocus label="Route name" value={name} onChange={event => setName(event.target.value)} maxLength={MAX_ROUTE_NAME_LENGTH}/>
        <SigmaButton type="submit" aria-label="Rename route" disabled={!name.trim()}><Check size={17}/></SigmaButton>
        <SigmaButton aria-label="Cancel rename" onClick={()=>{setName(route.name);setRename(false);}}><X size={16}/></SigmaButton>
      </form> : <>
        <SigmaSelect label="Local waypoint or object" value={waypointId} onChange={event => setWaypointId(event.target.value)}>
          <option value="">Choose a stop</option>
          {waypoints.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          <optgroup label="Objects · fixed at addition">
            {objects.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </optgroup>
        </SigmaSelect>
        <SigmaButton aria-label="Add waypoint" tone="primary" disabled={!waypointId || ![...waypoints,...objects].some(p=>p.id===waypointId)}
          onClick={()=>onAdd(waypointId)}><Plus size={18}/>Add</SigmaButton>
        <SigmaButton aria-label="Edit route name" title="Edit route name" onClick={()=>setRename(true)}><Pencil size={15}/></SigmaButton>
      </>}
    </div>
    <ol ref={list} aria-label="Route waypoints" className="route-list">
      {route.waypointIds.map((id,index) => {
        const point = byId.get(id), previous = byId.get(route.waypointIds[index-1]);
        const label = point?.label ?? 'Waypoint unavailable';
        return <li key={index}>
          <button type="button" className="route-grip" title="Drag or use ↑ ↓" aria-label={'Move '+label+' · '+(index+1)}
            onKeyDown={e=>{
              if(e.key==='Escape') finish(false);
              if(e.key==='ArrowUp'||e.key==='ArrowDown'){
                e.preventDefault(); finish(false); move(index,index+(e.key==='ArrowUp'?-1:1));
              }
            }}
            onPointerDown={e=>{
              if (!e.isPrimary || e.button !== 0 || drag.current) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current={from:index,to:index,pointer:e.pointerId,start:e.clientY-list.current!.getBoundingClientRect().top,
                y:e.clientY,frame:0};
              e.currentTarget.parentElement!.classList.add('lifted');
            }}
            onPointerMove={e=>{
              const d = drag.current;
              if(!d || d.pointer!==e.pointerId) return;
              d.y=e.clientY;
              cancelAnimationFrame(d.frame);
              preview();
            }}
            onPointerUp={e=>{if(drag.current?.pointer===e.pointerId) finish(true);}}
            onPointerCancel={()=>finish(false)} onLostPointerCapture={()=>finish(false)}>
            <GripVertical size={18}/>
          </button>
          <span className="sequence">{String(index+1).padStart(2,'0')}</span>
          <div className="leg-info">
            <strong>{label}</strong>
            <small>{!index ? 'Departure' : previous && point
              ? formatLeg(navigationLeg(previous.position,point.position,speed)).replace('° true','°T') : 'Leg unavailable'}</small>
          </div>
          <button type="button" aria-label={'Remove '+label} onClick={()=>saveStops(route.waypointIds.filter((_,i)=>i!==index))}>
            <X size={16}/>
          </button>
        </li>;
      })}
    </ol>
    <span className="sr-only" role="status">{message}</span>
  </>;
}
