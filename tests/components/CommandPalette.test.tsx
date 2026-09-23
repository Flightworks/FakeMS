import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { CommandPalette } from '../../components/CommandPalette';
import { Entity, EntityType, MapMode, NavMode } from '../../types';

describe('CommandPalette Component', () => {
  const mockOwnship: Entity = {
    id: 'ownship',
    label: 'OWNSHIP',
    type: EntityType.FRIENDLY,
    position: { lat: 0, lon: 0 },
    heading: 0,
    speed: 0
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

  const mockContext = {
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
    mapMode: MapMode.NORTH_UP
  };

  const mockProps = {
    isOpen: true,
    onClose: vi.fn(),
    onPan: vi.fn(),
    entities: mockContext.entities,
    systems: mockContext.systems,
    toggleSystem: mockContext.toggleSystem,
    mapMode: mockContext.mapMode,
    setMapMode: mockContext.setMapMode,
    ownship: mockContext.ownship,
    origin: { lat: 0, lon: 0 },
    openDocument: mockContext.openDocument,
    ownshipNavMode: NavMode.REAL,
    toggleNavMode: vi.fn(),
    setOwnshipNavMode: vi.fn(),
    onOpenPieMenu: vi.fn(),
  };

  it('renders input field when open', () => {
    render(<CommandPalette {...mockProps} />);
    expect(screen.getByPlaceholderText("Type a command (e.g., 'DCT', 'TK2 180 5')...")).toBeInTheDocument();
  });

  it('updates input value when typing', () => {
    render(<CommandPalette {...mockProps} />);
    const input = screen.getByPlaceholderText("Type a command (e.g., 'DCT', 'TK2 180 5')...");

    fireEvent.change(input, { target: { value: 'target' } });
    expect(input).toHaveValue('target');
  });

  it('calls onClose when Escape is pressed', () => {
    render(<CommandPalette {...mockProps} />);
    const input = screen.getByPlaceholderText("Type a command (e.g., 'DCT', 'TK2 180 5')...");

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(mockProps.onClose).toHaveBeenCalled();
  });

  it('opens the track menu from its badge without executing the row', () => {
    const onOpenPieMenu = vi.fn();
    const onPan = vi.fn();
    render(<CommandPalette {...mockProps} onOpenPieMenu={onOpenPieMenu} onPan={onPan} />);

    fireEvent.change(screen.getByPlaceholderText("Type a command (e.g., 'DCT', 'TK2 180 5')..."), { target: { value: 'TARGET1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open pie menu for TARGET1' }));

    expect(onOpenPieMenu).toHaveBeenCalledWith({ type: 'ENTITY', entityId: 'target1' });
    expect(onPan).not.toHaveBeenCalled();
  });

  it('opens the map menu at parsed coordinates from its badge', () => {
    const onOpenPieMenu = vi.fn();
    render(<CommandPalette {...mockProps} onOpenPieMenu={onOpenPieMenu} />);

    fireEvent.change(screen.getByPlaceholderText("Type a command (e.g., 'DCT', 'TK2 180 5')..."), { target: { value: '45, 6' } });
    fireEvent.click(screen.getByRole('button', { name: /Open pie menu for COPY POS:/ }));

    expect(onOpenPieMenu).toHaveBeenCalledWith({ type: 'MAP', position: { lat: 45, lon: 6 } });
  });
});
