import React from 'react';
import { TileLayer, Marker } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Entity, EntityType, PrototypeSettings, SystemStatus } from '../types';
import { HelicopterSymbol, WaypointSymbol, EnemySymbol, AirportSymbol } from './IconSymbols';
import { PieMenu, type PieMenuOption } from '@flightworks/sigma-ui/pie-menu';
import { StabilizedMap, createStabilizedMarkerIcon, type MapContext, type StabilizedMapProps } from '@flightworks/sigma-map/stabilized';
import type { OmsWaypoint } from '../utils/useOmsWaypoints';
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
  omsWaypoints?: readonly OmsWaypoint[];
  systems: SystemStatus;
  selectedEntityId: string | null;
  gestureSettings: PrototypeSettings;
  setGestureSettings: React.Dispatch<React.SetStateAction<PrototypeSettings>>;
}

export const MapDisplay: React.FC<MapDisplayProps> = ({
  ownship, entities, omsWaypoints, systems, selectedEntityId, gestureSettings, setGestureSettings, ...view
}) => {
  const getPieOptions = (pieMenu: MapContext): PieMenuOption[] => {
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
        { label: 'DROP', icon: MapPin, subOptions: [{ label: 'WPT', icon: MapPin, action: () => alert('MAP: Waypoint Added') }, { label: 'TGT', icon: Target, action: () => alert('MAP: Target Designated'), color: 'danger' }, { label: 'LZ', icon: Flag, action: () => alert('MAP: Landing Zone Marked') }, { label: 'FARP', icon: Anchor, action: () => alert('MAP: FARP Location Added') }] },
        { label: 'TRACKS', icon: TrendingUp, subOptions: [{ label: 'VECTOR', icon: ArrowLeftRight, action: () => setGestureSettings(s => ({ ...s, showSpeedVectors: !s.showSpeedVectors })), color: gestureSettings.showSpeedVectors ? 'primary' : 'default' }, { label: 'LABELS', icon: FileText, action: () => alert('TRACKS: Global Labels Toggled') }, { label: 'CLR ALL', icon: Trash2, action: () => alert('TRACKS: All Tracks Cleared'), color: 'danger' }] },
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
    <StabilizedMap
      {...view}
      ownship={ownship}
      gestureSettings={gestureSettings}
      layers={<TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />}
      renderMarkers={(rotation, markerEvents) => (
        <>
          <Marker
            position={[ownship.position.lat, ownship.position.lon]}
            icon={createEntityIcon(ownship, rotation, selectedEntityId === ownship.id)}
            eventHandlers={markerEvents(ownship.id)}
          />
          {entities
            .filter(entity => {
              if (entity.type === EntityType.ENEMY) return systems.radar;
              if (entity.type === EntityType.FRIENDLY) return systems.adsb;
              return true;
            })
            .map(entity => (
              <Marker
                key={entity.id}
                position={[entity.position.lat, entity.position.lon]}
                icon={createEntityIcon(entity, rotation, selectedEntityId === entity.id)}
                eventHandlers={markerEvents(entity.id)}
              />
            ))}
          {omsWaypoints?.map(({ id, label, position }) => (
            <Marker
              key={id}
              position={[position.lat, position.lon]}
              icon={createStabilizedMarkerIcon(id, label, <WaypointSymbol selected={false} />, rotation)}
              interactive={false}
              keyboard={false}
            />
          ))}
        </>
      )}
      renderContextMenu={(context, close) => (
        <PieMenu
          x={context.x}
          y={context.y}
          options={getPieOptions(context)}
          onClose={close}
          title={context.type === 'ENTITY' ? entities.find(e => e.id === context.entityId)?.label || ownship.label : 'MAP ACTION'}
          glowIntensity={gestureSettings.glowIntensity}
          hapticEnabled={gestureSettings.hapticEnabled}
        />
      )}
    />
  );
};
