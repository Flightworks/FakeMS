import React, { useState, useRef, useEffect } from 'react';
import { QuickActionButton } from '@flightworks/sigma-ui';
import { MapMode, SystemStatus, Entity, StabMode } from '../types';
import packageData from '../package.json';
import changelogRaw from '../CHANGELOG.md?raw';
import {
  Menu, ArrowUp, Search, X, Info, Route, MapPin, Crosshair, Map as MapIcon, Sun, Moon, Layers
} from 'lucide-react';

interface LeftSidebarProps {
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
  mapMode, setMapMode, stabMode, streets, onStreets, theme, onTheme, onLocate, onMark, systems, toggleSystem, isOpen, onToggle,
  onOpenCommandPalette, onOpenRoutes, ownship
}) => {
  const [showChangelog, setShowChangelog] = useState(false);
  const compassAngleRef = useRef(0);

  const [mapOpen, setMapOpen] = useState(false);
  useEffect(() => { if (!isOpen) setMapOpen(false); }, [isOpen]);
  const menuConfig: QakOption[] = [
    { id: 'map', label: 'MAP', icon: MapIcon, active: mapOpen, action: () => setMapOpen(open => !open) },
    { id: 'stab', label: 'STAB', subLabel: stabMode === StabMode.GND ? 'GND' : 'H/C', icon: Crosshair, action: onLocate },
    { id: 'mark', label: 'MARK', icon: MapPin, action: onMark },
    { id: 'search', label: 'FIND', subLabel: 'CMD', icon: Search, action: onOpenCommandPalette },
    { id: 'routes', label: 'ROUTES', icon: Route, action: onOpenRoutes },
    { id: 'version', label: 'VER', subLabel: 'v' + packageData.version, icon: Info, action: () => setShowChangelog(true) },
  ];

  const rawCompass = mapMode === MapMode.NORTH_UP ? 0 : -(ownship.heading || 0);
  const compassDelta = ((rawCompass - compassAngleRef.current + 180) % 360 + 360) % 360 - 180;
  compassAngleRef.current = compassAngleRef.current + compassDelta;
  const compassRotation = compassAngleRef.current;

  return (
    <>
      <div className="absolute z-30 left-2 flex flex-col gap-2 items-start pointer-events-none" style={{ top: 'calc(5rem + env(safe-area-inset-top))' }}>
        <div className="flex flex-row gap-2">
          <QuickActionButton aria-label="Quick access" aria-expanded={isOpen} label="" icon={isOpen ? X : Menu} onClick={onToggle} active={isOpen} />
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
          <div role="group" aria-label="Quick Access Keys" aria-hidden={!isOpen} inert={!isOpen} className={`flex qak-stack  flex-col gap-2 p-1 bg-slate-950/80 backdrop-blur-md rounded-lg border border-slate-800/50 transition-all duration-300 ease-in-out origin-top-left ${isOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-0 pointer-events-none'}`}>
            {menuConfig.map(item => (
              <QuickActionButton key={item.id} aria-expanded={item.id === 'map' ? mapOpen : undefined} label={item.label} subLabel={item.subLabel} icon={item.icon} active={item.active} disabled={!item.action} onClick={item.action} />
            ))}
          </div>
          {isOpen && mapOpen && <div role="group" aria-label="Map options" className="qak-stack flex flex-col gap-2 p-1 bg-slate-950/90 rounded-lg">
            <QuickActionButton label="STREETS" icon={Layers} active={streets} aria-pressed={streets}
              subLabel={streets ? 'ON' : 'OFF'} onClick={onStreets} />
            {['night', 'slate', 'day'].map(value => <QuickActionButton key={value} label={value.toUpperCase()}
              icon={value === 'day' ? Sun : value === 'night' ? Moon : MapIcon} active={theme === value}
              aria-pressed={theme === value} onClick={() => onTheme?.(value)} />)}
          </div>}
        </div>
      </div>
      {/* Changelog Modal */}
      {showChangelog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-auto" onClick={() => setShowChangelog(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative bg-slate-950 border border-emerald-500/50 rounded-xl shadow-2xl w-[600px] max-w-[90vw] h-[70vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-900/50">
              <div className="flex items-center gap-2">
                <Info className="text-emerald-400" size={20} />
                <h2 className="text-emerald-400 font-bold uppercase tracking-widest text-sm">Changelog</h2>
              </div>
              <button
                type="button"
                aria-label="Close changelog"
                onClick={() => setShowChangelog(false)}
                className="flex min-h-11 min-w-11 items-center justify-center text-slate-400 hover:text-white transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-6 overflow-y-auto font-mono text-xs text-slate-300 whitespace-pre-wrap flex-1 scrollbar-thin scrollbar-thumb-emerald-900 scrollbar-track-transparent">
              {changelogRaw}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
