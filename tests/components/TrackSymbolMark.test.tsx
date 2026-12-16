import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TrackSymbolMark } from '../../components/TrackSymbolMark';
import { SurfaceTrackSymbol } from '../../components/SurfaceTrackSymbol';
import TrackSymbolPreview from '../../components/TrackSymbolPreview';
import { generateTrackSymbol, trackSymbolCatalog } from '../../utils/trackSymbol';
import { EntityType } from '../../types';
import type { SurfaceTrack } from '../../utils/surfaceTracks';

const neutral = trackSymbolCatalog.find(item => item.id === 'surface-neutral')!;
const radar = trackSymbolCatalog.find(item => item.id === 'surface-radar')!;

describe('track symbol rendering', () => {
  it('paints the neutral square, its labels and its line', () => {
    const { container } = render(<TrackSymbolMark model={generateTrackSymbol(neutral.input)} />);
    const svg = screen.getByRole('img');
    expect(svg).toHaveAttribute('aria-label', 'Simulated surface track 201, neutral, 12 knots');
    expect(svg).toHaveTextContent('201 N');
    expect(svg).toHaveTextContent('12 kt');
    const rect = container.querySelector('rect');
    expect(rect).toHaveAttribute('x', '18');
    expect(rect).toHaveAttribute('width', '12');
    expect(rect).toHaveAttribute('height', '12');
    expect(rect?.getAttribute('transform')).toBeNull();
    expect(container.querySelector('line')).not.toBeNull();
  });

  it('rotates the radar square by 45 degrees', () => {
    const { container } = render(<TrackSymbolMark model={generateTrackSymbol(radar.input)} />);
    expect(container.querySelector('rect')).toHaveAttribute('transform', 'rotate(45 24 24)');
  });

  it('draws a map contact through the surface symbol component', () => {
    const track: SurfaceTrack = {
      id: 'surface-201', type: EntityType.SURFACE_TRACK, label: 'SIM 201', trackNumber: 201,
      classification: 'neutral', position: { lat: 1, lon: 2 }, heading: 25, speed: 12,
      environment: 'SEA_SURFACE', entityStatus: 'CONFIRMED', speedAvailable: true, courseAvailable: true,
    };
    render(<SurfaceTrackSymbol track={track} rotation={0} selected={false} showVector amplifiers="full" />);
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', 'Simulated surface track 201, neutral, 12 knots');
  });

  it('shows each catalogue group', () => {
    render(<TrackSymbolPreview />);
    expect(screen.getByRole('heading', { name: 'On the map' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'When the data is missing or not recognized' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Frames to judge' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Surface · neutral' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Air frame' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return to the map' })).toHaveAttribute('href', '?nav=sim');
  });
});
