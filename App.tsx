import { MissionPreviews } from "./components/MissionPreview";
import { DrawingLayer, useDrawings } from './components/Drawings';
import { AirplanLayer, useAirplan } from './components/Airplan';
import { useLocalPresence, useDisplaySession, devPairing, releaseToPeer } from './utils/displaySession';
import {scenarioTrackPresentation} from './utils/scenarioTracks';
import {useIdentification, withIdentity} from './utils/useIdentification';
import {Workspace, ControlPanel} from './hmi/ui/Layout';
import { Toolbox } from './hmi/ui/Toolbox';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useMapStabilization } from '@flightworks/sigma-map/stabilization';
import { SigmaButton, SigmaStatus } from '@flightworks/sigma-ui';

import { Crosshair, Compass, RotateCcw, Play, Pause, Square } from 'lucide-react';
import { MissionPanel } from './components/MissionPanel';
import { ActivityPanel, trackTime } from './components/ActivityPanel';
import { useGps, type Fix } from './utils/useGps';
import { appendFix, elapsedMs, emptyTrack, startTrack, stopTrack, type Track } from './utils/track';
import { prepareMission, rehearsalSpeedKt, useRehearsal, type Mission } from './utils/mission';
import { MapDisplay } from './components/MapDisplay';
import { TopSystemBar } from './components/TopSystemBar';
import { LeftSidebar, VersionPanel } from './components/LeftSidebar';
import { CommandPalette } from './components/CommandPalette';
import { DocumentViewer } from './components/DocumentViewer';
import { OwnshipPanel, PositionFields, TargetPanel } from './components/InfoPanels';
import { WaypointPanel } from './components/WaypointPanel';
import { RoutePanel } from './components/RoutePanel';
import { ContactPanel, IdentitySelect } from './components/NavigationPanels';
import { Entity, EntityType, Position, SystemStatus, PrototypeSettings, NavMode, StabMode, MapMode } from './types';
import { getCommands, CommandContext } from './utils/CommandRegistry';
import { useSimulation } from './utils/useSimulation';
import { useOmsWaypoints } from './utils/useOmsWaypoints';
import { bootstrapMode, bootstrapRouteStorage, useBootstrapGeography } from './utils/useBootstrapGeography';
import { type DisplayWaypoint, type LocalWaypoint, type WaypointAction, useLocalWaypoints } from './utils/waypoints';
import { type SurfaceClassification, DENSE_SURFACE_TRACKS, ingestSurfaceFixtures, isSurfaceTrack, SYNTHETIC_SURFACE_TRACKS } from './utils/surfaceTracks';
import { newRoute, sampleStops, removeWaypointFromRoutes, resolveRoute, useLocalRoutes } from './utils/routes';
import { useExercisePlots, useDeviceDisplay } from './utils/useExercisePlots';
import { useAisDisplay } from './utils/useAisDisplay';
import { useRealAis } from './utils/useRealAis';
import { useGhostLayout } from './utils/useGhostLayout';
import { getDestinationPoint } from './utils/geo';
import { mapOffset } from './utils/navigation';

const selectedRouteKey = bootstrapMode ? 'fakems.bootstrap.selected-route.v1' : 'fakems.selected-route.v1';
const DEFAULT_ORIGIN = { lat: 34.0522, lon: -118.2437 };

const INITIAL_OWNSHIP: Entity = {
  id: 'ownship',
  type: EntityType.OWNSHIP,
  position: { lat: DEFAULT_ORIGIN.lat, lon: DEFAULT_ORIGIN.lon },
  label: 'VIPER 1-1',
  heading: 0,
  speed: 120, // Default speed in knots for ETA calculations
  altitude: 3428
};

// Seeding test entities with Lat/Lon Native coordinates
const INITIAL_ENTITIES: Entity[] = [
  { id: 'apt-1', type: EntityType.AIRPORT, position: { lat: 33.94, lon: -118.40 }, label: 'BASE' },
  { id: 'en-1', type: EntityType.ENEMY, position: { lat: 34.07, lon: -118.10 }, label: 'HOSTILE 1', heading: 270, targetHeading: 270, speed: 60, targetSpeed: 60, turnRate: 3 },
  // Adding Waypoint routine to ENEMY 2 to test automatic navigation
  { id: 'en-2', type: EntityType.ENEMY, position: { lat: 34.02, lon: -118.12 }, label: 'HOSTILE 2', heading: 320, targetHeading: 320, speed: 180, targetSpeed: 180, turnRate: 5, waypoints: [{ lat: 34.1, lon: -118.2 }, { lat: 34.08, lon: -118.15 }] },
];

// Anchor exercise objects once. Subsequent GPS fixes must never drag the scenery.
function initialEntities(anchor?: Position): Entity[] {
  const scenario = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tracks');
  const fixtures = scenario === 'dense' ? [...SYNTHETIC_SURFACE_TRACKS, ...DENSE_SURFACE_TRACKS]
    : scenario === 'fixtures' ? SYNTHETIC_SURFACE_TRACKS : [];
  const at = (bearing: number, metres: number) => getDestinationPoint(anchor.lat, anchor.lon, metres, bearing);
  const local = !anchor ? INITIAL_ENTITIES : INITIAL_ENTITIES.map(e => ({
    ...e, label: 'SIM ' + e.label,
    position: e.id === 'apt-1' ? at(215, 3900) : e.id === 'en-1' ? at(45, 4450) : at(310, 4200),
    waypoints: e.waypoints && [at(340, 6200), at(35, 5500)],
  }));
  return [...local, ...ingestSurfaceFixtures(fixtures, new Date().toISOString())];
}

type MapInspection = { id: string; action: WaypointAction } | { position: Position };
type DirectTo = { kind: 'contact'|'waypoint'; id: string; tactical: boolean };
const keepFocus = () => {};

function makeWaypoint(position: Position, label?: string, prefix = "wp-"): LocalWaypoint {
  const suffix = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
  return { id: prefix + suffix, label: label ?? `WP-${suffix.slice(0, 5).toUpperCase()}`, position, provenance: 'local' };
}

function initialMode() {
  const params = new URLSearchParams(location.search);
  if (params.get('nav') === 'real') return NavMode.REAL;
  return bootstrapMode || params.has('sigma') || params.get('nav') === 'sim' ? NavMode.SIM : NavMode.REAL;
}

// Navigation mode resets the flight stores, never the link or the embedded PWA.
function defaultSettings(): PrototypeSettings {
  return {
    tapThreshold: 300,
    indicatorDelay: 250,
    longPressDuration: 1000,
    jitterTolerance: 20,
    uiScale: 1.0,
    glowIntensity: 1.0,
    animationSpeed: 300,
    mapDim: 1.0,
    hapticEnabled: true,
    ownshipPanelPos: 'BL',
    ownshipPanelScale: 1.0,
    ownshipPanelOpacity: 0.95,
    ownshipShowCoords: true,
    ownshipShowDetails: true,
    showSpeedVectors: true,
    stabAutoGndOnPan: true,
    stabFreezeHeadingDrop: true,
    stabSnapRecenter: false,
    stabRecenterOnOrientSwitch: false,
    stabAutoRecenterDelay: 0,
    stabSmoothUnfreeze: true,
    stabMaintainScreenPosOnOrient: false
  };
}

function useWorkspaceState() {
  const pair = useDisplaySession();
  useLocalPresence(bootstrapMode);
  const [mirror, setMirror] = useState(false);
  const [sensorsOpen, setSensorsOpen] = useState(false);
  const [sensorUrl,setSensorUrl] = useState('/sensors/');
  const sensorFrame = useRef<HTMLIFrameElement>(null);
  const [prototypeSettings, setPrototypeSettings] = useState(defaultSettings);

  const [missionOpen, setMissionOpen] = useState(false);
  const [versions,setVersions]=useState(false);
  const [routesOpen, setRoutesOpen] = useState(false);
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  return {pair,mirror,setMirror,sensorsOpen,setSensorsOpen,sensorUrl,setSensorUrl,sensorFrame,prototypeSettings,setPrototypeSettings,missionOpen,setMissionOpen,versions,setVersions,routesOpen,setRoutesOpen,openDoc,setOpenDoc};
}

const App: React.FC = () => {
  const [mode, setMode] = useState(initialMode);
  const gps = useGps(mode === NavMode.REAL);
  const [seed, setSeed] = useState<Position>();
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('fakems.map.theme') || 'night'; } catch { return 'night'; }
  });
  const [streets, setStreets] = useState(() => {
    try { return (localStorage.getItem('fakems.gps.streets') ?? (bootstrapMode ? 'off' : 'on')) === 'on'; }
    catch { return !bootstrapMode; }
  });
  useEffect(() => {
    try {
      localStorage.setItem('fakems.map.theme', theme);
      localStorage.setItem('fakems.gps.streets', streets ? 'on' : 'off');
    } catch { /* session only */ }
  }, [theme, streets]);
  const [navOpen, setNavOpen] = useState(false);
  const realLog = useState<Track>(emptyTrack);
  const simLog = useState<Track>(emptyTrack);
  const [track, setTrack] = mode === NavMode.REAL ? realLog : simLog;
  const shell=useWorkspaceState();
  const {pair,mirror,setMirror,sensorsOpen,setSensorsOpen,sensorUrl,sensorFrame,prototypeSettings,missionOpen,versions,routesOpen,openDoc}=shell;
  const real=mode===NavMode.REAL;
  function switchMode(next: NavMode) {
    if (next === mode) return;
    if (track.phase === 'recording') setTrack(stopTrack(track, 'paused', Date.now()));
    if (next === NavMode.SIM && gps.fix) setSeed(gps.fix.position);
    setMirror(false);
    shell.setPrototypeSettings(defaultSettings());
    shell.setMissionOpen(false);
    shell.setRoutesOpen(false);
    shell.setVersions(false);
    shell.setOpenDoc(null);
    setMode(next);
  }
  // Remount the mode-specific stores, exchange and map without carrying a
  // simulated position into REAL. SIM explicitly starts at the last known fix.
  return (
    <Workspace
      className={`relative w-screen h-dvh ${real ? 'real-mode' : ''} bg-black overflow-hidden font-sans select-none`}
      data-theme={theme} split={missionOpen||routesOpen||sensorsOpen} full={!!openDoc||versions}
      style={{ '--ui-scale': prototypeSettings.uiScale } as any}
    >
      <MissionDisplay shell={shell} key={mode} gps={gps} seed={seed} theme={theme} setTheme={setTheme}
    streets={streets} setStreets={setStreets} ownshipNavMode={mode} setOwnshipNavMode={switchMode}
    track={track} setTrack={setTrack} navOpen={navOpen} setNavOpen={setNavOpen} />
        {sensorsOpen && <ControlPanel title="Sensors" className="sensor-pane" closeLabel="Close Sensors" onClose={()=>setSensorsOpen(false)}>
          {real && pair.code && <small className="text-white">GPS + marks via Cloudflare</small>}
          {real && <SigmaButton aria-pressed={mirror} onClick={()=>setMirror(!mirror)}>
            {mirror ? 'Stop sharing GPS and marks' : 'Share GPS and marks with Sensors'}
          </SigmaButton>}
          <iframe ref={sensorFrame} title="Sigma Sensors" src={sensorUrl} allow="geolocation 'none'" />
        </ControlPanel>}
    </Workspace>
  );
};

function MissionDisplay({ shell, gps, seed, theme, setTheme, streets, setStreets, ownshipNavMode, setOwnshipNavMode, track, setTrack, navOpen, setNavOpen }: {
  shell: ReturnType<typeof useWorkspaceState>;
  gps: ReturnType<typeof useGps>; seed?: Position;
  streets: boolean; setStreets: (value: boolean) => void; theme: string; setTheme: (value: string) => void;
  ownshipNavMode: NavMode; setOwnshipNavMode(mode: NavMode): void;
  track: Track; setTrack: React.Dispatch<React.SetStateAction<Track>>;
  navOpen: boolean; setNavOpen(open: boolean): void;
}) {
  const real = ownshipNavMode === NavMode.REAL;
  const {pair,mirror,setMirror,sensorsOpen,setSensorsOpen,setSensorUrl,sensorFrame,prototypeSettings,setPrototypeSettings,missionOpen,setMissionOpen,versions,setVersions,routesOpen,setRoutesOpen,openDoc,setOpenDoc}=shell;
  useGhostLayout();
  const [clock, setClock] = useState(Date.now);
  const [mapStatus, setMapStatus] = useState('');
  const origin = real ? gps.fix?.position : seed ?? DEFAULT_ORIGIN;
  const [baseOwnship, setOwnship] = useState<Entity>(() => ({...INITIAL_OWNSHIP, position: seed ?? DEFAULT_ORIGIN}));
  const rehearsal = useRehearsal();
  const { frame } = rehearsal;
  const rehearsing = !!frame;
  const ownship = frame ? {
    ...baseOwnship, label: 'SIM', position: frame.position, heading: frame.heading,
    speed: frame.complete || rehearsal.paused ? 0 : rehearsalSpeedKt,
  } : real ? {
    id: 'ownship', type: EntityType.OWNSHIP, label: gps.live ? 'GPS' : 'LAST FIX',
    position: gps.fix?.position ?? DEFAULT_ORIGIN, heading: gps.fix?.course,
    speed: gps.live ? gps.fix?.speed : undefined, altitude: gps.fix?.altitude,
  } : baseOwnship;

  const canMark = !real || gps.live;
  const elapsed = elapsedMs(track, clock);
  const currentPoint = (): Fix => real ? gps.fix : {
    position: ownship.position, time: Date.now(), accuracy: 0, speed: ownship.speed,
    course: ownship.heading, altitude: ownship.altitude,
  };
  const simRef = useRef(baseOwnship);
  simRef.current = baseOwnship;
  useEffect(() => {
    if (track.phase !== 'recording') return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (!real) {
        const { position, altitude } = simRef.current;
        setTrack(previous => appendFix(previous, { time: now, position, altitude, accuracy: 0 }));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [track.phase, real, setTrack]);
  useEffect(() => {
    if (real && gps.live && track.phase === 'recording') setTrack(previous => appendFix(previous, gps.fix));
  }, [real, gps.fix, gps.live, track.phase, setTrack]);
  const trail = useMemo(() => track.segments.map(segment => segment.map(point => point.position)), [track.segments]);

  const guidance = useRef<import('./utils/useSimulation').Guidance>(null);
  const [startingEntities] = useState(() => real ? [] : initialEntities(seed));
  const initialized = useRef(false);
  const { entities, setEntities } = useSimulation(startingEntities, baseOwnship, setOwnship,
    frame ? NavMode.REAL : ownshipNavMode, guidance);
  useEffect(() => {
    if (real && gps.fix && !initialized.current) {
      initialized.current = true;
      setEntities(initialEntities(gps.fix.position));
    }
  }, [real, gps.fix, setEntities]);
  const omsWaypoints = useOmsWaypoints(!real);
  const shared = bootstrapMode && !real;
  const [privatePoints, setPrivatePoints, waypointStorageFailed] = useLocalWaypoints(
    real ? 'fakems.gps.local-waypoints.v1' : undefined, !real && !seed, !shared);
  const peer = useBootstrapGeography(!real, (id, remove, update) => {
    const point = localWaypoints.find(p => p.id === id);
    if (!point) return false;
    if (!remove) return updateWaypoint(id, update);
    if (!setLocalWaypoints(prev => prev.filter(p => p.id !== id))) return false;
    saveRoutes(removeWaypointFromRoutes(routes, id));
    return true;
  });
  const localWaypoints = shared ? peer.localWaypoints : privatePoints;
  const setSharedPoints = peer.setLocalWaypoints;
  const setLocalWaypoints = useCallback((update: React.SetStateAction<LocalWaypoint[]>) => {
    if (shared) return setSharedPoints(update);
    setPrivatePoints(update);
    return true;
  }, [shared, setSharedPoints, setPrivatePoints]);
  const { routes, saveRoutes, storageFailed: routeStorageFailed } = useLocalRoutes(real ? 'fakems.gps.local-routes.v1' : bootstrapMode ? bootstrapRouteStorage : undefined);
  const storageFailed = routeStorageFailed || waypointStorageFailed || peer.checkpointFailed;
  const selectionKey = real ? 'fakems.gps.selected-route.v1' : selectedRouteKey;
  const [routeId, setRouteId] = useState(() => {
    try {
      return localStorage.getItem(selectionKey) ?? '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(selectionKey, routeId);
    } catch {
      // The route editor already reports unavailable local storage.
    }
  }, [routeId]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [directTo, setDirectTo] = useState<DirectTo | null>(null);
  const [hiddenTracks, setHiddenTracks] = useState<ReadonlySet<string>>(() => new Set());
  const waypoints = useMemo<DisplayWaypoint[]>(() => [
    ...localWaypoints,
    ...omsWaypoints.map(({ id, label, position }) => ({ id, label, position, provenance: 'received' as const })),
    ...peer.waypoints,
  ], [localWaypoints, omsWaypoints, peer.waypoints]);

  const [hookId, setHookId] = useState<string | null>(null);
  const [inspection, setInspection] = useState<MapInspection | null>(null);
  const [centerMenuOpen, setCenterMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [systems, setSystems] = useState<SystemStatus>(() => ({
    radar: true, adsb: true, ais: false, eots: true,
  }));
  const aisFileInputRef = useRef<HTMLInputElement>(null);
  const entityInspection = inspection && 'id' in inspection ? inspection : null;
  const selectedEntityId = entityInspection?.id ?? hookId;
  function openSensors(fromOwnship: boolean, interop=false) {
    setNavOpen(false);
    setMissionOpen(false);
    setRoutesOpen(false);
    if (!sensorsOpen) {
      setSensorUrl(interop ? '/sensors/?view=interop' : fromOwnship ? '/sensors/?from=ownship' : '/sensors/');
      setSensorsOpen(true);
    } else if (interop) {
      sensorFrame.current?.contentWindow?.postMessage('sigma:interop',location.origin);
    } else if (fromOwnship) {
      sensorFrame.current?.contentWindow?.postMessage('sigma:point-from-ownship',location.origin);
    }
  }
  useEffect(() => {
    if (!bootstrapMode || !real || typeof BroadcastChannel === 'undefined') return;
    // Status only. Location and marks remain on the opt-in display channel.
    const status = new BroadcastChannel('fakems.device-status.v1');
    const send = () => {
      const info={time:Date.now(),state:!mirror?'off':gps.live?'live':'waiting'};
      status.postMessage(info);
      releaseToPeer('status',info);
    };
    status.onmessage = event => { if (event.data === 'query') send(); };
    send();
    const timer = setInterval(send, 1000);
    return () => { clearInterval(timer); status.postMessage(null); status.close(); };
  }, [real, mirror, gps.live]);
  const drawings=useDrawings(real);
  const airplan=useAirplan(shared && !frame && !['oms','owp-geographic'].includes(new URLSearchParams(location.search).get('sigma') ?? ''),peer.zone,peer.saveZone);
  const realAis = useRealAis();
  // Operator annotations are local to this display. Keep the AIS feed and outgoing reports intact.
  const [aisIdentities, setAisIdentities] = useState(new Map<string, SurfaceClassification>());
  const realAisTracks = realAis.tracks;
  useEffect(() => {
    if (!aisIdentities.size) return;
    const active = new Set(realAisTracks.map(track => track.metadata?.source + '/' + track.id));
    const next = new Map([...aisIdentities].filter(([key]) => active.has(key)));
    if (next.size !== aisIdentities.size) setAisIdentities(next);
  }, [realAisTracks, aisIdentities]);
  // A feed outage must never replace external positions with exercise contacts.
  const externalAis = realAis.isConnecting || realAis.isConnected || !!realAis.error || realAisTracks.length > 0;
  const broadcasts = entities.filter(e => (e.type !== EntityType.ENEMY || systems.radar) && (!isSurfaceTrack(e) || (systems.ais && !externalAis)));
  useDeviceDisplay(real && bootstrapMode && mirror, gps.live ? gps.fix : null, broadcasts, localWaypoints);
  function locateTrack(id: string) {
    if (frame || !displayEntities.some(e=>e.id===id)) return;
    setFocusId(id);
    inspectEntity(id);
  }
  useIdentification(bootstrapMode && (!real || (mirror && gps.live)), real, broadcasts, setEntities, locateTrack);
  const exercise = useExercisePlots(bootstrapMode, real, ownship, broadcasts, systems, locateTrack);
  const aisDisplay=useAisDisplay(realAisTracks,!!realAis.error,locateTrack);
  const [fileError,setFileError]=useState('');
  const { displayEntities, lastHiddenId } = useMemo(() => {
    const visible: Entity[] = [];
    const hidden = new Set<string>();
    for (const entity of [...entities, ...peer.tracks, ...exercise.tracks, ...realAisTracks]) {
      if (entity.type === EntityType.ENEMY && !systems.radar) continue;
      if (isSurfaceTrack(entity)) {
        const enabled = entity.metadata?.sensor === 'RADAR' ? systems.radar
          : systems.ais && (!externalAis || entity.id.startsWith('ais-'));
        if (!enabled) continue;
      }
      if (hiddenTracks.has(entity.id)) hidden.add(entity.id);
      else {
        const identity = aisIdentities.get(entity.metadata?.source + '/' + entity.id);
        visible.push(identity ? withIdentity(entity, identity) : entity);
      }
    }
    // Preserve hide order while skipping expired, withdrawn and inactive sources.
    let lastHiddenId: string | undefined;
    for (const id of hiddenTracks) if (hidden.has(id)) lastHiddenId = id;
    return { displayEntities: visible, lastHiddenId };
  }, [entities, peer.tracks, exercise.tracks, realAisTracks, externalAis, hiddenTracks, systems, aisIdentities]);
  const changeIdentity = (id: string, value: SurfaceClassification) =>
    setEntities(previous => previous.map(entity => entity.id === id ? withIdentity(entity, value) : entity));
  const focusedContact = displayEntities.find(track => track.id === focusId);
  const directContact = directTo?.kind === 'contact' ? displayEntities.find(track => track.id === directTo.id) : undefined;
  const directWaypoint = directTo?.kind === 'waypoint' ? waypoints.find(point => point.id === directTo.id) : undefined;
  const destination = directWaypoint?.position ?? directContact?.position;
  guidance.current = !real && !frame && destination ? { destination, tactical: directTo.tactical,
    arrive: () => setDirectTo(null) } : null;
  useEffect(() => { if (directTo && !destination) setDirectTo(null); }, [directTo, destination]);
  const route = routes.find(item => item.id === routeId);
  // Received positions are resolved in memory only. A withdrawn point breaks the leg.
  const availableStops = useMemo<LocalWaypoint[]>(() => waypoints.map(w => ({...w, provenance:'local'})), [waypoints]);
  const routePoints = useMemo(() => resolveRoute(route, availableStops), [route, availableStops]);
  const resolved = route && routePoints.length === route.waypointIds.length;
  const plan = useMemo(() => resolved ? prepareMission(route.name, routePoints) : null, [route, resolved, routePoints]);
  const routeSegments = useMemo(() => resolved && routePoints.length > 1
    ? [routePoints.map(point => point.position)] : [], [resolved, routePoints]);
  const routeLabels = useMemo(() => {
    const labels = new Map<string, string>();
    route?.waypointIds.forEach((id, i) => {
      if (!labels.has(id)) labels.set(id, String(i + 1));
    });
    return labels;
  }, [route]);
  const selectedWaypoint = waypoints.find(waypoint => waypoint.id === selectedEntityId);
  const movingWaypointId = entityInspection?.action === 'move' && selectedWaypoint?.provenance === 'local'
    ? selectedWaypoint.id : null;
  const selectedEntity = displayEntities.find(entity => entity.id === selectedEntityId);
  const selectedSurfaceTrack = selectedEntity && isSurfaceTrack(selectedEntity) ? selectedEntity : null;
  const selectedPresentation = selectedEntity && scenarioTrackPresentation(selectedEntity);
  const commandEntities = useMemo<Entity[]>(() => [
    ...localWaypoints.map(waypoint => ({ ...waypoint, type: EntityType.WAYPOINT })),
    ...displayEntities,
  ], [localWaypoints, displayEntities, systems.ais]);


  const toggleSystem = (sys: keyof SystemStatus) => {
    setSystems(prev => ({ ...prev, [sys]: !prev[sys] }));
    if (sys === 'ais' || sys === 'radar') {
      setHiddenTracks(new Set());
      setFocusId(null);

      if (selectedSurfaceTrack) setInspection(null);
    }
  };

  const inspectEntity = (id: string | null, action: WaypointAction = 'details') => {
    if (id !== null) { setNavOpen(false); setMissionOpen(false); setRoutesOpen(false); }
    if (id) setHookId(id);
    setInspection(id === null ? null : { id, action });
  };

  const handleDirectTo = (id: string, tactical = false) => {
    const waypoint = waypoints.some(point => point.id === id);
    if (!waypoint && !displayEntities.some(entity => entity.id === id)) return;
    setDirectTo({ kind: waypoint ? 'waypoint' : 'contact', id, tactical });
    setFocusId(null);
    if (!real) {
      setOwnship(prev => ({ ...prev, continuousTurn: null, targetSpeed: prev.targetSpeed || prev.speed || 120 }));
      recenterOnOwnship();
    }
    setRoutesOpen(false);
    setMissionOpen(false);
    setInspection(null);
  };

  const handleContactAction = (id: string, action: 'focus' | 'hide' | 'unhide') => {
    setRoutesOpen(false);
    if (action === 'unhide') {
      // Recovery: the track is hidden, so it is no longer in `displayEntities`; take the id
      // back out first so the set order keeps driving the LIFO sequence.
      setHiddenTracks(previous => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
      return;
    }
    if (!displayEntities.some(track => track.id === id)) return;
    if (action === 'focus') {
      setFocusId(id);
      setInspection(null);
    } else {
      setHiddenTracks(previous => new Set([...previous, id]));
      setFocusId(previous => previous === id ? null : previous);
      setDirectTo(previous => previous?.kind === 'contact' && previous.id === id ? null : previous);
      setInspection(previous => previous && 'id' in previous && previous.id === id ? null : previous);
    }
  };

  const placeSurfaceTracks = useCallback((positions: ReadonlyMap<string, Position>) => {
    const observedAt = new Date().toISOString();
    setEntities(previous => previous.map(entity => {
      const position = positions.get(entity.id);
      return position && isSurfaceTrack(entity) ? { ...entity, position, observedAt } : entity;
    }));
  }, [setEntities]);

  const toggleDeclutter = useCallback(() => {
    setPrototypeSettings(settings => ({ ...settings, ownshipShowDetails: !settings.ownshipShowDetails }));
  }, []);

  const openRoutes = () => {
    setMissionOpen(false);
    setNavOpen(false);
    setInspection(null);
    setSensorsOpen(false);
    setRoutesOpen(true);
    setSidebarOpen(false);
  };

  const loadSample = () => {
    const id = 'route-sample';
    if (!routes.some(item => item.id === id)) {
      if (!setLocalWaypoints(previous => [...previous, ...sampleStops.filter(stop => !previous.some(point => point.id === stop.id))])) return;
      saveRoutes([...routes, { id, name: 'Sigma circuit', waypointIds: sampleStops.map(point => point.id) }]);
    }
    setRouteId(id);
    setZoomLevel(0.0625);
    setFocusId(null);
    if (real) handleSetStabMode(StabMode.GND);
    const base = stabMode === StabMode.GND && groundAnchor ? groundAnchor : ownship.position;
    handleManualPan(mapOffset(base, DEFAULT_ORIGIN));
  };

  const addStop = (position: Position, objectId?: string, keepOpen = false) => {
    const object = displayEntities.find(item => item.id === objectId);
    const stop = object ? makeWaypoint({ ...object.position }, object.label.slice(0, 40), 'wp-fix-')
      : objectId ? availableStops.find(point => point.id === objectId) : makeWaypoint(position);
    if (!stop) return;
    // Keep sampled tracks inside the route. Never republish them as owned waypoints.
    const current = route ?? newRoute(routes);
    const next = { ...current, waypointIds: [...current.waypointIds, stop.id] };
    if (object) {
      next.fixes = [...(current.fixes ?? []), stop];
    } else if (!objectId && !setLocalWaypoints(previous => [...previous, stop])) return;
    saveRoutes(route ? routes.map(item => item === route ? next : item) : [...routes, next]);
    setRouteId(next.id);
    setRoutesOpen(keepOpen);
    setInspection(null);
  };

  const createWaypoint = useCallback((position: Position, label?: string) => {
    const waypoint = makeWaypoint(position, label);
    if (!setLocalWaypoints(previous => [...previous, waypoint])) return;
    setRoutesOpen(false);
    setMissionOpen(false);
    setNavOpen(false);
    setInspection({ id: waypoint.id, action: 'details' });
  }, [setLocalWaypoints]);

  const updateWaypoint = (id: string, update: Partial<Pick<LocalWaypoint, 'position' | 'label'>>) => {
    return setLocalWaypoints(previous => previous.map(waypoint => waypoint.id === id ? { ...waypoint, ...update } : waypoint));
  };

  const placeWaypoint = (position: Position) => {
    if (movingWaypointId === null) return;
    if (!updateWaypoint(movingWaypointId, { position })) return;
    inspectEntity(movingWaypointId);
  };

  const {
    mapMode, stabMode, frozenHeading, groundAnchor, zoomLevel, setZoomLevel, panOffset,
    handleManualPan, handleSetStabMode, handleGhostEvent, handleMapModeChange, handleResetStab,
  } = useMapStabilization(ownship, prototypeSettings);
  const autoScale = useRef<'overview' | 'detail' | 'manual'>('overview');
  const latitude = (groundAnchor && stabMode === StabMode.GND ? groundAnchor.lat : ownship.position.lat)
    + panOffset.y * 360 / 40075016.686;
  const metersPerPixel = Math.cos(latitude * Math.PI / 180) * 40075016.686 /
    (256 * 2 ** Math.round(13 + Math.log2(zoomLevel)));
  const scale = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1]
    .find(length => length <= 110 * metersPerPixel);
  useEffect(() => {
    if (real || seed || bootstrapMode) setZoomLevel(real || seed ? 0.5 : 0.25);
  }, [setZoomLevel, real]);
  useEffect(() => {
    if ((!real && !seed) || autoScale.current === 'manual') return;
    if (mapStatus === 'OpenStreetMap' && autoScale.current === 'overview') {
      autoScale.current = 'detail';
      setZoomLevel(1);
    } else if (mapStatus !== 'OpenStreetMap' && autoScale.current === 'detail') {
      // Stay at regional scale if the server only has low-zoom tiles.
      autoScale.current = 'manual';
      setZoomLevel(0.5);
    }
  }, [mapStatus, real, setZoomLevel]);
  function zoomTo(level: number) {
    autoScale.current = 'manual';
    setZoomLevel(Math.min(Math.max(level, 1 / 64), 16));
  }
  // A pan enters ground mode before the SDK's off-screen indicator fires.
  // Remember the orientation at pan start, but respect subsequent explicit changes.
  const panOrientation = useRef<MapMode | null>(null);
  const orient = (mode: MapMode) => {
    panOrientation.current = null;
    handleMapModeChange(mode);
  };
  const recenterOnOwnship = () => {
    setFocusId(null);
    handleResetStab();
    if (panOrientation.current) orient(panOrientation.current);
  };

  function locate() {
    setNavOpen(false);
    setMissionOpen(false);
    setSidebarOpen(false);
    setInspection(null);
    recenterOnOwnship();
    if (real && !gps.live) gps.retry();
  }

  function toggleStab() {
    if (stabMode === StabMode.GND || focusedContact) { locate(); return; }
    panOrientation.current = mapMode;
    handleSetStabMode(StabMode.GND);
  }

  function markPosition() {
    if (!canMark) return;
    createWaypoint(ownship.position, 'Mark ' + new Date().toISOString().slice(11, 19) + 'Z');
    setSidebarOpen(false);
  }

  function toggleWidget(widget: 'nav' | 'mission') {
    setInspection(null);
    setSidebarOpen(false);
    setRoutesOpen(false);
    setNavOpen(widget === 'nav' && !navOpen);
    if (widget === 'mission') setSensorsOpen(false);
    setMissionOpen(widget === 'mission' && !missionOpen);
  }

  function startRehearsal(mission: Mission) {
    if (track.phase === 'recording') setTrack(stopTrack(track, 'paused', Date.now()));
    setInspection(null);
    setRoutesOpen(false);
    setDirectTo(null);
    recenterOnOwnship();
    rehearsal.start(mission);
  }

  function exitRehearsal() {
    rehearsal.exit();
    recenterOnOwnship();
    openRoutes();
  }

  useEffect(() => {
    if (rehearsing || centerMenuOpen || openDoc) return;
    if(versions){
      const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setVersions(false)};
      window.addEventListener('keydown',close);
      return ()=>window.removeEventListener('keydown',close);
    }
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === 'F10' && !commandPaletteOpen) {
        e.preventDefault();
        setInspection(null);
        setRoutesOpen(false);
        setNavOpen(false);
        setMissionOpen(false);
        setCenterMenuOpen(true);
        return;
      }
      if (e.key === 'Escape' && !commandPaletteOpen && (navOpen || missionOpen || routesOpen)) {
        setNavOpen(false);
        setMissionOpen(false);
        setRoutesOpen(false);
      } else if (e.key === 'Escape' && movingWaypointId && !commandPaletteOpen) {
        setInspection({ id: movingWaypointId, action: 'details' });
      } else if (e.key === 'Escape' && !commandPaletteOpen && focusId) {
        setFocusId(null);
      }
      // Toggle on Space, Backslash, or Ctrl+K
      if ((e.key === ' ' || e.key === '\\' || (e.ctrlKey && e.key === 'k')) && !commandPaletteOpen) {
        const activeElement = document.activeElement;
        if (activeElement?.matches('input, textarea, select, [contenteditable="true"]')
          || (e.key === ' ' && activeElement?.closest('button, [role="button"]'))) return;
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [versions,openDoc,commandPaletteOpen, movingWaypointId, focusId, rehearsing, centerMenuOpen, navOpen, missionOpen, routesOpen]);

  const centerPosition = ({ x: lat, y: lon }: { x: number; y: number }) => {
    setFocusId(null);
    if (real) handleSetStabMode(StabMode.GND);
    const base = stabMode === StabMode.GND && groundAnchor ? groundAnchor : ownship.position;
    handleManualPan(mapOffset(base, { lat, lon }));
  };

  const handleDropCommand = (e: React.DragEvent) => {
    try {
      const data = JSON.parse(e.dataTransfer.getData('application/json'));
      if (data && data.type === 'command' && data.query) {
        const context: CommandContext = {
          entities: commandEntities,
          ownship,
          systems,
          history: [],
          hasPosition: canMark,
          setMapMode: orient,
          toggleSystem,
          panTo: (lat, lon) => centerPosition({ x: lat, y: lon }),
          openRoutes: openRoutes, directTo: canMark ? handleDirectTo : undefined,
          openDocument: setOpenDoc,
          createWaypoint,
          toggleDeclutter: toggleDeclutter,
          ownshipShowDetails: prototypeSettings.ownshipShowDetails,
          ownshipNavMode,
          toggleNavMode: () => setOwnshipNavMode(ownshipNavMode === NavMode.REAL ? NavMode.SIM : NavMode.REAL),
          selectEntity: inspectEntity,
        };

        const cmds = getCommands(data.query, context);
        const matched = cmds.find(c => c.id === data.id);

        if (matched) {
          matched.action();
          if (prototypeSettings.hapticEnabled && navigator.vibrate) navigator.vibrate(50);
        }
      }
    } catch (err) {
      console.error("Drop failed", err);
    }
  };

  return (
    <MissionPreviews>
      <div className="map-workspace">
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{ opacity: prototypeSettings.mapDim }}
      >
        {!origin && <div className="waiting-fix">
          <Crosshair size={38} /><strong>{gps.status}</strong>
          <div className="flex gap-2"><SigmaButton onClick={gps.retry}>Retry GPS</SigmaButton>
            <SigmaButton onClick={() => setOwnshipNavMode(NavMode.SIM)}>Use SIM</SigmaButton></div>
        </div>}
        {origin && (
          <MapDisplay
            ownship={ownship} origin={origin} entities={frame ? displayEntities.filter(isSurfaceTrack) : displayEntities} systems={systems} mapMode={mapMode} zoomLevel={zoomLevel}
            waypoints={frame ? waypoints.filter(point => routeLabels.has(point.id) || point.provenance === 'received') : waypoints}
            real={real} streets={streets} gpsFix={real ? gps.fix : undefined} fresh={gps.live} trail={trail} onMapStatus={setMapStatus}
            onHook={id => { setHookId(id); if(id) setInspection(null); }}
            onOwnshipPoint={bootstrapMode && !frame ? () => openSensors(true) : undefined}
            centerMenuOpen={centerMenuOpen}
            onCloseCenterMenu={() => setCenterMenuOpen(false)}
            rehearsal={frame}
            playbackOptions={frame ? [
              { label: 'CENTER', icon: Crosshair, action: recenterOnOwnship },
              frame.complete ? { label: 'REPLAY', icon: RotateCcw, action: () => startRehearsal(frame.mission) }
                : { label: rehearsal.paused ? 'RESUME' : 'PAUSE', icon: rehearsal.paused ? Play : Pause, action: rehearsal.togglePause },
              { label: 'EXIT', icon: Square, action: exitRehearsal },
            ] : undefined}
            routeLabels={routeLabels}
            onAddStop={addStop}
            onOpenRoutes={openRoutes}
            onCreateWaypoint={createWaypoint}
            onDraw={drawings.start} onOpenDrawings={drawings.open}
            zoneLayer={<><DrawingLayer items={drawings.items} draft={drawings.draft} longitude={ownship.position.lon} position={canMark ? ownship.position : undefined}/>
              <AirplanLayer first={airplan.first} bounds={airplan.bounds} label={airplan.label}/></>}
            onPlaceWaypoint={drawings.place ?? airplan.place ?? (movingWaypointId ? placeWaypoint : undefined)}
            onToggleSurfaceTracks={() => toggleSystem('ais')}
            onPlaceSurfaceTracks={placeSurfaceTracks}
            onInspectPosition={position => { setMissionOpen(false); setNavOpen(false); setRoutesOpen(false); setInspection({ position }); }}
            onWaypointAction={inspectEntity}
            onDirectTo={handleDirectTo}
            onContactAction={handleContactAction}
            lastHiddenId={lastHiddenId}
            fixes={route?.fixes} routeSegments={routeSegments}
            guidancePosition={frame && !frame.complete ? frame.leg.to.position : canMark ? destination : undefined}
            onZoom={level => { if (level !== zoomLevel) zoomTo(level); }}
            panOffset={focusedContact
              ? mapOffset(stabMode === StabMode.GND && groundAnchor ? groundAnchor : ownship.position, focusedContact.position)
              : panOffset}
            onPan={focusedContact ? keepFocus : handleManualPan}
            selectedEntityId={selectedEntityId} onSelectEntity={frame ? keepFocus : id=>{if(id)inspectEntity(id)}}
            gestureSettings={prototypeSettings}
            setGestureSettings={setPrototypeSettings}
            onMapDrop={frame ? undefined : handleDropCommand}
            stabMode={stabMode}
            setStabMode={focusedContact ? keepFocus : mode => {
              if (mode === StabMode.GND && stabMode !== StabMode.GND) panOrientation.current = mapMode;
              handleSetStabMode(mode);
            }}
            frozenHeading={frozenHeading}
            onResetStab={recenterOnOwnship}
            groundAnchor={groundAnchor}
            onGhostEvent={focusedContact || real ? undefined : handleGhostEvent}
          />
        )}
      </div>

      {drawings.panel}
      {airplan.panel}
      <input ref={aisFileInputRef} type="file" accept=".nmea,.txt,.log" className="hidden"
        onChange={async ev => {
          const file = ev.target.files?.[0];
          if (!file) return;
          ev.target.value = '';
          try {
            if (file.size>5000000) throw new Error();
            realAis.loadFile(await file.text());
            setFileError('');
            setSystems(prev=>({...prev,ais:true}));
          } catch {setFileError('Cannot read file (5 MB maximum)');}
        }} />

      {frame ? <>
        <MissionPanel rehearsal={rehearsal} onReplay={() => startRehearsal(frame.mission)} onExit={exitRehearsal} />
        <div className="absolute left-3 top-3 flex gap-2">
          <SigmaButton onClick={recenterOnOwnship}><Crosshair size={18} />Recenter</SigmaButton>
          <SigmaButton onClick={() => orient(mapMode === MapMode.NORTH_UP ? MapMode.HEADING_UP : MapMode.NORTH_UP)}>
            <Compass size={18} />{mapMode === MapMode.NORTH_UP ? 'North up' : 'Heading up'}
          </SigmaButton>
        </div>
      </> : <>
        <div style={{ transform: `scale(${prototypeSettings.uiScale})`, transformOrigin: 'top left' }} className="absolute inset-0 pointer-events-none">
          <LeftSidebar onVersions={()=>setVersions(true)}
            mapMode={mapMode} setMapMode={orient} systems={systems} toggleSystem={toggleSystem}
            isOpen={sidebarOpen} onToggle={() => { setNavOpen(false); setSidebarOpen(!sidebarOpen); }}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onOpenRoutes={openRoutes}
            stabMode={stabMode} onLocate={toggleStab} streets={streets} theme={theme} onTheme={setTheme}
            onStreets={() => { setStreets(!streets); }} onMark={canMark ? markPosition : undefined}
            ownship={ownship}
          />
        </div>

        <CommandPalette
          isOpen={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          onPan={centerPosition}
          openRoutes={openRoutes} directTo={canMark ? handleDirectTo : undefined}
          entities={commandEntities}
          systems={systems}
          toggleSystem={toggleSystem}
          mapMode={mapMode}
          setMapMode={orient}
          ownship={ownship}
          createWaypoint={createWaypoint}
          toggleDeclutter={toggleDeclutter}
          ownshipShowDetails={prototypeSettings.ownshipShowDetails}
          openDocument={setOpenDoc}
          ownshipNavMode={ownshipNavMode}
          setOwnshipNavMode={setOwnshipNavMode}
          onSelectEntity={inspectEntity}
        />

        <div style={{ transform: `scale(${prototypeSettings.uiScale})`, transformOrigin: 'top center' }} className="absolute top-0 left-0 right-0 pointer-events-none">
          <TopSystemBar layers={systems} toggleLayer={toggleSystem}
            pair={bootstrapMode && devPairing ? {...pair,toggle:()=>{setMirror(false);pair.toggle();}} : undefined}
            onZone={airplan.open ? ()=>{setNavOpen(false); setInspection(null); airplan.open?.();} : undefined}
            onSensors={bootstrapMode ? interop => openSensors(false,interop) : undefined}
            aisTrackCount={realAisTracks.length}
            aisPaused={realAisTracks.some(track => track.metadata?.source === 'openwaters')
              && !realAis.isConnected && !realAis.isConnecting}
            aisError={fileError || realAis.error || undefined}
            aisLive={realAis.isConnected}
            aisConnecting={realAis.isConnecting}
            aisControls={<>
              <div className="nav-keys">
                <SigmaButton onClick={() => {
                  if (realAis.isConnected || realAis.isConnecting) {
                    realAis.disconnect();
                    aisDisplay.setShared(false);
                    return;
                  }
                  setFileError('');
                  setSystems(prev => ({ ...prev, ais: true }));
                  realAis.connect();
                }}>{realAis.isConnected || realAis.isConnecting ? 'Stop live AIS' : 'Live AIS · Open Waters · Toulon'}</SigmaButton>
                {!realAis.isConnected && !realAis.isConnecting &&
                  <SigmaButton onClick={() => aisFileInputRef.current?.click()}>Import NMEA</SigmaButton>}
                {bootstrapMode && <SigmaButton aria-pressed={aisDisplay.shared} onClick={()=>aisDisplay.setShared(!aisDisplay.shared)}>
                  Share AIS locally · {aisDisplay.shared?'On':'Off'}
                </SigmaButton>}
              </div>
              <p role="status">{fileError || realAis.error || (realAis.isConnecting ? 'Connecting…' : realAis.isConnected ? 'Live'
                : realAisTracks.length ? 'NMEA file' : 'No external positions')}
                {aisDisplay.shared && ' · Local only'}</p>
            </>}
            mirror={mirror} onMirror={bootstrapMode && typeof BroadcastChannel !== 'undefined' ? () => setMirror(!mirror) : undefined}
            gps={gps} navOpen={navOpen} onNav={() => toggleWidget('nav')}
            missionOpen={missionOpen} onMission={() => toggleWidget('mission')}
            missionLabel={track.phase === 'recording' ? trackTime(elapsed) : track.phase === 'idle'
              ? !real && routePoints.length ? routePoints.length + (routePoints.length === 1 ? ' stop' : ' stops') : 'Idle'
              : track.phase}
            navMode={ownshipNavMode}
            setNavMode={setOwnshipNavMode}
            ownship={ownship}
            setOwnship={setOwnship}
            focusLabel={focusedContact?.label}
            onExitFocus={() => setFocusId(null)}
          />
        </div>

      </>}

      {origin && scale && <div className="map-scale" style={{ width: scale / metersPerPixel }}>
        {scale >= 1000 ? (scale / 1000) + ' km' : scale + ' m'}
      </div>}
      <div className="map-credit" title="Regional coastline · IGN Admin Express COG 2018">
        {mapStatus === 'OpenStreetMap' ? <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> : <><span>{mapStatus}</span>{mapStatus.startsWith('Natural Earth') && ' · IGN 2018'}</>}
      </div>
      {peer.checkpointFailed && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50">
          <SigmaStatus level="critical">Could not save or restore the geographic exchange.</SigmaStatus>
        </div>
      )}
      {peer.calStatus && (
        <div className="pointer-events-none absolute bottom-36 left-3 z-40 max-w-xs">
          <SigmaStatus level={peer.calRejected || peer.calStatus === 'disconnected' ? 'warning' : 'information'}>
            {peer.calStatus === 'ready' ? 'Synthetic CAL connected'
              : peer.calStatus === 'connecting' ? 'Connecting to the synthetic CAL' : 'Synthetic CAL disconnected'}
            {peer.calRejected && ' · Publication rejected'}
          </SigmaStatus>
        </div>
      )}

      {!frame && origin && <>
        <OwnshipPanel ownship={ownship} origin={origin} prototypeSettings={prototypeSettings} gps={real ? gps : undefined} />
        <TargetPanel ownship={ownship} entity={selectedEntity ?? (selectedWaypoint ? {
          ...selectedWaypoint, type: EntityType.WAYPOINT,
        } : null)} onInspect={inspectEntity} />
      </>}

      {selectedWaypoint && entityInspection && (
        <WaypointPanel key={selectedWaypoint.id} waypoint={selectedWaypoint} mode={entityInspection.action}
          onClose={() => setInspection(null)} onModeChange={mode => inspectEntity(selectedWaypoint.id, mode)}
          onSave={(label, position) => updateWaypoint(selectedWaypoint.id, { label, position })}
          onAddStop={() => addStop(selectedWaypoint.position, selectedWaypoint.id)}
          onDirectTo={() => handleDirectTo(selectedWaypoint.id)}
          onDelete={() => {
            if (!setLocalWaypoints(previous => previous.filter(waypoint => waypoint.id !== selectedWaypoint.id))) return;
            const nextRoutes = removeWaypointFromRoutes(routes, selectedWaypoint.id);
            if (nextRoutes.some((item, index) => item !== routes[index])) saveRoutes(nextRoutes);
            setDirectTo(previous => previous?.kind === 'waypoint' && previous.id === selectedWaypoint.id ? null : previous);
            setInspection(null);
          }} />
      )}
      {entityInspection && selectedSurfaceTrack && (
        <ContactPanel key={selectedSurfaceTrack.id} track={selectedSurfaceTrack}
          onClose={() => setInspection(null)}
          aisNote={selectedSurfaceTrack.id.startsWith('ais-') ? aisDisplay.notes.get(selectedSurfaceTrack.id) ?? '' : undefined}
          onNote={(note,expected)=>aisDisplay.annotate(selectedSurfaceTrack.id,note,expected)}
          editablePeer={!!exercise.ownerOf(selectedSurfaceTrack.id)}
          pending={exercise.pending} feedback={exercise.feedback(selectedSurfaceTrack.id)}
          onDetails={bootstrapMode && (!selectedSurfaceTrack.received || exercise.ownerOf(selectedSurfaceTrack.id))
            ? () => exercise.details(selectedSurfaceTrack.received || real ? selectedSurfaceTrack.id : 'fakems/'+selectedSurfaceTrack.id)
            : undefined}
          onClassify={classification => {
            if (selectedSurfaceTrack.id.startsWith('ais-')) {
              const key = selectedSurfaceTrack.metadata?.source + '/' + selectedSurfaceTrack.id;
              setAisIdentities(previous => new Map(previous).set(key, classification));
            } else if (selectedSurfaceTrack.received) exercise.change(selectedSurfaceTrack, classification);
            else changeIdentity(selectedSurfaceTrack.id, classification);
          }}
          onAdd={() => addStop(selectedSurfaceTrack.position, selectedSurfaceTrack.id)}
          onDirectTo={() => handleDirectTo(selectedSurfaceTrack.id)}
          onFocus={() => handleContactAction(selectedSurfaceTrack.id, 'focus')}
          onHide={() => handleContactAction(selectedSurfaceTrack.id, 'hide')} />
      )}
      {directTo && destination && !missionOpen && !navOpen && !routesOpen && !inspection &&
        <section className="direct-strip" aria-label="Direct-To">
          <button aria-label="Cancel Direct-To" title="Cancel Direct-To" onClick={() => {
            setDirectTo(null);
            if (!real) setOwnship(o => ({...o, targetHeading:o.heading}));
          }}>
            {!canMark ? 'WAIT GPS' : directTo.tactical ? 'TACT DCT' : 'DCT'} · {directWaypoint?.label ?? directContact?.label} ×
          </button>
        </section>}
      {entityInspection && selectedEntity && !selectedSurfaceTrack && (
        <Toolbox onClose={() => setInspection(null)} title={selectedEntity.label}>
          <span className="mission-kicker">Simulated · {selectedEntity.type}</span>
          {bootstrapMode && selectedEntity.type===EntityType.ENEMY &&
            <SigmaButton onClick={()=>exercise.details(real ? selectedEntity.id : 'fakems/'+selectedEntity.id)}>Show in Sensors</SigmaButton>}
          <PositionFields position={selectedEntity.position} />
          {selectedPresentation && <IdentitySelect
            value={selectedPresentation.identification.toLowerCase() as SurfaceClassification}
            onChange={value => changeIdentity(selectedEntity.id, value)} />}
          <div className="flex gap-2">
            <SigmaButton onClick={() => addStop(selectedEntity.position, selectedEntity.id)}>Add to route</SigmaButton>
            <SigmaButton disabled={!canMark} onClick={() => handleDirectTo(selectedEntity.id)}>Direct-To</SigmaButton>

          </div>
        </Toolbox>
      )}
      {inspection && 'position' in inspection && (
        <Toolbox onClose={() => setInspection(null)} tapOut title="Map position">
          <PositionFields position={inspection.position} />

        </Toolbox>
      )}
      </div>
        {missionOpen && <ActivityPanel mode={ownshipNavMode} track={track} elapsed={elapsed}
          storageFailed={storageFailed} points={localWaypoints} ready={canMark}
          onStart={() => {
            if (!canMark) return;
            const now = Date.now();
            setClock(now);
            setTrack(startTrack(track, currentPoint(), now));
            setMissionOpen(false);
          }}
          onStop={phase => setTrack(stopTrack(track, phase, Date.now()))}
          onClear={() => setTrack(emptyTrack)}
          onView={id => inspectEntity(id)} onMark={markPosition}
          onClose={() => setMissionOpen(false)} onRoutes={openRoutes} />}
      {routesOpen && <RoutePanel live={real} routes={routes} selected={route} waypoints={availableStops}
        objects={displayEntities} onAdd={id => addStop(ownship.position, id, true)}
        plan={plan} onSample={loadSample} onStart={startRehearsal} storageFailed={storageFailed} onSelect={setRouteId}
        onSave={saveRoutes} onClose={() => setRoutesOpen(false)} />}
      {versions && <VersionPanel onClose={()=>setVersions(false)}/>}
      {openDoc && (
        <DocumentViewer filename={openDoc} onClose={() => setOpenDoc(null)} uiScale={prototypeSettings.uiScale} />
      )}

    </MissionPreviews>
  );
};

export default App;
