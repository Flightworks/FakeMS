import React, { useState, useRef, useEffect } from 'react';
import { TouchKey, CollapseKey, KeyGroup, useMenuPath } from '../hmi/ui/Controls';
import { MapMode, SystemStatus, Entity, StabMode } from '../types';
import packageData from '../package.json';
import changelogRaw from '../CHANGELOG.md?raw';
import {
  Menu, ArrowUp, Search, X, Info, Route, MapPin, Crosshair, Map as MapIcon, Sun, Moon, Layers
} from 'lucide-react';

interface LeftSidebarProps {
  onVersions?:()=>void;
  mapMode: MapMode;
  setMapMode: (mode: MapMode) => void;
  stabMode?: StabMode;
  streets?: boolean;
  onStreets?: () => void;
  theme?: string;
  onTheme?: (value: string) => void;
  onLocate?: () => void;
  onMark?: () => void;
  systems: SystemStatus;
  toggleSystem: (sys: keyof SystemStatus) => void;
  isOpen: boolean;
  onToggle: () => void;
  onOpenCommandPalette: () => void;
  onOpenRoutes?: () => void;
  ownship: Entity;
}

interface QakOption {
  id: string;
  label: string;
  subLabel?: string;
  icon?: any;
  active?: boolean;
  action?: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  onVersions, mapMode, setMapMode, stabMode, streets, onStreets, theme, onTheme, onLocate, onMark, systems, toggleSystem, isOpen, onToggle,
  onOpenCommandPalette, onOpenRoutes, ownship
}) => {
  const compassAngleRef = useRef(0);
  const menu=useMenuPath();
  const mapOpen=menu.path[0]==='map';
  useEffect(()=>{if(!isOpen)menu.reset()},[isOpen]);
  const menuConfig: QakOption[] = [
    { id: 'map', label: 'MAP', icon: MapIcon, active: mapOpen, action: () => mapOpen?menu.back():menu.enter("map") },
    { id: 'stab', label: 'STAB', subLabel: stabMode === StabMode.GND ? 'GND' : 'H/C', icon: Crosshair, action: onLocate },
    { id: 'mark', label: 'MARK', icon: MapPin, action: onMark },
    { id: 'search', label: 'FIND', subLabel: 'CMD', icon: Search, action: onOpenCommandPalette },
    { id: 'routes', label: 'ROUTES', icon: Route, action: onOpenRoutes },
    { id: 'version', label: 'VER', subLabel: 'v' + packageData.version, icon: Info, action: onVersions },
  ];

  const rawCompass = mapMode === MapMode.NORTH_UP ? 0 : -(ownship.heading || 0);
  const compassDelta = ((rawCompass - compassAngleRef.current + 180) % 360 + 360) % 360 - 180;
  compassAngleRef.current = compassAngleRef.current + compassDelta;
  const compassRotation = compassAngleRef.current;

  return (
    <>
      <div className="absolute z-30 left-2 flex flex-col gap-2 items-start pointer-events-none" style={{ top: 'calc(5rem + env(safe-area-inset-top))' }}>
        <div className="flex flex-row gap-2">
          <CollapseKey open={isOpen} onToggle={onToggle}/>
          <button
            onClick={() => setMapMode(mapMode === MapMode.NORTH_UP ? MapMode.HEADING_UP : MapMode.NORTH_UP)}
            className={`
              w-16 h-16 flex items-center justify-center rounded-full border-2 shadow-lg transition-all duration-100 active:scale-95 shrink-0 pointer-events-auto backdrop-blur-md
              ${mapMode === MapMode.NORTH_UP 
                ? 'bg-emerald-900 border-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.3)]' 
                : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700/90'}
            `}
            title={`Active: ${mapMode === MapMode.NORTH_UP ? 'NORTH UP' : 'HEADING UP'}`}
          >
            <div className="relative flex items-center justify-center w-full h-full">
              {mapMode === MapMode.NORTH_UP && (
                <span className="absolute top-1 text-[9px] font-bold text-emerald-200 uppercase tracking-tighter">N</span>
              )}
              <ArrowUp
                size={34}
                className={mapMode === MapMode.NORTH_UP ? "text-white" : "text-slate-400"}
                style={{ transform: `rotate(${compassRotation}deg)`, transition: 'transform 0.3s ease-out' }}
              />
            </div>
          </button>
        </div>
        <div className="relative flex flex-row items-start gap-2">
          <KeyGroup aria-label="Quick Access Keys" aria-hidden={!isOpen} inert={!isOpen} className={`flex qak-stack  flex-col gap-2 p-1 bg-slate-950/80 backdrop-blur-md rounded-lg border border-slate-800/50 transition-all duration-300 ease-in-out origin-top-left ${isOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-0 pointer-events-none'}`}>
            {menuConfig.map(item => (
              <TouchKey key={item.id} aria-label={item.id==='map'?'MAP':undefined} branch={item.id==='map'} aria-expanded={item.id === 'map' ? mapOpen : undefined} label={item.label} subLabel={item.subLabel} icon={item.icon} active={item.active} disabled={!item.action} onClick={item.action} />
            ))}
          </KeyGroup>
          {isOpen && mapOpen && <KeyGroup aria-label="Map options" className="qak-stack flex flex-col gap-2 p-1 bg-slate-950/90 rounded-lg">
            <TouchKey label="STREETS" icon={Layers} active={streets} aria-pressed={streets}
              subLabel={streets ? 'ON' : 'OFF'} onClick={onStreets} />
            {['night', 'slate', 'day'].map(value => <TouchKey key={value} label={value.toUpperCase()}
              icon={value === 'day' ? Sun : value === 'night' ? Moon : MapIcon} active={theme === value}
              aria-pressed={theme === value} onClick={() => onTheme?.(value)} />)}
          </KeyGroup>}
        </div>
      </div>
    </>
  );
};

export function VersionPanel({onClose}:{onClose:()=>void}){
  return <section className="full-panel">
    <header><h2>FakeMS · {packageData.version}</h2>
      <button aria-label="Close changelog" onClick={onClose}><X/></button>
    </header>
    <nav className="review-links" aria-label="Catalogues">
      <a href="?hmi=catalog" target="_blank" rel="noopener">HMI catalogue ↗</a>
      <a href="?symbols=catalog" target="_blank" rel="noopener">Track symbols ↗</a>
    </nav>
    <pre className="whitespace-pre-wrap">{changelogRaw}</pre>
  </section>;
}
