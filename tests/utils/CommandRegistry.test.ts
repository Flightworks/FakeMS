import { describe, it, expect, vi } from 'vitest';
import { getCommands, CommandContext } from '../../utils/CommandRegistry';
import { Entity, MapMode, EntityType, NavMode } from '../../types';

describe('CommandRegistry', () => {
  const mockOwnship: Entity = {
    id: 'ownship',
    label: 'OWNSHIP',
    type: EntityType.FRIENDLY,
    position: { lat: 0, lon: 0 },
    heading: 0,
    speed: 100
  };

  const mockEntities: Entity[] = [
    mockOwnship,
    {
      id: 'target1',
      label: 'TARGET1',
      type: EntityType.ENEMY,
      position: { lat: 10, lon: 10 },
      heading: 90,
      speed: 300
    }
  ];

  const mockContext: CommandContext = {
    entities: mockEntities,
    ownship: mockOwnship,
    systems: {
      radar: false,
      adsb: false,
      ais: false,
      eots: false
    },
    setMapMode: vi.fn(),
    toggleSystem: vi.fn(),
    panTo: vi.fn(),
    history: [],
    openDocument: vi.fn(),
    ownshipNavMode: NavMode.REAL,
    toggleNavMode: vi.fn(),
    selectEntity: vi.fn(),
  };

  describe('getCommands', () => {
    it('should generate history commands when query is empty', () => {
      const historyContext = {
        ...mockContext,
        history: [{ id: '1', timestamp: Date.now(), original: 'test command' }]
      };
      const commands = getCommands('', historyContext);

      const historyCmd = commands.find(c => c.isHistory);
      expect(historyCmd).toBeDefined();
      expect(historyCmd?.label).toBe('test command');
    });

    it('should calculate math expressions', () => {
      const commands = getCommands('2 + 2', mockContext);
      const mathCmd = commands.find(c => c.id === 'calc-result');
      expect(mathCmd).toBeDefined();
      expect(mathCmd?.label).toBe('2 + 2 = 4');
    });

    it('should parse coordinate inputs', () => {
      const commands = getCommands('N45E006', mockContext);
      const flyCmd = commands.find(c => c.id === 'fly-to-coords');
      expect(flyCmd).toBeDefined();
    });

    it('should handle entity projections', () => {
      const commands = getCommands('TARGET1 090/10', mockContext);
      const projCmd = commands.find(c => c.id === 'proj-focus');
      expect(projCmd).toBeDefined();
      expect(projCmd?.label).toContain('PROJ: TARGET1');
    });

    it('should toggle declutter from the scratchpad when the callback is available', () => {
      const toggleDeclutter = vi.fn();
      const commands = getCommands('det', { ...mockContext, toggleDeclutter, ownshipShowDetails: true });
      const declutter = commands.find(c => c.id === 'declutter');
      expect(declutter?.label).toBe('DET');
      expect(declutter?.subLabel).toBe('FULL');
      declutter?.action();
      expect(toggleDeclutter).toHaveBeenCalledOnce();
    });

    it('should find system commands', () => {
      expect(getCommands('radar', mockContext).some(c => c.id === 'sys-radar')).toBe(true);
      const commands = getCommands('radar', { ...mockContext, ownshipNavMode: NavMode.SIM });
      const radarCmd = commands.find(c => c.id === 'sys-radar');
      expect(radarCmd).toBeDefined();
      expect(radarCmd?.label).toBe('RADAR');
    });

    it('should find entities via fuzzy search', () => {
      const commands = getCommands('target', mockContext);
      const targetCmd = commands.find(c => c.id === 'sel-target1');
      expect(targetCmd).toBeDefined();
      expect(targetCmd?.label).toBe('TARGET1');
    });

    it('should create direct-to commands', () => {
        const commands = getCommands('dct target', mockContext);
        const dctCmd = commands.find(c => c.id === 'dct-target1');
        expect(dctCmd).toBeDefined();
    });

    it('opens the actual route editor and uses waypoint guidance for DCT', () => {
      const openRoutes = vi.fn();
      const directTo = vi.fn();
      const entities = [{ ...mockOwnship, id: 'wp-1', label: 'BRAVO', type: EntityType.WAYPOINT }];
      const context = { ...mockContext, entities, openRoutes, directTo };
      getCommands('ROUTES', context)[0].action();
      expect(openRoutes).toHaveBeenCalledOnce();
      getCommands('DCT BRAVO', context)[0].action();
      expect(directTo).toHaveBeenCalledWith('wp-1');
      expect(getCommands('ETA BRAVO', context)[0].subLabel).toContain('0.0 NM');
    });

    it('selects an entity via selectEntity instead of autocomplete', () => {
      const selectEntity = vi.fn();
      const commands = getCommands('target', { ...mockContext, selectEntity });
      const targetCmd = commands.find(c => c.id === 'sel-target1');
      expect(targetCmd).toBeDefined();
      expect(targetCmd?.label).toBe('TARGET1');
      // Plus d'autocomplétion : le clic exécute l'action et le SDK ferme la palette.
      expect(targetCmd?.autocompleteValue).toBeUndefined();
      targetCmd?.action();
      expect(selectEntity).toHaveBeenCalledWith('target1');
    });

    it('should create save text fallback for unmatched queries', () => {
        const commands = getCommands('some random text', mockContext);
        const saveCmd = commands.find(c => c.id === 'save-text-note');
        expect(saveCmd).toBeDefined();
        expect(saveCmd?.label).toBe('SAVE: "some random text"');
    });
  });
});
