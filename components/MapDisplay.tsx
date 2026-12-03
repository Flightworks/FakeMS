import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { EntityType, StabMode, type Entity, type Position, type PrototypeSettings, type SystemStatus } from '../types';
import { HelicopterSymbol, WaypointSymbol, EnemySymbol, AirportSymbol } from './IconSymbols';
import { PieMenu, type PieMenuOption, type PieMenuProps } from '@flightworks/sigma-ui/pie-menu';
import { StabilizedMap, createStabilizedMarkerIcon, type MapContext, type StabilizedMapProps } from '@flightworks/sigma-map/stabilized';
import type { DisplayWaypoint, WaypointAction } from '../utils/waypoints';
import type { RouteStop } from '../utils/routes';
import { linePositions, mapOffset } from '../utils/navigation';
import { mapPositionAtClientPoint } from '../utils/mapPosition';
import { amplifierVisibility, isSurfaceTrack, surfaceTrackPositions, type AmplifierVisibility, type SurfaceTrack } from '../utils/surfaceTracks';
import { SurfaceTrackSymbol } from './SurfaceTrackSymbol';
import {
  Crosshair, EyeOff, Focus, Info, MapPin, Move, Navigation, Pencil, Route, Trash2
} from 'lucide-react';

// Fix Leaflet's default icon path issues
// @ts-ignore
import icon from 'leaflet/dist/images/marker-icon.png';
// @ts-ignore
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

const DefaultIcon = L.icon({
  iconUrl: icon,
  shadowUrl: iconShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41]
});
L.Marker.prototype.options.icon = DefaultIcon;

interface MapDisplayProps extends Omit<StabilizedMapProps, 'ownship' | 'gestureSettings' | 'layers' | 'renderMarkers' | 'renderContextMenu'> {
  ownship: Entity;
  origin: Position;
  entities: Entity[];
  waypoints: readonly DisplayWaypoint[];
  onCreateWaypoint: (position: Position) => void;
  onPlaceWaypoint?: (position: Position) => void;
  onPlaceSurfaceTracks: (positions: ReadonlyMap<string, Position>) => void;
  onInspectPosition: (position: Position) => void;
  onWaypointAction: (id: string, action: WaypointAction) => void;
  onDirectTo?: (target: string | Position) => void;
  onContactAction?: (id: string, action: 'classify' | 'focus' | 'hide') => void;
  onRouteStop?: (stop: RouteStop) => void;
  routeSelected?: boolean;
  buildingRoute?: boolean;
  routeSegments?: Position[][];
  guidancePosition?: Position;
  systems: SystemStatus;
  selectedEntityId: string | null;
  gestureSettings: PrototypeSettings;
}

function MapReference({ mapRef }: { mapRef: React.RefObject<L.Map | null> }) {
  const map = useMap();
  useLayoutEffect(() => {
    mapRef.current = map;
    return () => { mapRef.current = null; };
  }, [map, mapRef]);
  return null;
}

type MapPieMenuProps = Omit<PieMenuProps, 'options'> & { options: (PieMenuOption | null)[] };

const emptySector: PieMenuOption = { label: '', icon: () => null };

function MapPieMenu({ options, ...props }: MapPieMenuProps) {
  // The SDK fans the sectors toward the upper left and puts the title above them.
  const { innerWidth: width, innerHeight: height } = window;
  const x = Math.min(Math.max(props.x, Math.min(182, width / 2)), Math.max(width - 144, width / 2));
  const bottom = options.some(option => option?.subOptions) ? 160 : 96;
  const y = Math.min(Math.max(props.y, Math.min(208, height / 2)), Math.max(height - bottom, height / 2));
  const emptySlots = options.flatMap((option, index) => option ? [] : [index + 1]).join(' ');
  const pressedInMenu = useRef(false);
  const ignoreOpeningRelease = (event: React.MouseEvent) => {
    // Releasing the original hold must not select a sector shifted under it by clamping.
    if (!pressedInMenu.current && (x !== props.x || y !== props.y)
      && Math.hypot(event.clientX - props.x, event.clientY - props.y) < 20) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  const handleMenuRelease = (event: React.PointerEvent<HTMLDivElement>) => {
    ignoreOpeningRelease(event);
    if (event.defaultPrevented || event.pointerType !== 'touch') return;

    // The compatibility click can land on a control exposed by closing the pie on pointerup.
    const { currentTarget: overlay, clientX, clientY } = event;
    const guard = new AbortController();
    const once = { capture: true, once: true, signal: guard.signal };
    document.addEventListener('pointerdown', () => guard.abort(), once);
    document.addEventListener('click', click => {
      if (click.detail > 0 && !overlay.contains(click.target as Node)
        && Math.hypot(click.clientX - clientX, click.clientY - clientY) < 20) {
        click.preventDefault();
        click.stopPropagation();
      }
      guard.abort();
    }, once);
    window.setTimeout(() => guard.abort(), 450);
  };

  return createPortal(
    <div className="map-pie-menu fixed inset-0 z-[60]" role="group" aria-label={props.title} data-empty-slots={emptySlots}
      onPointerDownCapture={() => { pressedInMenu.current = true; }}
      onPointerUpCapture={handleMenuRelease} onClickCapture={ignoreOpeningRelease}
      onPointerCancel={props.onClose}>
      <PieMenu {...props} options={options.map(option => option ?? emptySector)} x={x} y={y} />
    </div>,
    document.body,
  );
}

function PositionedPieMenu({ positionAt, getOptions, ...props }: Omit<MapPieMenuProps, 'options'> & {
  positionAt: (x: number, y: number) => Position | undefined;
  getOptions: (position: Position) => MapPieMenuProps['options'];
}) {
  // Keep the pressed coordinates even if the menu is clamped or the map moves.
  const [position] = useState(() => positionAt(props.x, props.y));
  return position ? <MapPieMenu {...props} options={getOptions(position)} /> : <DismissMapMenu close={props.onClose} />;
}

function DismissMapMenu({ close }: { close: () => void }) {
  useLayoutEffect(close, [close]);
  return null;
}

interface MapPress {
  pointerId: number;
  entityId?: string;
  x: number;
  y: number;
  startedAt: number;
  phase: 'holding' | 'short' | 'long' | 'cancelled';
  routeStopAdded?: boolean;
}

interface SymbolMarkerProps {
  rotation: number;
  selected: boolean;
  events: L.LeafletEventHandlerFnMap;
}

function WaypointMarker({ waypoint, rotation, selected, events }: SymbolMarkerProps & { waypoint: DisplayWaypoint }) {
  const received = waypoint.provenance === 'received';
  const { lat, lon } = waypoint.position;
  const position = useMemo<L.LatLngTuple>(() => [lat, lon], [lat, lon]);
  const icon = useMemo(() => createStabilizedMarkerIcon(waypoint.id, waypoint.label, (
    <>
      <WaypointSymbol selected={selected} received={received} rotation={rotation} />
      <span className="sr-only">{received ? 'Received waypoint' : 'Local waypoint'}</span>
    </>
  ), rotation), [waypoint.id, waypoint.label, rotation, selected, received]);
  return <Marker position={position} icon={icon} eventHandlers={events} zIndexOffset={selected ? 1000 : 0} />;
}

function surfaceAmplifierModes(entities: readonly Entity[], enabled: boolean, map: L.Map | null, selectedId: string | null) {
  const tracks = enabled ? entities.filter(isSurfaceTrack) : [];
  const points = tracks.map(track => {
    if (!map) return { x: Number.NaN, y: Number.NaN };
    const point = map.latLngToContainerPoint([track.position.lat, track.position.lon]);
    return { x: point.x, y: point.y };
  });
  return new Map(tracks.map((track, index) => [
    track.id,
    Number.isNaN(points[index].x) ? 'full' as const : amplifierVisibility(index, points, track.id === selectedId),
  ]));
}

function SurfaceTrackMarker({ track, rotation, selected, events, showVector, amplifiers }: SymbolMarkerProps & {
  track: SurfaceTrack;
  showVector: boolean;
  amplifiers: AmplifierVisibility;
}) {
  const { id, classification, trackNumber, heading, speed } = track;
  const icon = useMemo(() => createStabilizedMarkerIcon(id, '', (
    <SurfaceTrackSymbol {...{ classification, trackNumber, heading, speed, rotation, selected, showVector, amplifiers }} />
  ), rotation), [id, classification, trackNumber, heading, speed, rotation, selected, showVector, amplifiers]);
  return <Marker position={[track.position.lat, track.position.lon]} icon={icon} eventHandlers={events} zIndexOffset={selected ? 1000 : 0} />;
}

export const MapDisplay: React.FC<MapDisplayProps> = ({
  ownship, origin, entities, waypoints, onCreateWaypoint, onPlaceWaypoint,
  onPlaceSurfaceTracks, onInspectPosition, onWaypointAction,
  onDirectTo, onContactAction, onRouteStop, routeSelected, buildingRoute, routeSegments = [], guidancePosition,
  systems, selectedEntityId, gestureSettings, onSelectEntity, ...view
}) => {
  const mapRef = useRef<L.Map | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const entitiesRef = useRef(entities);
  entitiesRef.current = entities;
  const releasePoint = useRef<{ x: number; y: number } | null>(null);
  const press = useRef<MapPress | null>(null);
  const positionAt = (x: number, y: number) => mapRef.current ? mapPositionAtClientPoint(mapRef.current, x, y) : undefined;
  const hasSurfaceTracks = entities.some(isSurfaceTrack);

  useEffect(() => {
    // A GPS fix can arrive after the user has already enabled the demo layer.
    // Read the latest entities from a ref so a later simulation tick does not pin the contacts in place.
    if (systems.ais && hasSurfaceTracks && mapRef.current && viewportRef.current) {
      const tracks = entitiesRef.current.filter(isSurfaceTrack);
      onPlaceSurfaceTracks(surfaceTrackPositions(mapRef.current, viewportRef.current.getBoundingClientRect(), tracks));
    }
  }, [systems.ais, hasSurfaceTracks, origin, onPlaceSurfaceTracks]);

  const handleMapSelection = (id: string | null) => {
    const activePress = press.current;
    if (activePress?.phase !== 'short') return;
    if (onPlaceWaypoint) {
      if (id === null && releasePoint.current) {
        const position = positionAt(releasePoint.current.x, releasePoint.current.y);
        releasePoint.current = null;
        if (position) onPlaceWaypoint(position);
      }
      return;
    }
    if (id && buildingRoute && onRouteStop
      && waypoints.some(waypoint => waypoint.id === id && waypoint.provenance === 'local')) {
      if (!activePress.routeStopAdded) onRouteStop({ waypointId: id });
      activePress.routeStopAdded = true;
      return;
    }
    onSelectEntity(null);
  };

  const inspectionEvents = (id: string, markerEvents: (id: string) => L.LeafletEventHandlerFnMap): L.LeafletEventHandlerFnMap => {
    const events = markerEvents(id);
    return {
      ...events,
      mousedown: event => {
        // A compatibility mouse event can hit the waypoint that was just moved under the finger.
        if (press.current?.entityId === id && press.current.phase !== 'cancelled') events.mousedown?.(event);
      },
      keydown: (event: L.LeafletKeyboardEvent) => {
        if (onPlaceWaypoint || (event.originalEvent.key !== 'Enter' && event.originalEvent.key !== ' ')) return;
        event.originalEvent.preventDefault();
        if (buildingRoute && onRouteStop && waypoints.some(waypoint => waypoint.id === id && waypoint.provenance === 'local')) {
          onRouteStop({ waypointId: id });
        } else if (id === ownship.id) {
          onInspectPosition(ownship.position);
        } else {
          onSelectEntity(id);
        }
      },
    };
  };

  const centerMap = (position: Position) => {
    const base = view.stabMode === StabMode.GND && view.groundAnchor ? view.groundAnchor : ownship.position;
    view.onPan(mapOffset(base, position));
  };

  const routeOption = (stop: RouteStop): PieMenuOption | null => onRouteStop
    ? { label: routeSelected ? 'ADD STOP' : 'START ROUTE', icon: Route, action: () => onRouteStop(stop) }
    : null;
  const directToOption = (target: string | Position): PieMenuOption | null => onDirectTo
    ? { label: 'DIRECT-TO', icon: Navigation, action: () => onDirectTo(target) }
    : null;
  const centerOption = (position: Position, reset = false): PieMenuOption => ({
    label: 'CENTER', icon: Crosshair, action: reset ? view.onResetStab : () => centerMap(position),
  });

  const positionOptions = (position: Position): MapPieMenuProps['options'] => [
    { label: 'INFO', icon: Info, action: () => onInspectPosition(position) },
    { label: 'NEW WPT', icon: MapPin, action: () => onCreateWaypoint(position) },
    routeOption({ position }),
    directToOption(position),
    centerOption(position),
  ];

  const objectOptions = (subject: Entity | DisplayWaypoint): MapPieMenuProps['options'] => {
    const { id, position } = subject;
    const ownshipMenu = id === ownship.id;
    const info: PieMenuOption = { label: 'INFO', icon: Info,
      action: ownshipMenu ? () => onInspectPosition(position) : () => onSelectEntity(id) };
    const center = centerOption(position, ownshipMenu);

    // Keep the angular slots for info, object actions, route/focus, guidance and centering.
    if ('provenance' in subject) {
      if (subject.provenance === 'received') {
        return [info, { label: 'COPY WPT', icon: MapPin, action: () => onCreateWaypoint(position) }, null, null, center];
      }
      const manage: PieMenuOption = { label: 'WPT', icon: MapPin, subOptions: [
        { label: 'EDIT', icon: Pencil, action: () => onWaypointAction(id, 'edit') },
        { label: 'MOVE', icon: Move, action: () => onWaypointAction(id, 'move') },
        { label: 'DELETE', icon: Trash2, color: 'danger', action: () => onWaypointAction(id, 'delete') },
      ] };
      return [info, manage, routeOption({ waypointId: id }), directToOption(id), center];
    }
    if (isSurfaceTrack(subject) && onContactAction) {
      const track: PieMenuOption = { label: 'TRACK', icon: Pencil, subOptions: [
        { label: 'CLASSIFY', icon: Pencil, action: () => onContactAction(id, 'classify') },
        { label: 'HIDE', icon: EyeOff, action: () => onContactAction(id, 'hide') },
      ] };
      const focus: PieMenuOption = { label: 'FOCUS', icon: Focus, action: () => onContactAction(id, 'focus') };
      return [info, track, focus, directToOption(id), center];
    }
    return [info, null, null, subject.type === EntityType.AIRPORT ? directToOption(id) : null, center];
  };

  const renderContextMenu = (context: MapContext, close: () => void) => {
    const activePress = press.current;
    if (onPlaceWaypoint || activePress?.phase === 'cancelled' || activePress?.routeStopAdded) {
      return <DismissMapMenu close={close} />;
    }
    const props = { x: context.x, y: context.y, onClose: close,
      glowIntensity: gestureSettings.glowIntensity, hapticEnabled: gestureSettings.hapticEnabled };
    // The SDK reports the hit target. A hold acts on its start position even over an object.
    if (context.type === 'MAP' || activePress?.phase === 'holding' || activePress?.phase === 'long') {
      const { x, y } = activePress ?? context;
      return <PositionedPieMenu key={`${x},${y}`} {...props} x={x} y={y} title="MAP ACTION"
        positionAt={positionAt} getOptions={positionOptions} />;
    }
    const subject = context.entityId === ownship.id ? ownship
      : waypoints.find(waypoint => waypoint.id === context.entityId) ?? entities.find(entity => entity.id === context.entityId);
    if (!subject) return <DismissMapMenu close={close} />;
    return <MapPieMenu {...props} title={subject.label} options={objectOptions(subject)} />;
  };

  const createEntityIcon = (entity: Entity, rotation: number, isSelected: boolean) => {
    let IconComponent;
    switch (entity.type) {
      case EntityType.OWNSHIP: IconComponent = <HelicopterSymbol />; break;
      case EntityType.ENEMY: IconComponent = <EnemySymbol selected={isSelected} />; break;
      case EntityType.AIRPORT: IconComponent = <AirportSymbol selected={isSelected} />; break;
      default: IconComponent = <WaypointSymbol selected={isSelected} />;
    }

    return createStabilizedMarkerIcon(entity.id, entity.label, IconComponent, rotation, entity.heading);
  };

  return (
    <div ref={viewportRef} className="fakems-map absolute inset-0" onContextMenu={event => event.preventDefault()}
      onDragStart={event => {
        if (event.target instanceof HTMLImageElement && event.target.classList.contains('leaflet-tile')) event.preventDefault();
      }} onPointerDownCapture={event => {
      if (!(event.target instanceof Element) || !event.target.closest('.leaflet-container')) return;
      releasePoint.current = null;
      if (!event.isPrimary) {
        if (press.current) press.current.phase = 'cancelled';
        return;
      }
      const marker = event.target.closest('.custom-entity-icon');
      const entityId = marker?.querySelector<HTMLElement>('[data-entity-id]')?.dataset.entityId;
      press.current = { pointerId: event.pointerId, entityId, x: event.clientX, y: event.clientY,
        startedAt: event.timeStamp, phase: event.button === 0 ? 'holding' : 'cancelled' };
    }} onPointerMoveCapture={event => {
      // The radial menu can consume the release of the hold that opened it.
      // A subsequent hover over the map must never continue that gesture as a pan.
      if (event.buttons === 0 && event.target instanceof Element && event.target.closest('.leaflet-container')) event.stopPropagation();
    }} onPointerUpCapture={event => {
      const activePress = press.current;
      if (!activePress || activePress.pointerId !== event.pointerId || activePress.phase !== 'holding') return;
      activePress.phase = event.timeStamp - activePress.startedAt <= gestureSettings.tapThreshold ? 'short' : 'long';
      if (!onPlaceWaypoint || activePress.phase !== 'short' || !(event.target instanceof Element)
        || !event.target.closest('.leaflet-container') || event.target.closest('.custom-entity-icon')) return;
      releasePoint.current = { x: event.clientX, y: event.clientY };
    }} onPointerCancelCapture={event => {
      if (press.current?.pointerId === event.pointerId) press.current.phase = 'cancelled';
    }}>
      <StabilizedMap
        {...view}
        ownship={ownship}
        gestureSettings={gestureSettings}
        onSelectEntity={handleMapSelection}
        layers={<TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />}
        renderMarkers={(rotation, markerEvents) => {
          const amplifiers = surfaceAmplifierModes(entities, systems.ais, mapRef.current, selectedEntityId);
          return (
          <>
            <MapReference mapRef={mapRef} />
            {routeSegments.map((points, index) => <Polyline key={index} interactive={false}
              positions={linePositions(points, ownship.position.lon)} pathOptions={{ color: '#67e8f9', weight: 3 }} />)}
            {guidancePosition && <Polyline interactive={false} positions={linePositions([ownship.position, guidancePosition], ownship.position.lon)}
              pathOptions={{ color: '#fbbf24', weight: 3, dashArray: '8 6' }} />}
            <Marker
              position={[ownship.position.lat, ownship.position.lon]}
              icon={createEntityIcon(ownship, rotation, selectedEntityId === ownship.id)}
              eventHandlers={inspectionEvents(ownship.id, markerEvents)}
            />
            {entities
              .filter(entity => {
                if (entity.type === EntityType.ENEMY) return systems.radar;
                if (entity.type === EntityType.FRIENDLY) return systems.adsb;
                return entity.type !== EntityType.SURFACE_TRACK || systems.ais;
              })
              .map(entity => isSurfaceTrack(entity) ? (
                <SurfaceTrackMarker key={entity.id} track={entity} rotation={rotation}
                  selected={selectedEntityId === entity.id} showVector={gestureSettings.showSpeedVectors}
                  amplifiers={amplifiers.get(entity.id) ?? 'full'}
                  events={inspectionEvents(entity.id, markerEvents)} />
              ) : (
                <Marker
                  key={entity.id}
                  position={[entity.position.lat, entity.position.lon]}
                  icon={createEntityIcon(entity, rotation, selectedEntityId === entity.id)}
                  eventHandlers={inspectionEvents(entity.id, markerEvents)}
                />
              ))}
            {waypoints.map(waypoint => (
              <WaypointMarker key={waypoint.id} waypoint={waypoint} rotation={rotation} selected={selectedEntityId === waypoint.id}
                events={inspectionEvents(waypoint.id, markerEvents)} />
            ))}
          </>
          );
        }}
        renderContextMenu={renderContextMenu}
      />
    </div>
  );
};
