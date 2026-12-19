import type { TrackPresentation } from '../../types';
import { scenarioTrackPresentation } from '../scenarioTracks';
import type { AmplifierVisibility, SurfaceTrack } from '../surfaceTracks';
import type { TrackSymbolInput } from './model';

const identificationOf = {
  friend: 'Friend', neutral: 'Neutral',
  hostile: 'Hostile',
  suspect: 'Suspect',
  unknown: 'Unknown',
} as const;

export interface TrackSymbolContext {
  rotation: number;
  selected: boolean;
  showVector: boolean;
  detail?: AmplifierVisibility;
  viewportWidthPx?: number;
}

/** Map a FakeMS surface contact onto the symbol input. Does not read the wire message. */
export function symbolInputFromSurfaceTrack(track: SurfaceTrack, context: TrackSymbolContext): TrackSymbolInput {
  const sensor = track.metadata?.sensor;
  const presentation: TrackPresentation | undefined = scenarioTrackPresentation(track);
  return {
    environment: track.environment,
    entityStatus: track.entityStatus,
    identification: presentation?.identification ?? identificationOf[track.classification],
    domain: presentation?.domain,
    sensor: typeof sensor === 'string' ? sensor : undefined,
    trackNumber: track.trackNumber,
    // Le vecteur vitesse suit la route fond (AIS COG) quand elle est connue,
    // sinon le cap vrai (heading). Le COG et le cap peuvent différer (dérive,
    // virages) : le cap reste le cap, la route gouverne le vecteur.
    courseDeg: track.course ?? track.heading,
    speedKt: track.speed,
    speedAvailable: track.speedAvailable,
    courseAvailable: track.courseAvailable,
    received: track.received === true,
    selected: context.selected,
    showVector: context.showVector,
    detail: context.detail ?? 'full',
    mapRotationDeg: context.rotation,
    viewportWidthPx: context.viewportWidthPx,
  };
}
