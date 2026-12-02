import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { EntityType, type Entity, type Position, type PrototypeSettings, type SystemStatus } from '../types';
import { HelicopterSymbol, WaypointSymbol, EnemySymbol, AirportSymbol } from './IconSymbols';
import { PieMenu, type PieMenuOption, type PieMenuProps } from '@flightworks/sigma-ui/pie-menu';
import { StabilizedMap, createStabilizedMarkerIcon, type MapContext, type StabilizedMapProps } from '@flightworks/sigma-map/stabilized';
import type { DisplayWaypoint } from '../utils/waypoints';
import { mapPositionAtClientPoint } from '../utils/mapPosition';
import { isSurfaceTrack, type SurfaceTrack } from '../utils/surfaceTracks';
import { SurfaceTrackSymbol } from './SurfaceTrackSymbol';
import {
  MapPin, Crosshair, Navigation, Trash2, CircleDashed,
  Zap, Shield, FileText, Scan, Eye, Slash, Target, Settings, Router,
  Lock, Anchor, Flag, Video, Wifi, Globe, Thermometer, Activity,
  ArrowLeftRight, CornerUpRight, Flame, TrendingUp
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
  entities: Entity[];
  waypoints: readonly DisplayWaypoint[];
  onCreateWaypoint: (position: Position) => void;
  onPlaceWaypoint?: (position: Position) => void;
  onToggleSurfaceTracks: () => void;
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

function PositionedPieMenu({ positionAt, getOptions, ...props }: Omit<PieMenuProps, 'options'> & {
  positionAt: (x: number, y: number) => Position | undefined;
  getOptions: (position: Position | undefined) => PieMenuOption[];
}) {
  // Keep the position under the original menu anchor while the stabilized map moves.
  const [position] = useState(() => positionAt(props.x, props.y));
  return <PieMenu {...props} options={getOptions(position)} />;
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

function SurfaceTrackMarker({ track, rotation, selected, events, showVector }: SymbolMarkerProps & { track: SurfaceTrack; showVector: boolean }) {
  const { id, classification, trackNumber, heading, speed } = track;
  const icon = useMemo(() => createStabilizedMarkerIcon(id, '', (
    <SurfaceTrackSymbol {...{ classification, trackNumber, heading, speed, rotation, selected, showVector }} />
  ), rotation), [id, classification, trackNumber, heading, speed, rotation, selected, showVector]);
  return <Marker position={[track.position.lat, track.position.lon]} icon={icon} eventHandlers={events} zIndexOffset={selected ? 1000 : 0} />;
}

export const MapDisplay: React.FC<MapDisplayProps> = ({
  ownship, entities, waypoints, onCreateWaypoint, onPlaceWaypoint, onToggleSurfaceTracks,
  systems, selectedEntityId, gestureSettings, setGestureSettings, onSelectEntity, ...view
}) => {
  const mapRef = useRef<L.Map | null>(null);
  const releasePoint = useRef<{ x: number; y: number } | null>(null);
  const multiTouch = useRef(false);
  const positionAt = (x: number, y: number) => mapRef.current ? mapPositionAtClientPoint(mapRef.current, x, y) : undefined;

  const select = (id: string | null) => {
    if (onPlaceWaypoint) {
      if (id === null && releasePoint.current) {
        const position = positionAt(releasePoint.current.x, releasePoint.current.y);
        releasePoint.current = null;
        if (position) onPlaceWaypoint(position);
      }
      return;
    }
    onSelectEntity(id);
  };

  const inspectionEvents = (id: string, markerEvents: (id: string) => L.LeafletEventHandlerFnMap): L.LeafletEventHandlerFnMap => ({
    ...markerEvents(id),
    click: () => select(id),
    keydown: (event: L.LeafletKeyboardEvent) => {
      if (event.originalEvent.key !== 'Enter' && event.originalEvent.key !== ' ') return;
      event.originalEvent.preventDefault();
      select(id);
    },
  });

  const getPieOptions = (pieMenu: MapContext, position?: Position): PieMenuOption[] => {
    if (pieMenu.type === 'ENTITY') {
      return [
        { label: 'NAV', icon: Navigation, color: 'primary', subOptions: [{ label: 'DIRECT', icon: Crosshair, action: () => alert('NAV: Direct To Initiated'), color: 'primary' }, { label: 'HOLD', icon: CircleDashed, action: () => alert('NAV: Holding Pattern Established') }, { label: 'FPL', icon: FileText, action: () => alert('NAV: Added to Flight Plan') }, { label: 'OFFSET', icon: ArrowLeftRight, action: () => alert('NAV: 5nm Right Offset Applied') }] },
        { label: 'ENGAGE', icon: Target, color: 'danger', subOptions: [{ label: 'AUTH', icon: Flame, action: () => alert('ENGAGE: Weapons Free - Authorized'), color: 'danger' }, { label: 'ABORT', icon: Shield, action: () => alert('ENGAGE: Attack Aborted') }, { label: 'SPI', icon: Crosshair, action: () => alert('ENGAGE: Sensor Point of Interest Set') }] },
        { label: 'COMMS', icon: Router, subOptions: [{ label: 'TEXT', icon: FileText, action: () => alert('COMMS: Text Message Sent') }, { label: 'HANDOFF', icon: CornerUpRight, action: () => alert('COMMS: Handoff Initiated') }, { label: 'SQUAWK', icon: Lock, action: () => alert('COMMS: Squawk Code Interrogated') }, { label: 'DLINK', icon: Wifi, action: () => alert('COMMS: Datalink Connection Established') }] },
        { label: 'SENSORS', icon: Scan, subOptions: [{ label: 'FLIR', icon: Video, action: () => alert('SENSORS: FLIR Slewed to Target') }, { label: 'STT', icon: Target, action: () => alert('SENSORS: Radar Single Target Track (STT)'), color: 'danger' }, { label: 'LSR', icon: Zap, action: () => alert('SENSORS: Laser Designator Active') }] },
        { label: 'ADMIN', icon: Trash2, color: 'danger', subOptions: [{ label: 'DELETE', icon: Trash2, action: () => alert('ADMIN: Entity Deleted'), color: 'danger' }, { label: 'PROP', icon: Settings, action: () => alert('ADMIN: Properties Opened') }] }
      ];
    } else {
      return [
        { label: 'DROP', icon: MapPin, subOptions: [
          { label: 'WPT', icon: MapPin, action: () => { if (position) onCreateWaypoint(position); } },
          { label: 'TGT', icon: Target, action: () => alert('MAP: Target Designated'), color: 'danger' },
          { label: 'LZ', icon: Flag, action: () => alert('MAP: Landing Zone Marked') },
          { label: 'FARP', icon: Anchor, action: () => alert('MAP: FARP Location Added') },
        ] },
        { label: 'TRACKS', icon: TrendingUp, subOptions: [
          { label: 'VECTOR', icon: ArrowLeftRight, action: () => setGestureSettings(s => ({ ...s, showSpeedVectors: !s.showSpeedVectors })), color: gestureSettings.showSpeedVectors ? 'primary' : 'default' },
          { label: 'LABELS', icon: FileText, action: () => alert('TRACKS: Global Labels Toggled') },
          { label: 'CLR ALL', icon: Trash2, action: () => alert('TRACKS: All Tracks Cleared'), color: 'danger' },
          { label: 'SURFACE', icon: Anchor, action: onToggleSurfaceTracks, color: systems.ais ? 'primary' : 'default' },
        ] },
        { label: 'TOOLS', icon: Settings, subOptions: [{ label: 'RULER', icon: Slash, action: () => alert('TOOLS: Measure Mode Active') }, { label: 'MARK', icon: Crosshair, action: () => alert('TOOLS: Mark Point Created') }, { label: 'ELEV', icon: Activity, action: () => alert('TOOLS: Elevation Profile') }] },
        { label: 'VIEW', icon: Eye, subOptions: [{ label: 'CLR', icon: Eye, action: () => alert('VIEW: Declutter') }, { label: 'NVG', icon: Globe, action: () => alert('VIEW: Night Vision Mode') }, { label: 'THERM', icon: Thermometer, action: () => alert('VIEW: Thermal Mode') }] }
      ];
    }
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
    <div className="absolute inset-0" onPointerDownCapture={event => {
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
        onSelectEntity={select}
        layers={<TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />}
        renderMarkers={(rotation, markerEvents) => (
          <>
            <MapReference mapRef={mapRef} />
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
        )}
        renderContextMenu={(context, close) => {
          if (onPlaceWaypoint) return null;
          const props = { x: context.x, y: context.y, onClose: close,
            glowIntensity: gestureSettings.glowIntensity, hapticEnabled: gestureSettings.hapticEnabled };
          if (context.type === 'MAP') {
            return <PositionedPieMenu key={`${context.x},${context.y}`} {...props} title="MAP ACTION"
              positionAt={positionAt} getOptions={position => getPieOptions(context, position)} />;
          }
          const entity = entities.find(item => item.id === context.entityId);
          if (entity?.type === EntityType.SURFACE_TRACK || waypoints.some(waypoint => waypoint.id === context.entityId)) return null;
          return <PieMenu {...props} title={entity?.label || ownship.label} options={getPieOptions(context)} />;
        }}
      />
    </div>
  );
};
