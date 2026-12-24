import { usePreview, type PreviewKey } from './MissionPreview';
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
  FlaskConical, Route, Ruler as RulerIcon, Anchor, ArrowLeftRight, Crosshair, Eye, Info, ListFilter, MapPin, Move, Pencil, Trash2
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
  onOwnshipPoint?: () => void;
  real?: boolean;
  streets?: boolean;
  fresh?: boolean;
  gpsFix?: Fix | null;
  trail?: Position[][];
  zoneLayer?: React.ReactNode;
  onMapStatus?: (value: string) => void;
  centerMenuOpen?: boolean;
  onCloseCenterMenu?: () => void;
  onOpenRoutes: () => void;
  onMarkPosition?: () => void;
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
  lastHiddenId?: string;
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

// The SDK lays out a fan in array order. Never filter or reorder the six parent slots.
function missionSectors(info: PieMenuOption, nav: PieMenuOption[], plan: PieMenuOption[], tools: PieMenuOption[],
  editLabel: string, edit: PieMenuOption[], display: PieMenuOption[]): PieMenuOption[] {
  return [
    { label: 'TOOLS', icon: RulerIcon, subOptions: tools },
    { label: editLabel, icon: Pencil, subOptions: edit },
    { label: 'VIEW', icon: Eye, subOptions: display },
    info,
    { label: 'NAV', icon: Crosshair, subOptions: nav },
    { label: 'PLAN', icon: Route, subOptions: plan },
  ];
}

// Test in the same unrotated pixel space as the displayed route, including wrapped copies.
function nearestLeg(map: L.Map, segments: Position[][], position: Position, longitude: number) {
  let best = 22;
  let leg: number | undefined;
  for (const segment of segments) {
    const points = linePositions(segment, longitude);
    for (let i = 1; i < points.length; i++) {
      const [lat, lon] = linePositions([position], (points[i - 1][1] + points[i][1]) / 2)[0];
      const distance = L.LineUtil.pointToSegmentDistance(map.latLngToLayerPoint([lat, lon]),
        map.latLngToLayerPoint(points[i - 1]), map.latLngToLayerPoint(points[i]));
      if (distance <= best) { best = distance; leg = i; }
    }
  }
  return leg;
}

function MapPieMenu({ hook, markerId, ...props }: PieMenuProps & { hook?: () => void; markerId?: string }) {
  useLayoutEffect(() => { hook?.(); }, []);
  // The SDK renders the parent ring first, followed by the open sub-menu.
  // Keep the shortcut inside this menu and use its native keyboard activation.
  const triggerByNumber = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // A second dialog would leave two different targets for the same key.
    if (event.shiftKey && event.key === 'F10') {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.defaultPrevented || event.repeat || event.nativeEvent.isComposing
      || event.altKey || event.ctrlKey || event.metaKey || !/^[1-9]$/.test(event.key)) return;
    if (!(event.target instanceof HTMLButtonElement)) return;
    const choices = event.currentTarget.querySelectorAll<HTMLButtonElement>('button.sigma-pie-menu__choice');
    const offset = choices.length > props.options.length ? props.options.length : 0;
    const target = choices[offset + Number(event.key) - 1];
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    target.click();
  };
  // The SDK fans the sectors toward the upper left and puts the title above them.
  const viewport=document.querySelector("[data-placing]");
  const width=viewport?.clientWidth||innerWidth, height=viewport?.clientHeight||innerHeight;
  // Centre on the symbol, even for an off-centre tap. Keep the fan stationary during a gesture.
  const [anchor] = useState(() => {
    const box = markerId && viewport?.querySelector('[data-entity-id="' + CSS.escape(markerId) + '"]')
      ?.closest('.custom-entity-icon')?.getBoundingClientRect();
    return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: props.x, y: props.y };
  });
  const left = Math.min(182, width / 2), right = width - left;
  const top = Math.min(208, height / 2), bottom = Math.max(height - 182, height / 2);
  let x = Math.min(Math.max(anchor.x, left), right);
  let y = Math.min(Math.max(anchor.y, top), bottom);
  // Near the edge, move the whole fan clear of the contact instead of putting a sector over it.
  if (markerId && Math.hypot(x - anchor.x, y - anchor.y) > 5) {
    if (anchor.y - 210 >= top) y = anchor.y - 210;
    else if (anchor.x + 210 <= right) x = anchor.x + 210;
    else if (anchor.x - 210 >= left) x = anchor.x - 210;
    else if (anchor.y + 245 <= bottom) y = anchor.y + 245;
  }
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
    <div className="fixed inset-0 z-[60]" role="group" data-symbol-menu={markerId} aria-label={props.title} onKeyDown={triggerByNumber}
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
      {markerId && Math.hypot(x - anchor.x, y - anchor.y) > 200 &&
        <svg aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none">
          <line x1={anchor.x} y1={anchor.y} x2={x} y2={y} stroke="#bae6fd" strokeDasharray="4 5" />
        </svg>}
      <PieMenu {...props} keyboardNavigation x={x} y={y} />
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
  ), rotation), [id, track.label, sensor, classification, trackNumber, heading, track.course, speed, rotation, selected, showVector, amplifiers, received, speedAvailable, courseAvailable, environment, entityStatus, track.trackPresentation]);
  return <Marker position={[track.position.lat, track.position.lon]} icon={icon} eventHandlers={events} zIndexOffset={selected ? 1000 : 0} />;
}

export const MapDisplay: React.FC<MapDisplayProps> = ({
  zoneLayer, ownship, origin, entities, waypoints, onCreateWaypoint, onPlaceWaypoint, onToggleSurfaceTracks,
  onPlaceSurfaceTracks, onInspectPosition, onWaypointAction,
  onHook, onOwnshipPoint, real, streets, gpsFix, fresh, trail = [], onMapStatus = ignoreStatus,
  centerMenuOpen, onCloseCenterMenu, onOpenRoutes, onMarkPosition, onAddStop, routeLabels, rehearsal, playbackOptions,
  onDirectTo, onContactAction, fixes = [], routeSegments = [], guidancePosition,
  systems, selectedEntityId, gestureSettings, setGestureSettings, onSelectEntity, lastHiddenId, ...view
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
    // The SDK opens the same radial menu for a tap and a hold.
    if (id === ownship.id) return;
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

  const preview = usePreview();
  const [area, setArea] = useState<{position: Position; x: number; y: number}>();

  const getPieOptions = (position: Position, subject?: Entity | DisplayWaypoint, areaPreview = false): PieMenuOption[] => {
    if (playbackOptions) return playbackOptions;
    const own = subject?.id === ownship.id;
    const local = subject && 'provenance' in subject && subject.provenance === 'local';
    const contact = subject && 'type' in subject && (isSurfaceTrack(subject)
      || subject.type === EntityType.ENEMY || subject.type === EntityType.FRIENDLY || subject.type === EntityType.SCENARIO_TRACK);
    const leg = !subject && !areaPreview && mapRef.current
      ? nearestLeg(mapRef.current, routeSegments, position, ownship.position.lon) : undefined;
    const coordinates = position.lat.toFixed(5) + '°, ' + position.lon.toFixed(5) + '°';
    const context = subject?.label ?? (leg ? 'Leg ' + leg + ' · ' : '') + coordinates;
    const draft = (label: string, key: PreviewKey): PieMenuOption => ({
      label, icon: FlaskConical, action: () => preview(key, context),
    });
    const nav: PieMenuOption[] = [
      { label: 'CENTER', icon: Crosshair, action: own ? view.onResetStab : () => centerMap(position) },
    ];
    const display: PieMenuOption[] = [];
    const plan: PieMenuOption[] = [];
    const tools = [draft('MEASURE', 'measure')];
    const edit: PieMenuOption[] = [];
    let editLabel = 'WPT';
    const info: PieMenuOption = {
      label: 'INFO', icon: Info,
      action: subject && !own ? () => onSelectEntity(subject.id) : () => onInspectPosition(position),
    };
    if (areaPreview) {
      return missionSectors(draft('INFO', 'area'), nav, [draft('SEARCH PATTERN', 'search'), draft('TASK', 'mission')],
        [draft('SURFACE', 'area')], 'EDIT', [draft('BOUNDARY', 'area')], [draft('STYLE', 'appearance')]);
    }
    if (subject && !own && onDirectTo) {
      nav.push({ label: 'DIRECT-TO', icon: ArrowLeftRight, action: () => onDirectTo(subject.id) },
        { label: 'TACT DCT', icon: Crosshair, action: () => onDirectTo(subject.id, true) });
    }
    if (onAddStop && !own && !leg) {
      const add: PieMenuOption = { label: 'ADD TO ROUTE', icon: MapPin, color: 'primary',
        action: () => onAddStop(position, subject?.id) };
      plan.push(add);
      // Retain the existing WPT / TRACK shortcut while crews learn PLAN.
      edit.push(add);
    }
    plan.push({ label: 'ROUTES', icon: Route, action: onOpenRoutes }, draft('TASK', 'mission'));
    if (contact) {
      editLabel = 'TRACK';
      if (isSurfaceTrack(subject) && onContactAction) {
        if (!subject.received) edit.unshift({ label: 'CLASSIFY', icon: Pencil, action: () => onContactAction(subject.id, 'classify') });
        const focus = { label: 'FOCUS', icon: Crosshair, action: () => onContactAction(subject.id, 'focus') };
        const hide = { label: 'HIDE', icon: Eye, action: () => onContactAction(subject.id, 'hide') };
        nav.push(focus);
        display.push(hide);
        if (subject.received) edit.unshift({ label: 'DETAILS', icon: Info, action: () => onSelectEntity(subject.id) });
        edit.splice(1, 0, focus, hide);
      } else {
        edit.unshift({ label: 'NEW HERE', icon: MapPin, action: () => onCreateWaypoint(position) });
      }
      edit.push(draft('ASSOCIATE', 'associate'));
      tools.unshift(draft('CPA/TCPA', 'motion'));
      display.unshift(draft('HISTORY', 'history'));
    } else if (own) {
      edit.push(real && !fresh ? { label: 'WAIT GPS', icon: MapPin }
        : { label: 'NEW HERE', icon: MapPin, action: () => onCreateWaypoint(position) });
      if (onOwnshipPoint) edit.push({ label: 'AZ/DIST', icon: ArrowLeftRight, action: onOwnshipPoint });
      if (onMarkPosition) edit.push({ label: 'MARK NOW', icon: MapPin, action: onMarkPosition });
      edit.push(draft('REPORT', 'mission'));
    } else if (local) {
      edit.unshift({ label: 'EDIT', icon: Pencil, action: () => onWaypointAction(subject.id, 'edit') },
        { label: 'MOVE', icon: Move, action: () => onWaypointAction(subject.id, 'move') });
      edit.push({ label: 'DELETE', icon: Trash2, color: 'danger', action: () => onWaypointAction(subject.id, 'delete') });
    } else if (leg) {
      editLabel = 'EDIT';
      edit.push(draft('INSERT WPT', 'insert'), { label: 'REORDER', icon: Route, action: onOpenRoutes });
      plan.push(draft('COMPARE', 'compare'));
    } else {
      edit.unshift({ label: subject ? 'NEW HERE' : 'NEW', icon: MapPin, action: () => onCreateWaypoint(position) });
      if (!subject) edit.push(draft('LINE', 'line'), draft('CIRCLE', 'circle'), {
        label: 'AREA', icon: FlaskConical, action: () => setArea({position, x: innerWidth / 2, y: innerHeight / 2}),
      });
    }
    if (!contact) tools.push(draft('XTK / ETA', 'progress'), draft('ENDURANCE', 'endurance'));
    if (!subject || own) {
      display.push(
        nav[0],
        { label: systems.ais ? 'HIDE AIS' : 'SHOW AIS', icon: Anchor, action: onToggleSurfaceTracks },
        { label: 'VECTORS', icon: ArrowLeftRight, color: gestureSettings.showSpeedVectors ? 'primary' : 'default',
          action: () => setGestureSettings(settings => ({ ...settings, showSpeedVectors: !settings.showSpeedVectors })) },
        { label: 'DET', icon: ListFilter, color: gestureSettings.ownshipShowDetails ? 'primary' : 'default',
          action: () => setGestureSettings(settings => ({ ...settings, ownshipShowDetails: !settings.ownshipShowDetails })) },
      );
      if (!subject && onContactAction) {
        display.push(lastHiddenId
          ? { label: 'UNHIDE', icon: Eye, action: () => onContactAction(lastHiddenId, 'unhide') }
          : { label: '0 HIDDEN', icon: Eye });
      }
    }
    if (!display.length) display.push(draft('LABEL', 'appearance'));
    return missionSectors(info, nav, plan, tools, editLabel, edit, display);
  };

  const renderContextMenu = (context: MapContext, close: () => void) => {
    if (onPlaceWaypoint) return <DismissMenu close={close} />;
    const props = { x: context.x, y: context.y, onClose: close,
      glowIntensity: gestureSettings.glowIntensity, hapticEnabled: gestureSettings.hapticEnabled };
    if (context.type === 'MAP') {
      return <PositionedPieMenu key={`${context.x},${context.y}`} {...props} title="MAP ACTION"
        positionAt={positionAt} getOptions={getPieOptions} />;
    }
    const subject = context.entityId === ownship.id ? ownship
      : waypoints.find(waypoint => waypoint.id === context.entityId) ?? entities.find(entity => entity.id === context.entityId);
    if (!subject) return null;
    return <MapPieMenu {...props} markerId={subject.id} hook={subject.id === ownship.id ? undefined : () => onHook?.(subject.id)} title={subject.label} options={getPieOptions(subject.position, subject)} />;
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
      {area && <MapPieMenu title="AREA · PREVIEW" x={area.x} y={area.y} onClose={() => setArea(undefined)}
        options={getPieOptions(area.position, undefined, true)} hapticEnabled={gestureSettings.hapticEnabled} />}
      {centerMenuOpen && <PositionedPieMenu x={(viewportRef.current?.clientWidth || innerWidth) / 2} y={(viewportRef.current?.clientHeight || innerHeight) / 2}
        title="MAP ACTION" onClose={onCloseCenterMenu}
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
            {zoneLayer}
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
