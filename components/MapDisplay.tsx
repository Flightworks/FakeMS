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
import { linePositions, mapOffset } from '../utils/navigation';
import { mapPositionAtClientPoint } from '../utils/mapPosition';
import { amplifierVisibility, isSurfaceTrack, surfaceTrackPositions, type AmplifierVisibility, type SurfaceTrack } from '../utils/surfaceTracks';
import { SurfaceTrackSymbol } from './SurfaceTrackSymbol';
import {
  Anchor, ArrowLeftRight, Crosshair, Eye, Info, ListFilter, MapPin, Move, Pencil, Trash2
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

const isBootstrap = import.meta.env.MODE === 'bootstrap';

function OfflineGrid() {
  const map = useMap();
  useEffect(() => {
    const grid = L.gridLayer({ pane: 'tilePane', className: 'fakems-offline-grid' }).addTo(map);
    return () => { grid.remove(); };
  }, [map]);
  return null;
}

interface MapDisplayProps extends Omit<StabilizedMapProps, 'ownship' | 'gestureSettings' | 'layers' | 'renderMarkers' | 'renderContextMenu'> {
  ownship: Entity;
  origin: Position;
  entities: Entity[];
  waypoints: readonly DisplayWaypoint[];
  onCreateWaypoint: (position: Position) => void;
  onPlaceWaypoint?: (position: Position) => void;
  onToggleSurfaceTracks: () => void;
  onPlaceSurfaceTracks: (positions: ReadonlyMap<string, Position>) => void;
  onInspectPosition: (position: Position) => void;
  onWaypointAction: (id: string, action: WaypointAction) => void;
  onDirectTo?: (id: string) => void;
  onContactAction?: (id: string, action: 'classify' | 'focus' | 'hide') => void;
  routeSegments?: Position[][];
  guidancePosition?: Position;
  systems: SystemStatus;
  selectedEntityId: string | null;
  gestureSettings: PrototypeSettings;
  setGestureSettings: React.Dispatch<React.SetStateAction<PrototypeSettings>>;
}

function MapReference({ mapRef }: { mapRef: React.RefObject<L.Map | null> }) {
  const map = useMap();
  useLayoutEffect(() => {
    mapRef.current = map;
    return () => { mapRef.current = null; };
  }, [map, mapRef]);
  return null;
}

function MapPieMenu(props: PieMenuProps) {
  // The SDK fans the sectors toward the upper left and puts the title above them.
  const { innerWidth: width, innerHeight: height } = window;
  const x = Math.min(Math.max(props.x, Math.min(182, width / 2)), Math.max(width - 144, width / 2));
  const y = Math.min(Math.max(props.y, Math.min(208, height / 2)), Math.max(height - 96, height / 2));
  const pressedInMenu = useRef(false);
  const ignoreOpeningRelease = (event: React.MouseEvent) => {
    // Releasing the original hold must not select a sector shifted under it by clamping.
    if (!pressedInMenu.current && (x !== props.x || y !== props.y)
      && Math.hypot(event.clientX - props.x, event.clientY - props.y) < 20) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[60]" role="group" aria-label={props.title}
      onPointerDownCapture={() => { pressedInMenu.current = true; }}
      onPointerUpCapture={ignoreOpeningRelease} onClickCapture={ignoreOpeningRelease}>
      <PieMenu {...props} x={x} y={y} />
    </div>,
    document.body,
  );
}

function PositionedPieMenu({ positionAt, getOptions, ...props }: Omit<PieMenuProps, 'options'> & {
  positionAt: (x: number, y: number) => Position | undefined;
  getOptions: (position: Position) => PieMenuOption[];
}) {
  // Keep the pressed coordinates even if the menu is clamped or the map moves.
  const [position] = useState(() => positionAt(props.x, props.y));
  return position ? <MapPieMenu {...props} options={getOptions(position)} /> : null;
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
  const { id, classification, trackNumber, heading, speed, received, speedAvailable } = track;
  const icon = useMemo(() => createStabilizedMarkerIcon(id, '', (
    <SurfaceTrackSymbol {...{ classification, trackNumber, heading, speed, rotation, selected, showVector, amplifiers, received, speedAvailable }} />
  ), rotation), [id, classification, trackNumber, heading, speed, rotation, selected, showVector, amplifiers, received, speedAvailable]);
  return <Marker position={[track.position.lat, track.position.lon]} icon={icon} eventHandlers={events} zIndexOffset={selected ? 1000 : 0} />;
}

export const MapDisplay: React.FC<MapDisplayProps> = ({
  ownship, origin, entities, waypoints, onCreateWaypoint, onPlaceWaypoint, onToggleSurfaceTracks,
  onPlaceSurfaceTracks, onInspectPosition, onWaypointAction,
  onDirectTo, onContactAction, routeSegments = [], guidancePosition,
  systems, selectedEntityId, gestureSettings, setGestureSettings, onSelectEntity, ...view
}) => {
  const mapRef = useRef<L.Map | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const entitiesRef = useRef(entities);
  entitiesRef.current = entities;
  const releasePoint = useRef<{ x: number; y: number } | null>(null);
  const multiTouch = useRef(false);
  const positionAt = (x: number, y: number) => mapRef.current ? mapPositionAtClientPoint(mapRef.current, x, y) : undefined;
  const hasSurfaceTracks = entities.some(entity => isSurfaceTrack(entity) && !entity.received);

  useEffect(() => {
    // A GPS fix can arrive after the user has already enabled the demo layer.
    // Read the latest entities from a ref so a later simulation tick does not pin the contacts in place.
    if (systems.ais && hasSurfaceTracks && mapRef.current && viewportRef.current) {
      const tracks = entitiesRef.current.filter(isSurfaceTrack).filter(track => !track.received);
      onPlaceSurfaceTracks(surfaceTrackPositions(mapRef.current, viewportRef.current.getBoundingClientRect(), tracks));
    }
  }, [systems.ais, hasSurfaceTracks, origin, onPlaceSurfaceTracks]);

  const handleMapSelection = (id: string | null) => {
    if (onPlaceWaypoint) {
      if (id === null && releasePoint.current) {
        const position = positionAt(releasePoint.current.x, releasePoint.current.y);
        releasePoint.current = null;
        if (position) onPlaceWaypoint(position);
      }
      return;
    }
    const opensMenu = waypoints.some(waypoint => waypoint.id === id)
      || entities.some(entity => entity.id === id && isSurfaceTrack(entity));
    onSelectEntity(opensMenu ? null : id);
  };

  const inspectionEvents = (id: string, markerEvents: (id: string) => L.LeafletEventHandlerFnMap): L.LeafletEventHandlerFnMap => ({
    ...markerEvents(id),
    keydown: (event: L.LeafletKeyboardEvent) => {
      if (onPlaceWaypoint || (event.originalEvent.key !== 'Enter' && event.originalEvent.key !== ' ')) return;
      event.originalEvent.preventDefault();
      onSelectEntity(id);
    },
  });

  const centerMap = (position: Position) => {
    const base = view.stabMode === StabMode.GND && view.groundAnchor ? view.groundAnchor : ownship.position;
    view.onPan(mapOffset(base, position));
  };

  const getPieOptions = (position: Position, subject?: Entity | DisplayWaypoint): PieMenuOption[] => {
    const ownshipMenu = subject?.id === ownship.id;
    const localWaypoint = subject && 'provenance' in subject && subject.provenance === 'local';
    const contact = subject && 'type' in subject && isSurfaceTrack(subject);
    const localContact = contact && !subject.received;
    const waypointOptions: PieMenuOption[] = localWaypoint
      ? [
          { label: 'EDIT', icon: Pencil, action: () => onWaypointAction(subject.id, 'edit') },
          { label: 'MOVE', icon: Move, action: () => onWaypointAction(subject.id, 'move') },
          { label: 'DELETE', icon: Trash2, color: 'danger', action: () => onWaypointAction(subject.id, 'delete') },
        ]
      : [{ label: subject ? 'NEW HERE' : 'NEW', icon: MapPin, action: () => onCreateWaypoint(position) }];

    const centerOption: PieMenuOption = {
      label: 'CENTER', icon: Crosshair, action: ownshipMenu ? view.onResetStab : () => centerMap(position),
    };
    const viewOptions: PieMenuOption[] = subject ? [centerOption] : [
      { label: systems.ais ? 'HIDE AIS' : 'SHOW AIS', icon: Anchor, action: onToggleSurfaceTracks },
      centerOption,
      {
        label: 'VECTORS', icon: ArrowLeftRight, color: gestureSettings.showSpeedVectors ? 'primary' : 'default',
        action: () => setGestureSettings(settings => ({ ...settings, showSpeedVectors: !settings.showSpeedVectors })),
      },
      {
        label: 'DET', icon: ListFilter, color: gestureSettings.ownshipShowDetails ? 'primary' : 'default',
        action: () => setGestureSettings(settings => ({ ...settings, ownshipShowDetails: !settings.ownshipShowDetails })),
      },
    ];
    if ((localWaypoint || localContact) && onDirectTo) {
      viewOptions.push({ label: 'DIRECT-TO', icon: ArrowLeftRight, action: () => onDirectTo(subject.id) });
    }
    if (contact && onContactAction) {
      viewOptions.push(
        { label: 'FOCUS', icon: Crosshair, action: () => onContactAction(subject.id, 'focus') },
        { label: 'HIDE', icon: Eye, action: () => onContactAction(subject.id, 'hide') },
      );
    }

    // The order fixes the angle of each category in all contexts.
    return [
      { label: 'INFO', icon: Info, action: subject && !ownshipMenu ? () => onSelectEntity(subject.id) : () => onInspectPosition(position) },
      localContact && onContactAction
        ? { label: 'TRACK', icon: Pencil, subOptions: [{ label: 'CLASSIFY', icon: Pencil, action: () => onContactAction(subject.id, 'classify') }] }
        : { label: 'WPT', icon: MapPin, subOptions: waypointOptions },
      { label: 'VIEW', icon: Eye, subOptions: viewOptions },
    ];
  };

  const renderContextMenu = (context: MapContext, close: () => void) => {
    if (onPlaceWaypoint) return null;
    const props = { x: context.x, y: context.y, onClose: close,
      glowIntensity: gestureSettings.glowIntensity, hapticEnabled: gestureSettings.hapticEnabled };
    if (context.type === 'MAP') {
      return <PositionedPieMenu key={`${context.x},${context.y}`} {...props} title="MAP ACTION"
        positionAt={positionAt} getOptions={getPieOptions} />;
    }
    const subject = context.entityId === ownship.id ? ownship
      : waypoints.find(waypoint => waypoint.id === context.entityId) ?? entities.find(entity => entity.id === context.entityId);
    if (!subject) return null;
    return <MapPieMenu {...props} title={subject.label} options={getPieOptions(subject.position, subject)} />;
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
    <div ref={viewportRef} className="absolute inset-0" onPointerDownCapture={event => {
      releasePoint.current = null;
      multiTouch.current = !event.isPrimary;
    }} onPointerMoveCapture={event => {
      // The radial menu can consume the release of the hold that opened it.
      // A subsequent hover over the map must never continue that gesture as a pan.
      if (event.buttons === 0 && event.target instanceof Element && event.target.closest('.leaflet-container')) event.stopPropagation();
    }} onPointerUpCapture={event => {
      if (!onPlaceWaypoint || multiTouch.current || !event.isPrimary || event.button !== 0
        || (event.target instanceof Element && event.target.closest('.custom-entity-icon'))) return;
      releasePoint.current = { x: event.clientX, y: event.clientY };
    }}>
      <StabilizedMap
        {...view}
        ownship={ownship}
        gestureSettings={gestureSettings}
        onSelectEntity={handleMapSelection}
        layers={isBootstrap ? <OfflineGrid /> : <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />}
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
              eventHandlers={markerEvents(ownship.id)}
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
                  eventHandlers={markerEvents(entity.id)}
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
