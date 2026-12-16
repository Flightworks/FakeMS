import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { OwnshipPanel, TargetPanel } from '../../components/InfoPanels';
import { Entity, PrototypeSettings, EntityType } from '../../types';
import type { useGps } from '../../utils/useGps';

// Mock Lucide icons
vi.mock('lucide-react', () => ({
  Crosshair: () => <div data-testid="icon-crosshair" />,
  Navigation: () => <div data-testid="icon-navigation" />,
  Target: () => <div data-testid="icon-target" />,
  Activity: () => <div data-testid="icon-activity" />,
  Check: () => <div data-testid="icon-check" />,
  Compass: () => <div data-testid="icon-compass" />
}));

describe('InfoPanels Components', () => {
  const mockOwnship: Entity = {
    id: 'ownship1',
    label: 'OWNSHIP',
    type: EntityType.FRIENDLY,
    position: { lat: 35.0, lon: -120.0 },
    heading: 45,
    speed: 250
  };

  const mockTarget: Entity = {
    id: 'target1',
    label: 'HOSTILE-1',
    type: EntityType.ENEMY,
    position: { lat: 35.1, lon: -120.1 },
    heading: 180,
    speed: 400
  };

  const defaultSettings: PrototypeSettings = {
    tapThreshold: 300,
    indicatorDelay: 200,
    longPressDuration: 1000,
    jitterTolerance: 20,
    uiScale: 1.0,
    glowIntensity: 1.0,
    animationSpeed: 300,
    mapDim: 1.0,
    hapticEnabled: true,
    showSpeedVectors: true,
    ownshipPanelPos: 'BL',
    ownshipPanelScale: 1,
    ownshipPanelOpacity: 1,
    ownshipShowCoords: true,
    ownshipShowDetails: true,
    stabAutoGndOnPan: false,
    stabFreezeHeadingDrop: true,
    stabSnapRecenter: false,
    stabRecenterOnOrientSwitch: true,
    stabAutoRecenterDelay: 0,
    stabSmoothUnfreeze: false,
    stabMaintainScreenPosOnOrient: true,
  };

  describe('OwnshipPanel', () => {
    it('renders ownship panel correctly', () => {
      render(
        <OwnshipPanel
          ownship={mockOwnship}
          origin={{ lat: 35.0, lon: -120.0 }}
          prototypeSettings={defaultSettings}
        />
      );

      expect(screen.getByText('OWNSHIP')).toBeInTheDocument();
      expect(screen.getByText(/HDG/)).toBeInTheDocument();
      expect(screen.getByText('045')).toBeInTheDocument();

      expect(screen.getByText(/TAS/)).toBeInTheDocument();
      expect(screen.getByText('250')).toBeInTheDocument();
    });

    it('respects declutter settings', () => {
      const declutteredSettings = { ...defaultSettings, ownshipShowDetails: false };
      render(
        <OwnshipPanel
          ownship={mockOwnship}
          origin={{ lat: 35.0, lon: -120.0 }}
          prototypeSettings={declutteredSettings}
        />
      );

      expect(screen.queryByText(/HDG/)).not.toBeInTheDocument();
      expect(screen.getByText('OWNSHIP')).toBeInTheDocument();
    });

    it('shows ground track and speed only while the fix is live and the values exist', () => {
      const gps = {
        fix: { position: mockOwnship.position, time: 1, accuracy: 6, speed: 0 },
        live: true, status: 'GPS connected', age: 1, retry: () => {},
      } as ReturnType<typeof useGps>;
      const { rerender } = render(
        <OwnshipPanel ownship={{ ...mockOwnship, heading: undefined, speed: 0 }}
          origin={mockOwnship.position} prototypeSettings={defaultSettings} gps={gps} />
      );
      const box = screen.getByLabelText('Ownship');
      expect(box).toHaveTextContent('COG —');
      expect(box).toHaveTextContent('GS 0');

      rerender(
        <OwnshipPanel ownship={{ ...mockOwnship, heading: undefined, speed: undefined }}
          origin={mockOwnship.position} prototypeSettings={defaultSettings} gps={gps} />
      );
      expect(screen.getByLabelText('Ownship')).toHaveTextContent('GS —');

      rerender(
        <OwnshipPanel ownship={{ ...mockOwnship, heading: 90, speed: 40 }}
          origin={mockOwnship.position} prototypeSettings={defaultSettings}
          gps={{ ...gps, live: false, status: 'GPS stale' }} />
      );
      const stale = screen.getByLabelText('Ownship');
      expect(stale).toHaveTextContent('GPS stale');
      expect(stale).toHaveTextContent('COG —');
      expect(stale).toHaveTextContent('GS —');
    });
  });

  describe('TargetPanel', () => {
    it('renders target panel with calculated distance and bearing', () => {
      render(
        <TargetPanel
          ownship={mockOwnship}
          entity={mockTarget}
        />
      );

      expect(screen.getByRole('button', {name: /Inspect/})).toBeInTheDocument();
      expect(screen.getByText(/BRG/)).toBeInTheDocument();
      expect(screen.getByText(/DIST/)).toBeInTheDocument();
    });

    it('returns null if entity or ownship is missing', () => {
      const { container } = render(
        <TargetPanel
          ownship={mockOwnship}
          entity={null}
        />
      );
      expect(container).toBeEmptyDOMElement();
    });
  });
});
