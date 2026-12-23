import { MissionPreviews } from '../../components/MissionPreview';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TopSystemBar } from '../../components/TopSystemBar';
import { NavMode } from '../../types';

describe('TopSystemBar Component', () => {
  const mockProps = {
    onNav: vi.fn(), onMission: vi.fn(),
    navMode: NavMode.REAL,
    setNavMode: vi.fn(),
    ownship: { id: 'ownship', label: 'OWNSHIP', position: { lat: 0, lon: 0 }, heading: 0, speed: 0, type: 'FRIENDLY' as any },
    setOwnship: vi.fn(),
  };


  it('displays correct time format', () => {
    render(<TopSystemBar {...mockProps} />, { wrapper: MissionPreviews });
    const zuluText = screen.getByText('Z');
    expect(zuluText).toBeInTheDocument();

    // Check if the time is displayed, we can't test exact time due to setInterval,
    // but we can check if the span with 'Z' is there which represents the clock
    expect(zuluText.parentElement).toHaveClass('text-xl');
  });

  it('groups Mission and NAV as Permanent Widgets', () => {
    render(<TopSystemBar {...mockProps} />, { wrapper: MissionPreviews });
    const widgets = screen.getByRole('group', { name: 'Permanent Widgets' });
    expect(widgets.querySelectorAll('button')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /NAV *REAL/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mission *Idle/ }));
    expect(mockProps.onNav).toHaveBeenCalledOnce();
    expect(mockProps.onMission).toHaveBeenCalledOnce();
  });

  it('switches REAL and SIM from the open navigation tools and leaves AIS off until asked', () => {
    const setNavMode = vi.fn();
    const toggleLayer = vi.fn();
    const gps = { fix: null, live: false, status: 'Acquiring GPS…', age: null, retry: vi.fn() };
    const { rerender } = render(<TopSystemBar {...mockProps} navOpen setNavMode={setNavMode} gps={gps}
      layers={{ radar: true, ais: false }} toggleLayer={toggleLayer} />, { wrapper: MissionPreviews });
    expect(screen.getByRole('region', { name: 'Location settings' })).toBeInTheDocument();
    expect(screen.queryByText('Target Heading (°T)')).not.toBeInTheDocument();
    const ais = screen.getByRole('button', { name: /AIS/ });
    expect(ais).toHaveAttribute('aria-pressed', 'false');
    expect(ais).toHaveTextContent('OFF');
    fireEvent.click(ais);
    expect(toggleLayer).toHaveBeenCalledWith('ais');

    fireEvent.click(screen.getByRole('button', { name: 'SIM' }));
    expect(setNavMode).toHaveBeenCalledWith(NavMode.SIM);
    rerender(<TopSystemBar {...mockProps} navOpen navMode={NavMode.SIM} setNavMode={setNavMode} gps={gps}
      layers={{ radar: true, ais: false }} toggleLayer={toggleLayer} />);
    expect(screen.getByRole('region', { name: 'Simulation settings' })).toBeInTheDocument();
    expect(screen.getByText('Target Heading (°T)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'REAL' }));
    expect(setNavMode).toHaveBeenCalledWith(NavMode.REAL);
  });
});
