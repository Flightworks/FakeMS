import React from 'react';

// Fictional map frames for this prototype.
// These shapes are not a military symbology standard and not an OMS/UCI classification.

export const HelicopterSymbol = ({ color = "text-cyan-400" }: { color?: string }) => (
  <svg viewBox="0 0 100 100" className={`w-full h-full ${color} fill-none stroke-current drop-shadow-lg overflow-visible`}>
    {/* Tail Assembly */}
    <path d="M 50 70 L 50 90" strokeWidth="4" strokeLinecap="round" />
    <path d="M 44 90 L 56 90" strokeWidth="3" strokeLinecap="round" />
    
    {/* Fuselage - Top Down */}
    <rect x="42" y="30" width="16" height="40" rx="8" fill="currentColor" fillOpacity="0.2" strokeWidth="4" />
    
    {/* Main Rotor (Static X) */}
    <g transform="rotate(45 50 50)">
      <path d="M 12 50 L 88 50" strokeWidth="4" strokeLinecap="round" />
      <path d="M 50 12 L 50 88" strokeWidth="4" strokeLinecap="round" />
    </g>
    
    {/* Heading Indicator */}
    <path d="M 50 30 L 50 10" strokeWidth="4" strokeLinecap="round" />
  </svg>
);

export const EnemySymbol = ({ selected }: { selected: boolean }) => (
  <svg viewBox="0 0 100 100" className={`w-full h-full transition-colors duration-200 ${selected ? 'text-amber-400' : 'text-red-500'} fill-none stroke-current drop-shadow-lg overflow-visible`}>
    {/* Hostile Frame: Diamond */}
    <path d="M 50 5 L 90 50 L 50 95 L 10 50 Z" strokeWidth="6" fill="currentColor" fillOpacity="0.1" />
    
    {/* Icon: Hostile Text or Symbol */}
    <text x="50" y="60" textAnchor="middle" fontSize="20" stroke="none" fill="currentColor" fontWeight="bold" style={{ userSelect: 'none' }}>ENY</text>

    {selected && (
      <path d="M 50 -5 L 105 50 L 50 105 L -5 50 Z" stroke="white" strokeWidth="2" strokeDasharray="4,4" className="animate-pulse" />
    )}
  </svg>
);

export const WaypointSymbol = ({ selected, received = false, rotation = 0, stop }: { stop?: string; selected: boolean; received?: boolean; rotation?: number }) => (
  <svg aria-hidden="true" viewBox="0 0 100 100" className={`w-full h-full overflow-visible ${received ? 'text-cyan-300' : 'text-amber-400'} fill-none stroke-current`}
    style={{ transform: `rotate(${-rotation}deg)` }}>
    {stop ? <>
      <circle cx="50" cy="50" r="24" fill="#0c2532" stroke="#67e8f9" strokeWidth="4" />
      <text x="50" y="60" textAnchor="middle" fontSize={stop.length > 2 ? 18 : 28} stroke="none" fill="#ecfeff" fontWeight="bold">{stop}</text>
    </> : <>
    <circle cx="50" cy="50" r="15" strokeWidth="6" strokeDasharray={received ? '10 6' : undefined} />
    <circle cx="50" cy="50" r="4" fill="currentColor" stroke="none" />
    <text x="50" y="90" textAnchor="middle" fontSize="24" stroke="none" fill="currentColor" fontWeight="bold">{received ? 'RX' : 'WP'}</text>
    </>}
    {selected && <circle cx="50" cy="50" r="32" stroke="white" strokeWidth="4" />}
  </svg>
);

export const AirportSymbol = ({ selected }: { selected: boolean }) => (
  <svg viewBox="0 0 100 100" className={`w-full h-full transition-colors duration-200 ${selected ? 'text-amber-400' : 'text-cyan-400'} fill-none stroke-current drop-shadow-lg overflow-visible`}>
    {/* Installation Frame: Friendly Rectangle + Roof Indicator */}
    <path d="M 15 25 L 50 5 L 85 25" strokeWidth="6" fill="none" />
    <rect x="15" y="25" width="70" height="50" strokeWidth="6" />
    
    {/* Icon: Airfield (Runways) */}
    <path d="M 30 35 L 70 65 M 30 65 L 70 35" strokeWidth="4" />

    {selected && (
       <path d="M 5 25 L 50 -5 L 95 25 V 85 H 5 Z" stroke="white" strokeWidth="2" strokeDasharray="4,4" className="animate-pulse" />
    )}
  </svg>
);
