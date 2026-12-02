
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useMapStabilization } from '@flightworks/sigma-map/stabilization';
import { SigmaButton, SigmaPanel } from '@flightworks/sigma-ui';

import { MapDisplay } from './components/MapDisplay';
import { TopSystemBar } from './components/TopSystemBar';
import { LeftSidebar } from './components/LeftSidebar';
import { CommandPalette } from './components/CommandPalette';
import { DocumentViewer } from './components/DocumentViewer';
import { OwnshipPanel, PositionFields, TargetPanel } from './components/InfoPanels';
import { WaypointPanel } from './components/WaypointPanel';
import { Entity, EntityType, Position, SystemStatus, PrototypeSettings, NavMode } from './types';
import { getCommands, CommandContext } from './utils/CommandRegistry';
import { useSimulation } from './utils/useSimulation';
import { useOmsWaypoints } from './utils/useOmsWaypoints';
import { type DisplayWaypoint, type LocalWaypoint, type WaypointAction, useLocalWaypoints } from './utils/waypoints';
import { DENSE_SURFACE_TRACKS, isSurfaceTrack, SYNTHETIC_SURFACE_TRACKS } from './utils/surfaceTracks';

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
  ...SYNTHETIC_SURFACE_TRACKS,
];

function initialEntities(): Entity[] {
  const dense = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tracks') === 'dense';
  return dense ? [...INITIAL_ENTITIES, ...DENSE_SURFACE_TRACKS] : INITIAL_ENTITIES;
}

type MapInspection = { id: string; action: WaypointAction } | { position: Position };

const App: React.FC = () => {
  const [origin, setOrigin] = useState<{ lat: number, lon: number } | null>(DEFAULT_ORIGIN);
  const [ownship, setOwnship] = useState<Entity>(INITIAL_OWNSHIP);

  const [ownshipNavMode, setOwnshipNavMode] = useState<NavMode>(NavMode.REAL);
  const { entities, setEntities } = useSimulation(initialEntities(), ownship, setOwnship, ownshipNavMode);
  const omsWaypoints = useOmsWaypoints();
  const [localWaypoints, setLocalWaypoints] = useLocalWaypoints();
  const waypoints = useMemo<DisplayWaypoint[]>(() => [
    ...localWaypoints,
    ...omsWaypoints.map(({ id, label, position }) => ({ id, label, position, provenance: 'received' as const })),
  ], [localWaypoints, omsWaypoints]);

  const [inspection, setInspection] = useState<MapInspection | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  const [systems, setSystems] = useState<SystemStatus>({ radar: true, adsb: true, ais: false, eots: true });
  const entityInspection = inspection && 'id' in inspection ? inspection : null;
  const selectedEntityId = entityInspection?.id ?? null;
  const selectedWaypoint = waypoints.find(waypoint => waypoint.id === selectedEntityId);
  const movingWaypointId = entityInspection?.action === 'move' && selectedWaypoint?.provenance === 'local'
    ? selectedWaypoint.id : null;
  const selectedEntity = entities.find(entity => entity.id === selectedEntityId);
  const selectedSurfaceTrack = selectedEntity && isSurfaceTrack(selectedEntity) ? selectedEntity : null;
  const commandEntities = useMemo<Entity[]>(() => [
    ...localWaypoints.map(waypoint => ({ ...waypoint, type: EntityType.WAYPOINT })),
    ...entities.filter(entity => systems.ais || !isSurfaceTrack(entity)),
  ], [localWaypoints, entities, systems.ais]);
  const lastOriginRef = useRef<{ lat: number, lon: number }>(INITIAL_OWNSHIP.position);

  const [prototypeSettings, setPrototypeSettings] = useState<PrototypeSettings>({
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
    stabAutoGndOnPan: false,
    stabFreezeHeadingDrop: true,
    stabSnapRecenter: false,
    stabRecenterOnOrientSwitch: false,
    stabAutoRecenterDelay: 0,
    stabSmoothUnfreeze: false,
    stabMaintainScreenPosOnOrient: true
  });

  const toggleSystem = (sys: keyof SystemStatus) => {
    setSystems(prev => ({ ...prev, [sys]: !prev[sys] }));
    if (sys === 'ais' && selectedSurfaceTrack) setInspection(null);
  };

  const inspectEntity = (id: string | null, action: WaypointAction = 'details') => {
    setInspection(id === null ? null : { id, action });
  };

  const placeSurfaceTracks = useCallback((positions: ReadonlyMap<string, Position>) => {
    setEntities(previous => previous.map(entity => {
      const position = positions.get(entity.id);
      return position && isSurfaceTrack(entity) ? { ...entity, position } : entity;
    }));
  }, [setEntities]);

  const toggleDeclutter = useCallback(() => {
    setPrototypeSettings(settings => ({ ...settings, ownshipShowDetails: !settings.ownshipShowDetails }));
  }, []);

  const createWaypoint = useCallback((position: Position, label?: string) => {
    const suffix = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
    const waypoint: LocalWaypoint = { id: `wp-${suffix}`, label: label ?? `WP-${suffix.slice(0, 5).toUpperCase()}`, position, provenance: 'local' };
    setLocalWaypoints(previous => [...previous, waypoint]);
    setInspection({ id: waypoint.id, action: 'details' });
  }, [setLocalWaypoints]);

  const updateWaypoint = (id: string, update: Partial<Pick<LocalWaypoint, 'position' | 'label'>>) => {
    setLocalWaypoints(previous => previous.map(waypoint => waypoint.id === id ? { ...waypoint, ...update } : waypoint));
  };

  const placeWaypoint = (position: Position) => {
    if (movingWaypointId === null) return;
    updateWaypoint(movingWaypointId, { position });
    inspectEntity(movingWaypointId);
  };

  const {
    mapMode, stabMode, frozenHeading, groundAnchor, zoomLevel, setZoomLevel, panOffset,
    handleManualPan, handleSetStabMode, handleGhostEvent, handleMapModeChange, handleResetStab,
  } = useMapStabilization(ownship, prototypeSettings);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && movingWaypointId && !commandPaletteOpen) {
        setInspection({ id: movingWaypointId, action: 'details' });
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
  }, [commandPaletteOpen, movingWaypointId]);

  const navModeRef = useRef(ownshipNavMode);
  useEffect(() => { navModeRef.current = ownshipNavMode; }, [ownshipNavMode]);

  useEffect(() => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (navModeRef.current === NavMode.SIM) return;
          const loc = { lat: position.coords.latitude, lon: position.coords.longitude };
          setOrigin(loc);
          setOwnship(prev => ({ ...prev, position: loc }));

          const actualDLat = loc.lat - lastOriginRef.current.lat;
          const actualDLon = loc.lon - lastOriginRef.current.lon;

          if (Math.abs(actualDLat) > 0.000001 || Math.abs(actualDLon) > 0.000001) {
            setEntities(entitiesPrev => entitiesPrev.map(e => isSurfaceTrack(e) ? e : ({
              ...e,
              position: { lat: e.position.lat + actualDLat, lon: e.position.lon + actualDLon },
              waypoints: e.waypoints?.map(wp => ({ lat: wp.lat + actualDLat, lon: wp.lon + actualDLon }))
            })));
            lastOriginRef.current = loc;
          }
        },
        () => {
          setOrigin(DEFAULT_ORIGIN);
          setOwnship(prev => ({ ...prev, position: DEFAULT_ORIGIN }));
        },
        { enableHighAccuracy: true }
      );
    } else {
      setOrigin(DEFAULT_ORIGIN);
      setOwnship(prev => ({ ...prev, position: DEFAULT_ORIGIN }));
    }
  }, []);

  const handleDropCommand = (e: React.DragEvent) => {
    try {
      const data = JSON.parse(e.dataTransfer.getData('application/json'));
      if (data && data.type === 'command' && data.query) {
        const context: CommandContext = {
          entities: commandEntities,
          ownship,
          systems,
          history: [], // Stub history 
          setMapMode: handleMapModeChange,
          toggleSystem,
          panTo: (lat, lon) => {
            // Drop command might pass coords or x/y offset, 
            // for now fallback to standard panning via offset
            handleManualPan({ x: lat, y: lon })
          },
          openDocument: setOpenDoc,
          createWaypoint,
          toggleDeclutter,
          ownshipShowDetails: prototypeSettings.ownshipShowDetails,
          ownshipNavMode,
          toggleNavMode: () => setOwnshipNavMode(prev => prev === NavMode.REAL ? NavMode.SIM : NavMode.REAL)
        };

        const cmds = getCommands(data.query, context);
        const matched = cmds.find(c => c.id === data.id) || cmds[0];

        if (matched) {
          matched.action();
          // Feedback?
          if (prototypeSettings.hapticEnabled && navigator.vibrate) navigator.vibrate(50);
        }
      }
    } catch (err) {
      console.error("Drop failed", err);
    }
  };

  return (
    <div
      className="relative w-screen h-screen bg-black overflow-hidden font-sans select-none"
      style={{ '--ui-scale': prototypeSettings.uiScale } as any}
    >
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{ opacity: prototypeSettings.mapDim }}
      >
        {origin && (
          <MapDisplay
            ownship={ownship} origin={origin} entities={entities} systems={systems} mapMode={mapMode} zoomLevel={zoomLevel}
            waypoints={waypoints}
            onCreateWaypoint={createWaypoint}
            onPlaceWaypoint={movingWaypointId ? placeWaypoint : undefined}
            onToggleSurfaceTracks={() => toggleSystem('ais')}
            onPlaceSurfaceTracks={placeSurfaceTracks}
            onInspectPosition={position => setInspection({ position })}
            onWaypointAction={inspectEntity}
            onZoom={(val) => setZoomLevel(Math.min(Math.max(val, 0.0001), 5))}
            panOffset={panOffset} onPan={handleManualPan}
            selectedEntityId={selectedEntityId} onSelectEntity={inspectEntity}
            gestureSettings={prototypeSettings}
            setGestureSettings={setPrototypeSettings}
            onMapDrop={handleDropCommand}
            stabMode={stabMode}
            setStabMode={handleSetStabMode}
            frozenHeading={frozenHeading}
            onResetStab={handleResetStab}
            groundAnchor={groundAnchor}
            onGhostEvent={handleGhostEvent}
          />
        )}
      </div>

      <div style={{ transform: `scale(${prototypeSettings.uiScale})`, transformOrigin: 'top left' }} className="absolute inset-0 pointer-events-none">
        <LeftSidebar
          mapMode={mapMode} setMapMode={handleMapModeChange} toggleLayer={() => { }} systems={systems} toggleSystem={toggleSystem}
          isOpen={sidebarOpen} onToggle={() => setSidebarOpen(!sidebarOpen)}
          gestureSettings={prototypeSettings} setGestureSettings={setPrototypeSettings}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          ownship={ownship}
          stabMode={stabMode}
          setStabMode={handleSetStabMode}
          onResetStab={handleResetStab}
        />
      </div>

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onPan={handleManualPan}
        entities={commandEntities}
        systems={systems}
        toggleSystem={toggleSystem}
        mapMode={mapMode}
        setMapMode={handleMapModeChange}
        ownship={ownship}
        createWaypoint={createWaypoint}
        toggleDeclutter={toggleDeclutter}
        ownshipShowDetails={prototypeSettings.ownshipShowDetails}
        openDocument={setOpenDoc}
        ownshipNavMode={ownshipNavMode}
        setOwnshipNavMode={setOwnshipNavMode}
      />

      <div style={{ transform: `scale(${prototypeSettings.uiScale})`, transformOrigin: 'top center' }} className="absolute top-0 left-0 right-0 pointer-events-none">
        <TopSystemBar
          systems={systems}
          navMode={ownshipNavMode}
          setNavMode={setOwnshipNavMode}
          ownship={ownship}
          setOwnship={setOwnship}
          gestureSettings={prototypeSettings}
          setGestureSettings={setPrototypeSettings}
        />
      </div>

      <div style={{ transformOrigin: 'bottom left' }} className="absolute inset-0 pointer-events-none">
        {origin && <OwnshipPanel ownship={ownship} origin={origin} prototypeSettings={prototypeSettings} />}
      </div>

      <div style={{ transform: `scale(${prototypeSettings.uiScale})`, transformOrigin: 'bottom right' }} className="absolute bottom-0 right-0 pointer-events-none">
        <TargetPanel ownship={ownship} entity={selectedSurfaceTrack ? null : selectedEntity ?? null} animationSpeed={prototypeSettings.animationSpeed} />
      </div>

      {selectedWaypoint && entityInspection && (
        <WaypointPanel key={selectedWaypoint.id} waypoint={selectedWaypoint} mode={entityInspection.action}
          onClose={() => setInspection(null)} onModeChange={mode => inspectEntity(selectedWaypoint.id, mode)}
          onSave={(label, position) => updateWaypoint(selectedWaypoint.id, { label, position })}
          onDelete={() => {
            setLocalWaypoints(previous => previous.filter(waypoint => waypoint.id !== selectedWaypoint.id));
            setInspection(null);
          }} />
      )}
      {systems.ais && selectedSurfaceTrack && (
        <SigmaPanel title={`Surface track ${selectedSurfaceTrack.trackNumber}`} className="map-inspector">
          <p className="mb-2 text-sm text-slate-300 capitalize">{selectedSurfaceTrack.classification} · Simulated</p>
          <p className="mb-3 font-mono text-sm">{selectedSurfaceTrack.speed} kt · {Math.round(selectedSurfaceTrack.heading)}° true</p>
          <SigmaButton onClick={() => setInspection(null)}>Close</SigmaButton>
        </SigmaPanel>
      )}
      {inspection && 'position' in inspection && (
        <SigmaPanel title="Map position" className="map-inspector">
          <PositionFields position={inspection.position} />
          <SigmaButton onClick={() => setInspection(null)}>Close</SigmaButton>
        </SigmaPanel>
      )}
      {openDoc && (
        <DocumentViewer filename={openDoc} onClose={() => setOpenDoc(null)} uiScale={prototypeSettings.uiScale} />
      )}

      {/* Global vignette shadow removed */}
    </div>
  );
};

export default App;
