/**
 * Conversion d'un `AisFix` (décodé par `utils/ais`) en `SurfaceTrack` locale,
 * et magasin de tracks AIS avec expiration (TTL).
 *
 * Les tracks produites sont des entités locales : elles ne sont jamais
 * rebroadcastées sur le bus UCI (le contrat UCI reste verrouillé à
 * `Mode: ["SIMULATION]`). Elles sont affichées à côté de la simulation et
 * pilotées par le toggle AIS existant (`metadata.sensor: 'AIS'`).
 */

import type { Entity } from '../types';
import { EntityType } from '../types';
import type { SurfaceTrack } from './surfaceTracks';
import { parseAisSentence, type AisFix } from './ais';

export const AIS_TTL_MS = 120_000; // un navire expire 120 s sans mise à jour

const DEFAULT_SOURCE = 'nmea';

/** Crée (ou met à jour) le `SurfaceTrack` associé à un `AisFix`. */
export function aisFixToTrack(
  fix: AisFix,
  now: number,
  source: string = DEFAULT_SOURCE,
): SurfaceTrack {
  const hasLat = typeof fix.latitude === 'number' && Number.isFinite(fix.latitude);
  const hasLon = typeof fix.longitude === 'number' && Number.isFinite(fix.longitude);
  const speed = fix.sog ?? 0;
  const course = fix.cog ?? 0;
  const heading = fix.heading ?? 0;
  const name = fix.name;
  const metadata: Record<string, string | number> = {
    sensor: 'AIS',
    source,
    mmsi: fix.mmsi,
    updatedAt: new Date(now).toISOString(),
  };
  if (name) metadata.name = name;
  return {
    id: `ais-${fix.mmsi}`,
    type: EntityType.SURFACE_TRACK,
    label: name ?? String(fix.mmsi),
    trackNumber: fix.mmsi,
    position: hasLat && hasLon ? { lat: fix.latitude, lon: fix.longitude } : { lat: 0, lon: 0 },
    heading,
    speed,
    classification: 'neutral',
    received: true,
    speedAvailable: fix.sog !== undefined,
    courseAvailable: fix.cog !== undefined,
    observedAt: new Date(now).toISOString(),
    metadata,
  } as SurfaceTrack;
}

/** Magasin des navires AIS vus récemment, indexé par MMSI. */
export class AisTrackStore {
  private tracks = new Map<number, SurfaceTrack>();

  /** Ingère un fix (position ou nom de type 5) et met à jour le navire. */
  ingest(fix: AisFix, now: number, source: string = DEFAULT_SOURCE): void {
    if (
      typeof fix.latitude !== 'number' ||
      typeof fix.longitude !== 'number'
    ) {
      // Les trames sans position (ex. type 5 sans coords) ne créent pas de track
      // seules ; elles complètent une track existante via le MMSI.
      const existing = this.tracks.get(fix.mmsi);
      if (existing && fix.name) {
        existing.metadata = existing.metadata ?? {};
        existing.metadata.name = fix.name;
        existing.label = fix.name;
        existing.observedAt = new Date(now).toISOString();
        existing.metadata.updatedAt = existing.observedAt;
        existing.metadata.source = source;
      }
      return;
    }
    this.tracks.set(fix.mmsi, aisFixToTrack(fix, now, source));
  }

  /** Renvoie les navires dont la dernière mise à jour date de moins du TTL. */
  active(now: number): SurfaceTrack[] {
    const out: SurfaceTrack[] = [];
    const cutoff = now - AIS_TTL_MS;
    for (const track of this.tracks.values()) {
      const meta = track.metadata;
      const updated = meta ? meta.updatedAt : undefined;
      const ts = typeof updated === 'string' ? Date.parse(updated) : 0;
      if (Number.isFinite(ts) && ts > cutoff) out.push(track);
    }
    return out;
  }

  size(): number {
    return this.tracks.size;
  }

  clear(): void {
    this.tracks.clear();
  }
}

export { parseAisSentence };
