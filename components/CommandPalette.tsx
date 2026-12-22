import { useCallback } from 'react';
import type { FC } from 'react';
import { ScratchpadPalette, type ScratchpadHistoryEntry } from '@flightworks/sigma-command/scratchpad-palette';
import { Entity, SystemStatus, MapMode, NavMode } from '../types';
import { getCommands, CommandContext } from '../utils/CommandRegistry';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onPan: (offset: { x: number, y: number }) => void;
  entities: Entity[];
  systems: SystemStatus;
  toggleSystem: (sys: keyof SystemStatus) => void;
  mapMode: MapMode;
  setMapMode: (mode: MapMode) => void;
  ownship: Entity;
  openRoutes?: CommandContext['openRoutes'];
  directTo?: CommandContext['directTo'];
  createWaypoint?: CommandContext['createWaypoint'];
  toggleDeclutter?: () => void;
  ownshipShowDetails?: boolean;
  openDocument: (filename: string) => void;
  ownshipNavMode: NavMode;
  setOwnshipNavMode: (mode: NavMode) => void;
  /** Sélectionne l'entité pointée par l'item « Select Track » de la palette. */
  onSelectEntity: (id: string) => void;
}

export const CommandPalette: FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onPan,
  entities,
  systems,
  toggleSystem,
  mapMode,
  setMapMode,
  ownship,
  openRoutes, directTo,
  createWaypoint,
  toggleDeclutter,
  ownshipShowDetails,
  openDocument,
  ownshipNavMode,
  setOwnshipNavMode,
  onSelectEntity,
}) => {
  const suggest = useCallback((query: string, history: ScratchpadHistoryEntry[]) => {
    const context: CommandContext = {
      entities,
      ownship,
      hasPosition: ownshipNavMode === NavMode.SIM || !!directTo,
      systems,
      setMapMode,
      toggleSystem,
      panTo: (x, y) => onPan({ x, y }),
      history, // Pass history to registry
      openDocument, openRoutes, directTo,
      createWaypoint,
      toggleDeclutter,
      ownshipShowDetails,
      ownshipNavMode,
      selectEntity: onSelectEntity,
      toggleNavMode: () => setOwnshipNavMode(ownshipNavMode === NavMode.REAL ? NavMode.SIM : NavMode.REAL)
    };
    return getCommands(query, context);
  }, [entities, ownship, systems, mapMode, createWaypoint, toggleDeclutter, ownshipShowDetails, openRoutes, directTo, ownshipNavMode, onPan, setMapMode, toggleSystem, openDocument, setOwnshipNavMode, onSelectEntity]);

  return (
    <ScratchpadPalette
      isOpen={isOpen}
      onClose={onClose}
      suggest={suggest}
      historyKey={ownshipNavMode === NavMode.REAL ? 'fakems.gps.history' : 'cmd_history'}
      placeholder="Type a command (e.g., 'DCT', 'TK2 180 5')..."
      swipeLabel="DIRECT TO"
      onDragResult={(event, command, query) => {
        // Preserve the reference handler for the combined Framer Motion and HTML drag path.
        const transfer = (event as DragEvent).dataTransfer!;
        transfer.setData('application/json', JSON.stringify({
          type: 'command', id: command.id, label: command.label, query,
        }));
        transfer.effectAllowed = 'copy';
      }}
      renderTip={(query, commands) => (
        commands.length > 0 && (commands[0].id === 'coord-suggestion' || commands[0].id === 'calc-hint') ? (
          <span className="text-emerald-400 font-bold animate-pulse">{commands[0].label}</span>
        ) : (
          <>
            {query === '' && "TYPE TO SEARCH COMMANDS OR ENTITIES"}
            {query.length > 0 && !query.includes('/') && !query.match(/^\d/) && !query.match(/^[a-z]/i) && "TRY: '12*5', '10km to nm', 'TK2 180 5'"}
            {(query.match(/^\d/) || (query.length > 0 && commands.some(c => c.id === 'calc-result'))) && "CALCULATOR MODE ACTIVE"}
            {query.includes('/') && "BEARING/RANGE PROJECTION MODE"}
          </>
        )
      )}
      footer={(
        <>
          <span>PRO TIP: Swipe Right to Execute • Drag to Map</span>
          <span>TACTICAL COMMAND PALETTE</span>
        </>
      )}
    />
  );
};
