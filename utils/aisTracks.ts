/**
 * Conversion d'un `AisFix` (décodé par `utils/ais`) en `SurfaceTrack` locale,
 * et magasin de tracks AIS avec expiration (TTL).
 *
 * Les tracks produites sont des entités locales : elles ne sont jamais
 * rebroadcastées sur le bus UCI (le contrat UCI reste verrouillé à
 * `Mode: ["SIMULATION"]`). Elles sont affichées à côté de la simulation et
 * pilotées par le toggle AIS existant (`metadata.sensor: 'AIS'`).
 *
 * Deux temporalités distinctes :
 *  - la position expire avec `AIS_TTL_MS` (elle seule rend une track visible) ;
 *  - le nom (type 5) est conservé par MMSI dans `staticData` pendant
 *    `STATIC_TTL_MS` et fusionné à chaque position : une trame statique ne crée
 *    ni ne réactive une piste, mais un nom reçu avant toute position est repris
 *    par la première position valide suivante.
 */

import type { Entity } from '../types';
import { EntityType } from '../types';
import type { SurfaceTrack } from './surfaceTracks';
import { parseAisSentence, type AisFix } from './ais';

export const AIS_TTL_MS = 120_000; // un navire expire 120 s sans mise à jour
export const AIS_STATIC_TTL_MS = 24 * 3600_000; // nom conservé 24 h par MMSI

const DEFAULT_SOURCE = 'nmea';

/** Position décodée réellement exploitable (bornes géodésiques incluses). */
export function hasValidPosition(fix: AisFix): boolean {
  const { latitude, longitude } = fix;
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 && latitude <= 90 &&
    longitude >= -180 && longitude <= 180
  );
}

/** Crée (ou met à jour) le `SurfaceTrack` associé à un `AisFix`. */
export function aisFixToTrack(
  fix: AisFix,
  now: number,
  source: string = DEFAULT_SOURCE,
  name?: string,
): SurfaceTrack {
  const valid = hasValidPosition(fix);
  const speed = fix.sog ?? 0;
  const heading = fix.heading ?? 0;
  const resolvedName = name ?? fix.name;
  const metadata: Record<string, string | number> = {
    sensor: 'AIS',
    source,
    mmsi: fix.mmsi,
  };
  if (resolvedName) metadata.name = resolvedName;
  return {
    id: `ais-${fix.mmsi}`,
    type: EntityType.SURFACE_TRACK,
    label: resolvedName ?? String(fix.mmsi),
    trackNumber: fix.mmsi,
    // Jamais atteint depuis ingest (filtre hasValidPosition) : garde-fou exigé
    // par le type Entity.position, non optionnel.
    position: valid ? { lat: fix.latitude as number, lon: fix.longitude as number } : { lat: 0, lon: 0 },
    heading,
    course: fix.cog,
    speed,
    classification: 'neutral',
    received: true,
    speedAvailable: fix.sog !== undefined,
    courseAvailable: fix.cog !== undefined,
    observedAt: new Date(now).toISOString(),
    metadata,
  } as SurfaceTrack;
}

interface StaticShip {
  name: string;
  seenAt: number;
}

/** Magasin des navires AIS vus récemment, indexé par MMSI. */
export class AisTrackStore {
  private tracks = new Map<number, SurfaceTrack>();
  private staticData = new Map<number, StaticShip>();

  /** Ingère un fix (position ou nom de type 5) et met à jour le navire. */
  ingest(fix: AisFix, now: number, source: string = DEFAULT_SOURCE): void {
    if (fix.name) {
      this.staticData.set(fix.mmsi, { name: fix.name, seenAt: now });
    }

    if (!hasValidPosition(fix)) {
      // Les trames sans position exploitable (ex. type 5, position manquante ou
      // coordonnées hors bornes) ne créent jamais de track ici : elles ne font
      // que compléter le nom d'une track déjà présente, sans toucher à son
      // horodatage de position.
      const existing = this.tracks.get(fix.mmsi);
      if (existing && fix.name) {
        existing.metadata = existing.metadata ?? {};
        existing.metadata.name = fix.name;
        existing.label = fix.name;
        // A static report must not change the position source.
      }
      return;
    }

    const ship = this.staticData.get(fix.mmsi);
    const track = aisFixToTrack(fix, now, source, ship?.name);
    this.tracks.set(fix.mmsi, track);
  }

  /** Supprime les pistes dont la DERNIÈRE POSITION date de plus du TTL, puis
   * renvoie les pistes encore actives. Les noms (statiques) sont purgés sur un
   * TTL plus long et indépendant. */
  private prune(now: number): void {
    const cutoff = now - AIS_TTL_MS;
    for (const [mmsi, track] of this.tracks) {
      const ts = track.observedAt ? Date.parse(track.observedAt) : 0;
      if (!Number.isFinite(ts) || ts <= cutoff) this.tracks.delete(mmsi);
    }
    const staticCutoff = now - AIS_STATIC_TTL_MS;
    for (const [mmsi, ship] of this.staticData) {
      if (ship.seenAt <= staticCutoff) this.staticData.delete(mmsi);
    }
  }

  /** Renvoie les navires dont la dernière position date de moins du TTL. */
  active(now: number): SurfaceTrack[] {
    this.prune(now);
    return [...this.tracks.values()];
  }

  size(): number {
    return this.tracks.size;
  }

  staticSize(): number {
    return this.staticData.size;
  }

  clear(): void {
    this.tracks.clear();
    this.staticData.clear();
  }
}

export { parseAisSentence };
