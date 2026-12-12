import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { LeftSidebar } from '../../components/LeftSidebar';
import { MapMode, EntityType } from '../../types';

// Mock package.json since it's imported in the component
vi.mock('../../package.json', () => ({
  default: { version: '1.3.3' }
}));

// Mock CHANGELOG.md?raw since it's imported in the component
vi.mock('../../CHANGELOG.md?raw', () => ({
  default: '# Changelog\n\n## [1.3.3]\n- Fixes'
}));

describe('LeftSidebar Component', () => {
  afterEach(() => {
    vi.clearAllMocks();
    cleanup();
  });

  const mockProps = {
    mapMode: MapMode.NORTH_UP,
    setMapMode: vi.fn(),
    toggleLayer: vi.fn(),
    systems: { radar: true, adsb: true, ais: true, eots: true },
    toggleSystem: vi.fn(),
    isOpen: true,
    onToggle: vi.fn(),
    onOpenCommandPalette: vi.fn(),
    ownship: {
      id: 'ownship',
      label: 'OWNSHIP',
      type: EntityType.OWNSHIP,
      position: { lat: 0, lon: 0 },
      heading: 0,
      speed: 0
    },
    onLocate: vi.fn(),
    onMark: vi.fn()
  };

  it('offers H/C and GND via STAB', () => {
    render(<LeftSidebar {...mockProps} />);
    expect(screen.getByText('H/C')).toBeInTheDocument();
    expect(screen.queryByText('PIE')).toBeNull();
    fireEvent.click(screen.getByText('STAB'));
    expect(mockProps.onLocate).toHaveBeenCalledOnce();
  });

  it('groups the same map options with GPS and simulation actions', () => {
    render(<LeftSidebar {...mockProps} />);
    expect(screen.queryByText('AIS')).toBeNull();
    fireEvent.click(screen.getByText('MAP'));
    expect(screen.getByText('STREETS')).toBeInTheDocument();
    fireEvent.click(screen.getByText('MARK'));
    expect(mockProps.onMark).toHaveBeenCalledOnce();
  });
});
