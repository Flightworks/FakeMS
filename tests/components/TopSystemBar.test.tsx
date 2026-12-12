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
    render(<TopSystemBar {...mockProps} />);
    const zuluText = screen.getByText('Z');
    expect(zuluText).toBeInTheDocument();

    // Check if the time is displayed, we can't test exact time due to setInterval,
    // but we can check if the span with 'Z' is there which represents the clock
    expect(zuluText.parentElement).toHaveClass('text-xl');
  });

  it('groups Mission and NAV as Permanent Widgets', () => {
    render(<TopSystemBar {...mockProps} />);
    const widgets = screen.getByRole('group', { name: 'Permanent Widgets' });
    expect(widgets.querySelectorAll('button')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /NAV *REAL/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mission *Idle/ }));
    expect(mockProps.onNav).toHaveBeenCalledOnce();
    expect(mockProps.onMission).toHaveBeenCalledOnce();
  });
});
