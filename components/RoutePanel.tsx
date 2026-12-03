import { useState } from 'react';
import { SigmaButton, SigmaPanel, SigmaSelect, SigmaStatus, SigmaTextField } from '@flightworks/sigma-ui';
import { formatLeg, navigationLeg } from '../utils/navigation';
import { MAX_ROUTE_NAME_LENGTH, moveRouteStop, type LocalRoute } from '../utils/routes';
import type { LocalWaypoint } from '../utils/waypoints';

export function RoutePanel({ routes, selected, waypoints, speed, storageFailed, onSelect, onSave, onClose }: {
  routes: LocalRoute[];
  selected: LocalRoute | undefined;
  waypoints: LocalWaypoint[];
  speed: number;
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
    <SigmaPanel title="Routes" className="map-inspector">
      <div className="mb-3 flex flex-wrap gap-2">
        <SigmaButton tone="primary" onClick={() => {
          const id = `route-${crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
          onSave([...routes, { id, name: `Route ${routes.length + 1}`, waypointIds: [] }]);
          setConfirmDelete(false);
          onSelect(id);
        }}>New route</SigmaButton>
        <SigmaButton onClick={onClose}>Close</SigmaButton>
      </div>
      {storageFailed && <SigmaStatus level="warning">Storage unavailable. Route changes are kept for this session.</SigmaStatus>}
      {routes.length > 0 && (
        <SigmaSelect label="Route shown on map" value={selected?.id ?? ''} onChange={event => {
          setConfirmDelete(false);
          onSelect(event.target.value);
        }}>
          <option value="">None</option>
          {routes.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}
        </SigmaSelect>
      )}
      {selected && <RouteEditor key={selected.id} route={selected} waypoints={waypoints} speed={speed} onSave={save} />}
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
      ) : <SigmaButton className="mt-3" tone="danger" onClick={() => setConfirmDelete(true)}>Delete route</SigmaButton>)}
    </SigmaPanel>
  );
}

function RouteEditor({ route, waypoints, speed, onSave }: {
  route: LocalRoute; waypoints: LocalWaypoint[]; speed: number; onSave: (route: LocalRoute) => void;
}) {
  const [name, setName] = useState(route.name);
  const [waypointId, setWaypointId] = useState('');
  const byId = new Map(waypoints.map(point => [point.id, point]));
  const saveStops = (waypointIds: string[]) => onSave({ ...route, waypointIds });

  return (
    <>
      <form className="mt-3 space-y-2" onSubmit={event => {
        event.preventDefault();
        if (name.trim()) onSave({ ...route, name: name.trim() });
      }}>
        <SigmaTextField label="Route name" value={name} onChange={event => setName(event.target.value)} maxLength={MAX_ROUTE_NAME_LENGTH} />
        <SigmaButton type="submit" disabled={!name.trim() || name.trim() === route.name}>Rename route</SigmaButton>
      </form>
      <div className="my-3 space-y-2">
        <SigmaSelect label="Local waypoint" value={waypointId} onChange={event => setWaypointId(event.target.value)}>
          <option value="">Choose a waypoint</option>
          {waypoints.map(point => <option key={point.id} value={point.id}>{point.label}</option>)}
        </SigmaSelect>
        <SigmaButton disabled={!byId.has(waypointId)} onClick={() => saveStops([...route.waypointIds, waypointId])}>Add waypoint</SigmaButton>
      </div>
      <ol aria-label="Route waypoints" className="space-y-2">
        {route.waypointIds.map((id, index) => {
          const point = byId.get(id);
          const previous = byId.get(route.waypointIds[index - 1]);
          const label = point?.label ?? 'Waypoint unavailable';
          return (
            <li key={`${id}-${index}`} className="rounded border border-slate-600 px-2 py-2">
              <p>{index + 1}. {label}</p>
              {index > 0 && <p className="text-sm text-slate-300">{previous && point
                ? formatLeg(navigationLeg(previous.position, point.position, speed)) : 'Leg unavailable'}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                <SigmaButton disabled={index === 0} onClick={() => saveStops(moveRouteStop(route.waypointIds, index, index - 1))}>Up</SigmaButton>
                <SigmaButton disabled={index === route.waypointIds.length - 1}
                  onClick={() => saveStops(moveRouteStop(route.waypointIds, index, index + 1))}>Down</SigmaButton>
                <SigmaButton onClick={() => saveStops(route.waypointIds.filter((_, position) => position !== index))}>Remove</SigmaButton>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm text-slate-300">Leg estimates use the displayed speed. Demonstration only.</p>
    </>
  );
}
