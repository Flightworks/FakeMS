import { symbolInputFromSurfaceTrack, generateTrackSymbol } from '../utils/trackSymbol';
import type { AmplifierVisibility, SurfaceTrack } from '../utils/surfaceTracks';
import { TrackSymbolMark } from './TrackSymbolMark';

export function SurfaceTrackSymbol({
  track, rotation, selected, showVector, amplifiers = 'full',
}: {
  track: SurfaceTrack;
  rotation: number;
  selected: boolean;
  showVector: boolean;
  amplifiers?: AmplifierVisibility;
}) {
  const model = generateTrackSymbol(symbolInputFromSurfaceTrack(track, {
    rotation, selected, showVector, detail: amplifiers,
    viewportWidthPx: typeof window === 'undefined' ? undefined : window.innerWidth,
  }));
  return <TrackSymbolMark model={model} />;
}
