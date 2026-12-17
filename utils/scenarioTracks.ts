import { EntityType, type Entity, type TrackPresentation } from '../types';
import { isSurfaceTrack } from './surfaceTracks';

export function scenarioTrackPresentation(entity: Entity): TrackPresentation | undefined {
  if (entity.trackPresentation) return entity.trackPresentation;
  if (isSurfaceTrack(entity)) {
    const identities = { friend: 'Friend', neutral: 'Neutral', hostile: 'Hostile', suspect: 'Suspect', unknown: 'Unknown' } as const;
    return { domain: 'Surface', identification: identities[entity.classification] };
  }
  if (entity.type === EntityType.ENEMY || entity.type === EntityType.FRIENDLY) {
    return { domain: 'Air', identification: entity.type === EntityType.ENEMY ? 'Hostile' : 'Friend' };
  }
}
