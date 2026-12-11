import { useState } from 'react';
import { SigmaButton, SigmaPanel, SigmaSelect, SigmaStatus, SigmaTextField } from '@flightworks/sigma-ui';
import { formatLeg, navigationLeg } from '../utils/navigation';
import { appendRouteWaypoint, createLocalRoute, MAX_ROUTE_NAME_LENGTH, moveRouteStop, type LocalRoute } from '../utils/routes';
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
          const route = createLocalRoute(routes);
          onSave([...routes, route]);
          setConfirmDelete(false);
          onSelect(route.id);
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

export function RouteWaypointPicker({ routes, selected, waypoints, waypoint, mode, onApply, onClose }: {
  routes: LocalRoute[];
  selected: string;
  waypoints: LocalWaypoint[];
  waypoint: LocalWaypoint;
  mode: 'append' | 'insert';
  onApply: (routeId: string, legIndex?: number) => void;
  onClose: () => void;
}) {
  const [routeId, setRouteId] = useState(() => routes.find(route => route.id === selected)?.id ?? routes[0]?.id ?? '');
  const [legIndex, setLegIndex] = useState('');
  const route = routes.find(route => route.id === routeId);
  const byId = new Map(waypoints.map(point => [point.id, point]));
  const inserting = mode === 'insert';
  const title = inserting ? 'Insert into route' : 'Add to route';
  const legs = route?.waypointIds.slice(0, -1).flatMap((id, index) => {
    const from = byId.get(id);
    const to = byId.get(route.waypointIds[index + 1]);
    if (!from || !to || from.id === waypoint.id || to.id === waypoint.id) return [];
    return [{ index, from, to }];
  }) ?? [];
  const selectedLeg = legs.find(leg => String(leg.index) === legIndex);
  const canAppend = route && appendRouteWaypoint(route, waypoint.id) !== route;
  const canApply = inserting ? !!selectedLeg : !!canAppend;

  return (
    <SigmaPanel title={title} className="map-inspector">
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        if (route && canApply) onApply(route.id, inserting ? selectedLeg?.index : undefined);
      }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}>
        <p>Waypoint: {waypoint.label}</p>
        {routes.length > 0 && (
          <SigmaSelect autoFocus label="Route" value={routeId} onChange={event => {
            setRouteId(event.target.value);
            setLegIndex('');
          }}>
            {routes.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
          </SigmaSelect>
        )}
        {inserting && legs.length > 0 && (
          <SigmaSelect label="Route leg" value={legIndex} onChange={event => setLegIndex(event.target.value)}>
            <option value="">Choose a leg</option>
            {legs.map(({ index, from, to }) => (
              <option key={index} value={index}>{index + 1}. {from.label} → {to.label}</option>
            ))}
          </SigmaSelect>
        )}
        {selectedLeg && (
          <SigmaStatus>{selectedLeg.from.label} → {waypoint.label} → {selectedLeg.to.label}</SigmaStatus>
        )}
        {routes.length === 0 && <SigmaStatus>Create a route from the Routes panel first.</SigmaStatus>}
        {route && inserting && legs.length === 0 && <SigmaStatus>No eligible leg in this route.</SigmaStatus>}
        {route && !inserting && !canAppend && <SigmaStatus>This route already ends at {waypoint.label}.</SigmaStatus>}
        <div className="flex flex-wrap gap-2">
          <SigmaButton type="submit" tone="primary" disabled={!canApply}>{title}</SigmaButton>
          <SigmaButton autoFocus={routes.length === 0} onClick={onClose}>Cancel</SigmaButton>
        </div>
      </form>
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
  const appendedRoute = appendRouteWaypoint(route, waypointId);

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
        <SigmaSelect label="Route point" value={waypointId} onChange={event => setWaypointId(event.target.value)}>
          <option value="">Choose a route point</option>
          {waypoints.map(point => <option key={point.id} value={point.id}>{point.label}</option>)}
        </SigmaSelect>
        <SigmaButton disabled={!byId.has(waypointId) || appendedRoute === route} onClick={() => onSave(appendedRoute)}>Add waypoint</SigmaButton>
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
