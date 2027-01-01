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
    expect(screen.queryByRole('spinbutton', {name: /Heading/})).not.toBeInTheDocument();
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
    expect(screen.getByRole('spinbutton', {name: /Heading/})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'REAL' }));
    expect(setNavMode).toHaveBeenCalledWith(NavMode.REAL);
  });

  it('keeps edits across ticks and validates all three targets before applying', () => {
    const setOwnship = vi.fn();
    const props = {...mockProps, navMode: NavMode.SIM, navOpen: true, setOwnship};
    const ownship = {...props.ownship, targetHeading: 15, targetSpeed: 120, turnRate: 3, continuousTurn: 'R' as const};
    const {rerender} = render(<TopSystemBar {...props} ownship={ownship} />, { wrapper: MissionPreviews });
    const [heading, speed, rate] = screen.getAllByRole('spinbutton');
    const button = (name: string) => screen.getByRole('button', {name});
    const apply = button('Apply All');
    fireEvent.click(button('-90'));
    expect(heading).toHaveValue(285);
    fireEvent.change(speed, {target: {value: '90'}});
    fireEvent.change(rate, {target: {value: '0'}});
    expect(apply).toBeDisabled();
    fireEvent.change(rate, {target: {value: '2.5'}});
    rerender(<TopSystemBar {...props} ownship={{...ownship, targetHeading: 20}} />);
    expect(heading).toHaveValue(285);
    expect(speed).toHaveValue(90);
    expect(setOwnship).not.toHaveBeenCalled();
    fireEvent.click(apply);
    expect(setOwnship.mock.calls[0][0](ownship)).toMatchObject({
      targetHeading: 285, targetSpeed: 90, turnRate: 2.5, continuousTurn: null,
    });
  });

  it('cancels drafts and captures the current heading immediately without changing speed', () => {
    const setOwnship = vi.fn();
    const ownship = {...mockProps.ownship, heading: 359.9, targetHeading: 359.9, targetSpeed: 120, continuousTurn: 'L' as const};
    render(<TopSystemBar {...mockProps} navOpen navMode={NavMode.SIM} ownship={ownship} setOwnship={setOwnship} />, { wrapper: MissionPreviews });
    const [heading, speed] = screen.getAllByRole('spinbutton');
    expect(heading).toHaveValue(0);
    fireEvent.change(heading, {target: {value:'360'}});
    expect(screen.getByText('Apply All')).toBeDisabled();
    fireEvent.click(screen.getByText('Cancel'));
    expect(heading).toHaveValue(0);
    expect(setOwnship).not.toHaveBeenCalled();
    fireEvent.change(speed, {target: {value:'105'}});
    fireEvent.click(screen.getByText('Hold HDG'));
    expect(setOwnship.mock.calls[0][0](ownship)).toMatchObject({targetHeading: 359.9, targetSpeed: 120, continuousTurn: null});
    expect(speed).toHaveValue(105);
  });
});
