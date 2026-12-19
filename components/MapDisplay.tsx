import { generateTrackSymbol } from '../utils/trackSymbol';
import { scenarioTrackPresentation } from '../utils/scenarioTracks';
import { TrackSymbolMark } from './TrackSymbolMark';
import {Ruler} from "../hmi/map/measurement/Ruler";
import {distanceBetween,bearingBetween} from "../utils/geo";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Circle, CircleMarker, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { EntityType, StabMode, type Entity, type Position, type PrototypeSettings, type SystemStatus } from '../types';
import { HelicopterSymbol, WaypointSymbol, AirportSymbol } from './IconSymbols';
import { PieMenu, type PieMenuOption, type PieMenuProps } from '@flightworks/sigma-ui/pie-menu';
import { StabilizedMap, createStabilizedMarkerIcon, type MapContext, type StabilizedMapProps } from '@flightworks/sigma-map/stabilized';
import type { sampleMission } from '../utils/mission';
import type { LocalWaypoint, DisplayWaypoint, WaypointAction } from '../utils/waypoints';
import { linePositions, mapOffset } from '../utils/navigation';
import { mapPositionAtClientPoint } from '../utils/mapPosition';
import { amplifierVisibility, isSurfaceTrack, surfaceTrackPositions, type AmplifierVisibility, type SurfaceTrack } from '../utils/surfaceTracks';
import { Basemap } from './Basemap';
import type { Fix } from '../utils/useGps';
import { DistanceRings } from './DistanceRings';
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

const ignoreStatus = () => {};

interface MapDisplayProps extends Omit<StabilizedMapProps, 'ownship' | 'gestureSettings' | 'layers' | 'renderMarkers' | 'renderContextMenu'> {
  ownship: Entity;
  origin: Position;
  entities: Entity[];
  waypoints: readonly DisplayWaypoint[];
  onHook?: (id: string | null) => void;
  onOwnshipTap?: () => void;
  real?: boolean;
  streets?: boolean;
  fresh?: boolean;
  gpsFix?: Fix | null;
  trail?: Position[][];
  onMapStatus?: (value: string) => void;
  centerMenuOpen?: boolean;
  onCloseCenterMenu?: () => void;
  onAddStop?: (position: Position, waypointId?: string) => void;
  routeLabels?: ReadonlyMap<string, string>;
  rehearsal?: ReturnType<typeof sampleMission>;
  playbackOptions?: PieMenuOption[];
  onCreateWaypoint: (position: Position) => void;
  onPlaceWaypoint?: (position: Position) => void;
  onToggleSurfaceTracks: () => void;
  onPlaceSurfaceTracks: (positions: ReadonlyMap<string, Position>) => void;
  onInspectPosition: (position: Position) => void;
  onWaypointAction: (id: string, action: WaypointAction) => void;
  onDirectTo?: (id: string, tactical?: boolean) => void;
  onContactAction?: (id: string, action: 'classify' | 'focus' | 'hide' | 'unhide') => void;
  hiddenTracks?: ReadonlySet<string>;
  onUnhideTrack?: (id: string) => void;
  fixes?: LocalWaypoint[];
  routeSegments?: Position[][];
  guidancePosition?: Position;
  systems: SystemStatus;
  selectedEntityId: string | null;
  gestureSettings: PrototypeSettings;
  setGestureSettings: React.Dispatch<React.SetStateAction<PrototypeSettings>>;
}

const Trail = React.memo(function Trail({ segments, west }: { segments: Position[][]; west: boolean }) {
  // Select the nearest world copy only when the reference hemisphere changes.
  return <>{segments.map((points, index) => points.length > 1 &&
    <Polyline key={index} interactive={false} positions={linePositions(points, west ? -90 : 90)}
      pathOptions={{ color: '#5ff1c0', weight: 4 }} />)}</>;
});

function MapReference({ mapRef }: { mapRef: React.RefObject<L.Map | null> }) {
  const map = useMap();
  useLayoutEffect(() => {
    mapRef.current = map;
    if(typeof ResizeObserver==="undefined")return ()=>{mapRef.current=null};
    const observer = new ResizeObserver(() => map.invalidateSize({animate:false}));
    observer.observe(map.getContainer());
    return () => { observer.disconnect(); mapRef.current = null; };
  }, [map, mapRef]);
  return null;
}

function DismissMenu({ close }: { close: () => void }) {
  useLayoutEffect(close, []);
  return null;
}

// A touch release can replace the menu with a panel before the browser
// synthesizes click. Never deliver that click to a newly mounted control.
function consumeMenuClick(event: React.PointerEvent) {
  if (event.pointerType !== 'touch') return;
  const controller = new AbortController();
  const options = {capture:true, signal:controller.signal};
  const clear = () => controller.abort();
  window.addEventListener('pointerdown', clear, options);
  window.addEventListener('click', click => {
    if (click.detail && Math.hypot(click.clientX-event.clientX,click.clientY-event.clientY)<16) {
      click.preventDefault();
      click.stopImmediatePropagation();
    }
    clear();
  }, options);
  window.setTimeout(clear, 600);
}

function MapPieMenu({ hook, ...props }: PieMenuProps & { hook?: () => void }) {
  useLayoutEffect(() => { hook?.(); }, []);
  useEffect(() => {
    const triggerByNumber = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || !/^[1-9]$/.test(event.key)) return;
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
        || active instanceof HTMLSelectElement || (active instanceof HTMLElement && active.isContentEditable)) return;
      const pies = Array.from(document.querySelectorAll<HTMLElement>('.sigma-pie-menu'))
        .filter(pie => pie.querySelector('.sigma-pie-menu__choice'));
      const dialog = pies[pies.length - 1];
      if (!dialog) return;
      const choices = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button.sigma-pie-menu__choice'));
      const openedIndexes = choices
        .map((button, index) => button.getAttribute('aria-expanded') === 'true' ? index : -1)
        .filter(index => index >= 0);
      // Active ring = action items (never carrying aria-expanded) after the last opened sector.
      const activeRing = openedIndexes.length > 0
        ? choices.slice(openedIndexes[openedIndexes.length - 1] + 1)
            .filter(button => !button.hasAttribute('aria-expanded'))
        : choices;
      const target = activeRing[Number(event.key) - 1];
      if (!target) return;
      event.preventDefault();
      if (dialog.getAttribute('role') === 'dialog') {
        // Keyboard pie: the SDK runs the action on a programmatic click.
        target.click();
        return;
      }
      // Pointer pie (mouse/touch): the SDK only listens to the pointer (clicks are
      // filtered). Synthesize a press/release at the target button center; the host
      // wrapper only closes when the point lands outside the sectors, which the
      // target guarantees.
      const rect = target.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const base = { bubbles: true, cancelable: true, pointerId: 31,
        pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, button: 0 };
      target.dispatchEvent(new PointerEvent('pointerdown', { ...base, buttons: 1 }));
      target.dispatchEvent(new PointerEvent('pointerup', { ...base, buttons: 0 }));
    };
    window.addEventListener('keydown', triggerByNumber);
    return () => window.removeEventListener('keydown', triggerByNumber);
  }, []);
  // The SDK fans the sectors toward the upper left and puts the title above them.
  const viewport=document.querySelector("[data-placing]");
  const width=viewport?.clientWidth||innerWidth, height=viewport?.clientHeight||innerHeight;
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
      onPointerDownCapture={event => {
        pressedInMenu.current = true;
        // A new press in a transparent part of the fan dismisses it immediately.
        // Consume the release here so it cannot clear the underlying selection.
        const point = new DOMPoint(event.clientX - x, event.clientY - y);
        const sectors = event.currentTarget.querySelectorAll<SVGPathElement>('.sigma-pie-menu__sectors path');
        if (Array.from(sectors).some(path => path.isPointInFill(point))) return;
        event.stopPropagation();
        event.preventDefault();
        props.onClose();
      }}
      onPointerUpCapture={event=>{consumeMenuClick(event);ignoreOpeningRelease(event)}} onClickCapture={ignoreOpeningRelease}>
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

function WaypointMarker({ waypoint, rotation, selected, events, stop }: SymbolMarkerProps & { waypoint: DisplayWaypoint; stop?: string }) {
  const received = waypoint.provenance === 'received';
  const { lat, lon } = waypoint.position;
  const position = useMemo<L.LatLngTuple>(() => [lat, lon], [lat, lon]);
  const icon = useMemo(() => createStabilizedMarkerIcon(waypoint.id, waypoint.label, (
    <>
      <WaypointSymbol stop={stop} selected={selected} received={received} rotation={rotation} />
      <span className="sr-only">{stop && `Stop ${stop} · `}{received ? 'Received waypoint' : 'Local waypoint'}</span>
    </>
  ), rotation), [waypoint.id, waypoint.label, rotation, selected, received, stop]);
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
  const { id, classification, trackNumber, heading, speed, received, speedAvailable, courseAvailable, environment, entityStatus } = track;
  const sensor = track.metadata?.sensor;
  const icon = useMemo(() => createStabilizedMarkerIcon(id, sensor ? sensor + ' · ' + track.label : '', (
    <SurfaceTrackSymbol track={track} {...{ rotation, selected, showVector, amplifiers }} />
  ), rotation), [id, track.label, sensor, classification, trackNumber, heading, speed, rotation, selected, showVector, amplifiers, received, speedAvailable, courseAvailable, environment, entityStatus, track.trackPresentation]);
  return <Marker position={[track.position.lat, track.position.lon]} icon={icon} eventHandlers={events} zIndexOffset={selected ? 1000 : 0} />;
}

export const MapDisplay: React.FC<MapDisplayProps> = ({
  ownship, origin, entities, waypoints, onCreateWaypoint, onPlaceWaypoint, onToggleSurfaceTracks,
  onPlaceSurfaceTracks, onInspectPosition, onWaypointAction,
  onHook, onOwnshipTap, real, streets, gpsFix, fresh, trail = [], onMapStatus = ignoreStatus,
  centerMenuOpen, onCloseCenterMenu, onAddStop, routeLabels, rehearsal, playbackOptions,
  onDirectTo, onContactAction, fixes = [], routeSegments = [], guidancePosition,
  systems, selectedEntityId, gestureSettings, setGestureSettings, onSelectEntity, hiddenTracks, onUnhideTrack, ...view
}) => {
  const ownshipTapped = useRef(false);
  const mapRef = useRef<L.Map | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const entitiesRef = useRef(entities);
  entitiesRef.current = entities;
  const releasePoint = useRef<{ x: number; y: number } | null>(null);
  const multiTouch = useRef(false);
  const positionAt = (x: number, y: number) => mapRef.current ? mapPositionAtClientPoint(mapRef.current, x, y) : undefined;
  const hasSurfaceTracks = entities.some(entity => isSurfaceTrack(entity) && !entity.received);

  useEffect(() => {
    // Read the latest entities from a ref so a later simulation tick does not pin the contacts in place.
    if (systems.ais && hasSurfaceTracks && mapRef.current && viewportRef.current) {
      const tracks = entitiesRef.current.filter(isSurfaceTrack).filter(track => !track.received);
      onPlaceSurfaceTracks(surfaceTrackPositions(mapRef.current, viewportRef.current.getBoundingClientRect(), tracks));
    }
  }, [systems.ais, hasSurfaceTracks, onPlaceSurfaceTracks]);

  const handleMapSelection = (id: string | null) => {
    if (onPlaceWaypoint) {
      if (id === null && releasePoint.current) {
        const position = positionAt(releasePoint.current.x, releasePoint.current.y);
        releasePoint.current = null;
        if (position) onPlaceWaypoint(position);
      }
      return;
    }
    if (id === ownship.id) {
      ownshipTapped.current = true;
      onOwnshipTap?.();
      return;
    }
    onHook?.(id);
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
    if (real) view.setStabMode(StabMode.GND);
    view.onPan(mapOffset(base, position));
  };

  const getPieOptions = (position: Position, subject?: Entity | DisplayWaypoint): PieMenuOption[] => {
    if (playbackOptions) return playbackOptions;
    const ownshipMenu = subject?.id === ownship.id;
    const localWaypoint = subject && 'provenance' in subject && subject.provenance === 'local';
    const contact = subject && 'type' in subject && isSurfaceTrack(subject);
    const localContact = contact && !subject.received;
    const waypointOptions: PieMenuOption[] = localWaypoint
      ? [
          { label: 'EDIT', icon: Pencil, action: () => onWaypointAction(subject.id, 'edit') },
          { label: 'MOVE', icon: Move, action: () => onWaypointAction(subject.id, 'move') },
        ]
      : [{ label: subject ? 'NEW HERE' : 'NEW', icon: MapPin, action: () => onCreateWaypoint(position) }];

    if (onAddStop && !ownshipMenu) {
      waypointOptions.push({ label: 'ADD TO ROUTE', icon: MapPin, color: 'primary',
        action: () => onAddStop(position, subject?.id) });
    }
    if (localWaypoint) {
      // Destructive action kept last, away from the frequent actions, flagged danger.
      waypointOptions.push({ label: 'DELETE', icon: Trash2, color: 'danger', action: () => onWaypointAction(subject.id, 'delete') });
    }

    const centerOption: PieMenuOption = {
      label: 'CENTER', icon: Crosshair, action: ownshipMenu ? view.onResetStab : () => centerMap(position),
    };
    // CENTER always leads its ring so its direction is constant across every context.
    const viewOptions: PieMenuOption[] = subject ? [centerOption] : [
      centerOption,
      {
        label: systems.ais ? 'HIDE AIS' : 'SHOW AIS', icon: Anchor, action: onToggleSurfaceTracks,
      },
      {
        label: 'VECTORS', icon: ArrowLeftRight, color: gestureSettings.showSpeedVectors ? 'primary' : 'default',
        action: () => setGestureSettings(settings => ({ ...settings, showSpeedVectors: !settings.showSpeedVectors })),
      },
      {
        label: 'DET', icon: ListFilter, color: gestureSettings.ownshipShowDetails ? 'primary' : 'default',
        action: () => setGestureSettings(settings => ({ ...settings, ownshipShowDetails: !settings.ownshipShowDetails })),
      },
    ];
    // Recovery (L5): only on the open map, in last position, while contacts stay hidden (LIFO undo).
    if (!subject && onUnhideTrack && hiddenTracks && hiddenTracks.size > 0) {
      const lastHidden = [...hiddenTracks].pop();
      if (lastHidden) {
        viewOptions.push({ label: 'UNHIDE', icon: Eye, action: () => onUnhideTrack(lastHidden) });
      }
    }
    if (subject && !ownshipMenu && onDirectTo) {
      viewOptions.push({ label: 'DIRECT-TO', icon: ArrowLeftRight, action: () => onDirectTo(subject.id) });
      viewOptions.push({label: 'TACT DCT', icon: Crosshair, action: () => onDirectTo(subject.id, true)});
    }

    // Track actions are grouped on the TRACK ring so NAV keeps 3 constant items in every context.
    const trackOptions: PieMenuOption[] = [];
    if (contact && onContactAction) {
      if (localContact) {
        trackOptions.push({ label: 'CLASSIFY', icon: Pencil, action: () => onContactAction(subject.id, 'classify') });
      }
      trackOptions.push(
        { label: 'FOCUS', icon: Crosshair, action: () => onContactAction(subject.id, 'focus') },
        { label: 'HIDE', icon: Eye, action: () => onContactAction(subject.id, 'hide') },
      );
      if (onAddStop) {
        trackOptions.push({ label: 'ADD TO ROUTE', icon: MapPin, color: 'primary',
          action: () => onAddStop(position, subject?.id) });
      }
    }

    // The order fixes the angle of each category in all contexts.
    const infoOption: PieMenuOption = {
      label: 'INFO', icon: Info,
      action: subject && !ownshipMenu ? () => onSelectEntity(subject.id) : () => onInspectPosition(position),
    };
    const slots: PieMenuOption[] = [infoOption];
    if (!ownshipMenu) {
      slots.push(
        trackOptions.length > 0
          ? { label: 'TRACK', icon: Pencil, subOptions: trackOptions }
          : { label: 'WPT', icon: MapPin, subOptions: waypointOptions },
      );
    }
    slots.push({ label: subject && !ownshipMenu ? 'NAV' : 'VIEW', icon: Eye, subOptions: viewOptions });
    return slots;
  };

  const renderContextMenu = (context: MapContext, close: () => void) => {
    if (onPlaceWaypoint || (context.entityId === ownship.id && ownshipTapped.current)) return <DismissMenu close={close} />;
    const props = { x: context.x, y: context.y, onClose: close,
      glowIntensity: gestureSettings.glowIntensity, hapticEnabled: gestureSettings.hapticEnabled };
    if (context.type === 'MAP') {
      return <PositionedPieMenu key={`${context.x},${context.y}`} {...props} title="MAP ACTION"
        positionAt={positionAt} getOptions={getPieOptions} />;
    }
    const subject = context.entityId === ownship.id ? ownship
      : waypoints.find(waypoint => waypoint.id === context.entityId) ?? entities.find(entity => entity.id === context.entityId);
    if (!subject) return null;
    return <MapPieMenu {...props} hook={subject.id === ownship.id ? undefined : () => onHook?.(subject.id)} title={subject.label} options={getPieOptions(subject.position, subject)} />;
  };

  // Position changes every frame. Preserve the marker DOM during a press.
  const icons = useRef(new Map<string, { key: string; icon: L.DivIcon }>());
  const createEntityIcon = (entity: Entity, rotation: number, isSelected: boolean) => {
    const key = JSON.stringify([entity.label, entity.type, isSelected, real, fresh, rotation, entity.heading, entity.speed, entity.trackPresentation, gestureSettings.showSpeedVectors]);
    const entry = icons.current.get(entity.id);
    if (entry?.key === key) return entry.icon;
    let IconComponent;
    switch (entity.type) {
      case EntityType.OWNSHIP:
        IconComponent = real ? <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
          {fresh && entity.heading != null && <path d="M24 1 L15 15 L33 15 Z" fill="#67e8f9" />}
          <circle cx="24" cy="24" r="13" fill="#021722" opacity=".8" />
          <circle cx="24" cy="24" r="9" fill={fresh ? '#00a2de' : '#a66b12'} stroke="white" strokeWidth="3" />
        </svg> : <HelicopterSymbol />;
        break;
      case EntityType.ENEMY:
      case EntityType.FRIENDLY:
        IconComponent = <TrackSymbolMark model={generateTrackSymbol({
          ...scenarioTrackPresentation(entity), selected: isSelected, courseDeg: entity.heading,
          speedKt: entity.speed == null ? undefined : Math.round(entity.speed),
          sensor: entity.type === EntityType.ENEMY ? 'RADAR' : undefined,
          mapRotationDeg: rotation, showVector: gestureSettings.showSpeedVectors,
          viewportWidthPx: window.innerWidth,
        })}/>;
        break;
      case EntityType.AIRPORT: IconComponent = <AirportSymbol selected={isSelected} />; break;
      default: IconComponent = <WaypointSymbol selected={isSelected} />;
    }

    const icon = createStabilizedMarkerIcon(entity.id, entity.label, IconComponent, rotation,
      entity.type === EntityType.OWNSHIP ? entity.heading : undefined);
    icons.current.set(entity.id, { key, icon });
    return icon;
  };

  return (
    <div ref={viewportRef} data-placing={!!onPlaceWaypoint} className="absolute inset-0" onPointerDownCapture={event => {
      ownshipTapped.current = false;
      releasePoint.current = null;
      multiTouch.current = !event.isPrimary;
    }} onPointerDown={event => {
      // Leaflet normally sends the compatibility mousedown only after a tap.
      // Route the actual press into the same SDK gesture timer as a mouse.
      if (event.pointerType === 'mouse' || !event.isPrimary || onPlaceWaypoint || !(event.target instanceof Element)) return;
      const marker = event.target.closest('.custom-entity-icon');
      if (!marker) return;
      event.preventDefault();
      mapRef.current?.eachLayer(layer => {
        if (layer instanceof L.Marker && layer.getElement() === marker) {
          layer.fire('mousedown', { originalEvent: event.nativeEvent });
        }
      });
    }} onPointerMoveCapture={event => {
      // The radial menu can consume the release of the hold that opened it.
      // A subsequent hover over the map must never continue that gesture as a pan.
      if (event.buttons === 0 && event.target instanceof Element && event.target.closest('.leaflet-container')) event.stopPropagation();
    }} onPointerUpCapture={event => {
      if (!onPlaceWaypoint || multiTouch.current || !event.isPrimary || event.button !== 0
        || (event.target instanceof Element && event.target.closest('.custom-entity-icon'))) return;
      releasePoint.current = { x: event.clientX, y: event.clientY };
    }}>
      <Ruler viewport={viewportRef} project={positionAt} geo={{distance:distanceBetween,bearing:bearingBetween}}/>
      {centerMenuOpen && <PositionedPieMenu x={(viewportRef.current?.clientWidth || innerWidth) / 2} y={(viewportRef.current?.clientHeight || innerHeight) / 2}
        title="MAP ACTION" keyboardNavigation onClose={onCloseCenterMenu}
        hapticEnabled={gestureSettings.hapticEnabled} glowIntensity={gestureSettings.glowIntensity}
        positionAt={positionAt} getOptions={getPieOptions} />}
      <StabilizedMap
        {...view}
        ownship={ownship}
        gestureSettings={gestureSettings}
        onSelectEntity={handleMapSelection}
        layers={<Basemap streets={!!streets} onStatus={onMapStatus} />}
        renderMarkers={(rotation, markerEvents) => {
          const amplifiers = surfaceAmplifierModes(entities, systems.ais || systems.radar, mapRef.current, selectedEntityId);
          return (
          <>
            <MapReference mapRef={mapRef} />
            {real && gpsFix && fresh && <Circle center={[gpsFix.position.lat, gpsFix.position.lon]} radius={gpsFix.accuracy}
              interactive={false} pathOptions={{ color: '#67e8f9', fillOpacity: .12, weight: 1 }} />}
            {trail.length > 0 && <Trail segments={trail} west={ownship.position.lon < 0} />}
            {isBootstrap && !real && <DistanceRings center={ownship.position} rotation={rotation} />}
            {fixes.map(fix => <CircleMarker key={fix.id} interactive={false} radius={6}
              center={[fix.position.lat, fix.position.lon]} pathOptions={{color:'#67e8f9',weight:2,fillOpacity:.35}} />)}
            {routeSegments.map((points, index) => <Polyline key={index} interactive={false}
              positions={linePositions(points, ownship.position.lon)} pathOptions={{ color: '#67e8f9', weight: 3 }} />)}
            {rehearsal && <Polyline interactive={false}
              positions={linePositions([...rehearsal.mission.legs.slice(0, rehearsal.index + 1).map(leg => leg.from.position),
                ownship.position], ownship.position.lon)}
              pathOptions={{ color: '#6ee7b7', weight: 5 }} />}
            {guidancePosition && <Polyline interactive={false} positions={linePositions([ownship.position, guidancePosition], ownship.position.lon)}
              pathOptions={{ color: '#fbbf24', weight: 3, dashArray: '8 6' }} />}
            {(!real || gpsFix) && <Marker
              position={[ownship.position.lat, ownship.position.lon]}
              zIndexOffset={rehearsal || real ? 1200 : 0}
              icon={createEntityIcon(ownship, rotation, selectedEntityId === ownship.id)}
              eventHandlers={markerEvents(ownship.id)}
            />}
            {entities
              .filter(entity => {
                if (entity.type === EntityType.ENEMY) return systems.radar;
                if (entity.type === EntityType.FRIENDLY) return systems.adsb;
                return entity.type !== EntityType.SURFACE_TRACK || (entity.metadata?.sensor === 'RADAR' ? systems.radar : systems.ais);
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
              <WaypointMarker key={waypoint.id} waypoint={waypoint} stop={routeLabels?.get(waypoint.id)} rotation={rotation} selected={selectedEntityId === waypoint.id}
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
