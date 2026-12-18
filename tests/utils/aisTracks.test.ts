import { describe, expect, it } from 'vitest';
import { EntityType } from '../../types';
import { aisFixToTrack, AisTrackStore, AIS_STATIC_TTL_MS, AIS_TTL_MS, hasValidPosition } from '../../utils/aisTracks';
import { FragmentAssembler, parseAisSentence } from '../../utils/ais';

const sfBay = parseAisSentence('!AIVDM,1,1,,B,15M67FC000G?ufbE`FepT@3n00Sa,0*5C')!;
const firstToulon = parseAisSentence('!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B')!;
const cogNoHeading = parseAisSentence('!AIVDM,1,1,,A,13HO2b@01rPK9CPHc6P1i?v00000,0*1D')!;
const noCogNoHeading = parseAisSentence('!AIVDM,1,1,,A,13HO2b@01rPK9CPHc6P>4?v00000,0*4F')!;

// Type 5 multipartite de référence (même trame que tests/utils/ais.test.ts),
// reconstruit à chaque appel : le FragmentAssembler est à usage unique.
const staticRef = () => {
  const a = new FragmentAssembler();
  a.ingest('!AIVDM,2,1,1,A,53HO2b@00001<To3341<Tn0<58Lv334000000016000004000053mC3k,0*7C');
  return a.ingest('!AIVDM,2,2,1,A,P00000000000000,2*45')!;
};
const nameToulon = staticRef();

describe('hasValidPosition', () => {
  it('accepte une vraie position (0, 0)', () => {
    expect(hasValidPosition({ ...sfBay, latitude: 0, longitude: 0 })).toBe(true);
  });
  it('rejette les coordonnées hors bornes et les non-nombres', () => {
    expect(hasValidPosition({ ...sfBay, latitude: 91, longitude: 0 })).toBe(false);
    expect(hasValidPosition({ ...sfBay, latitude: 0, longitude: 181 })).toBe(false);
    expect(hasValidPosition({ ...sfBay, latitude: undefined, longitude: undefined })).toBe(false);
    expect(hasValidPosition({ ...sfBay, latitude: Number.NaN, longitude: 5.93 })).toBe(false);
  });
});

describe('aisFixToTrack', () => {
  it('convertit un fix en SurfaceTrack contrôlée par le toggle AIS', () => {
    const now = 1_700_000_000_000;
    const t = aisFixToTrack(sfBay, now);
    expect(t.id).toBe('ais-366053209');
    expect(t.type).toBe(EntityType.SURFACE_TRACK);
    expect(t.label).toBe('366053209');
    expect(t.trackNumber).toBe(366053209);
    expect(t.position).toEqual({ lat: 37.80211833333333, lon: -122.34161833333333 });
    expect(t.heading).toBe(1);
    expect(t.speed).toBe(0);
    expect(t.classification).toBe('neutral');
    expect(t.received).toBe(true);
    expect(t.metadata).toMatchObject({ sensor: 'AIS', source: 'nmea', mmsi: 366053209 });
    expect(t.speedAvailable).toBe(true);
    expect(t.courseAvailable).toBe(true);
  });

  it('marque les champs indisponibles comme indisponibles', () => {
    const fix = parseAisSentence('!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B')!;
    fix.sog = undefined;
    fix.cog = undefined;
    fix.heading = undefined;
    const t = aisFixToTrack(fix, Date.now());
    expect(t.speedAvailable).toBe(false);
    expect(t.courseAvailable).toBe(false);
    expect(t.heading).toBe(0);
    expect(t.speed).toBe(0);
  });

  it('alimente le vecteur avec la route fond (COG), le cap restant séparé', () => {
    const t = aisFixToTrack(cogNoHeading, 0);
    expect(t.course).toBe(45.2); // COG -> vecteur
    expect(t.courseAvailable).toBe(true);
    expect(t.heading).toBe(0); // cap indisponible (511)

    const t2 = aisFixToTrack(noCogNoHeading, 0);
    expect(t2.course).toBeUndefined();
    expect(t2.courseAvailable).toBe(false);
    expect(t2.heading).toBe(0);
  });
});

describe('AisTrackStore', () => {
  it('consolide les données statiques par MMSI : type 5 après position', () => {
    const store = new AisTrackStore();
    store.ingest(firstToulon, 1_000);
    expect(store.active(1_000)[0].label).toBe('227001001');
    store.ingest(nameToulon, 2_000);
    expect(store.active(2_000)[0].label).toBe('SIM CARGO 01');
    // La position suivante doit conserver le nom au lieu de le perdre.
    store.ingest(firstToulon, 3_000);
    const active = store.active(3_000);
    expect(active).toHaveLength(1);
    expect(active[0]!.label).toBe('SIM CARGO 01');
    expect(active[0]!.metadata.name).toBe('SIM CARGO 01');
    // Le nom (type 5) a été reçu à t=2 000 : il ne doit pas avoir fait bouger
    // l'horodatage de la position d'origine.
    expect(new Date(active[0]!.observedAt!).getTime()).toBe(3_000);
  });

  it('reprend le nom reçu avant toute position (ordre inverse)', () => {
    const store = new AisTrackStore();
    store.ingest(nameToulon, 0);
    expect(store.active(0)).toHaveLength(0); // pas de track sans position
    store.ingest(firstToulon, 1_000);
    const active = store.active(1_000);
    expect(active).toHaveLength(1);
    expect(active[0].label).toBe('SIM CARGO 01');
    expect(active[0].metadata.name).toBe('SIM CARGO 01');
  });

  it('expire les navires silencieux après le TTL', () => {
    const store = new AisTrackStore();
    store.ingest(firstToulon, 0);
    expect(store.active(0)).toHaveLength(1);
    expect(store.active(AIS_TTL_MS - 1)).toHaveLength(1);
    expect(store.active(AIS_TTL_MS)).toHaveLength(0);
  });

  it('reçoit une position et repousse l’expiration', () => {
    const store = new AisTrackStore();
    store.ingest(firstToulon, 0);
    store.ingest(firstToulon, AIS_TTL_MS - 10);
    expect(store.active(AIS_TTL_MS)).toHaveLength(1);
  });

  it('n’a pas de réactivation par un type 5 (le nom ne rafraîchit pas la position)', () => {
    const store = new AisTrackStore();
    store.ingest(firstToulon, 0);
    // TTL position écoulé, un type 5 arrive : il ne doit PAS ressusciter la
    // piste (le nom est mémorisé, l'horodatage de position inchangé).
    store.ingest(nameToulon, AIS_TTL_MS + 10);
    expect(store.active(AIS_TTL_MS + 10)).toHaveLength(0);
    // Une nouvelle position fait réapparaître la piste, avec son nom.
    store.ingest(firstToulon, AIS_TTL_MS + 10);
    expect(store.active(AIS_TTL_MS + 10)).toHaveLength(1);
    expect(store.active(AIS_TTL_MS + 10)[0]!.label).toBe('SIM CARGO 01');
  });

  it('ignore les fixes sans position exploitable', () => {
    const store = new AisTrackStore();
    const noPos = { ...sfBay, latitude: undefined, longitude: undefined };
    store.ingest(noPos, 0);
    expect(store.active(0)).toHaveLength(0);
    const tooFar = { ...sfBay, latitude: 91, longitude: 0 };
    store.ingest(tooFar, 0);
    expect(store.active(0)).toHaveLength(0);
  });

  it('purge le stockage quand les positions expirent (plusieurs MMSI en lots)', () => {
    const store = new AisTrackStore();
    const lots = [firstToulon, sfBay, cogNoHeading];
    lots.forEach((fix, i) => store.ingest({ ...fix, mmsi: fix.mmsi + i * 1000 }, 0));
    expect(store.size()).toBe(3);
    expect(store.active(AIS_TTL_MS)).toHaveLength(0);
    expect(store.size()).toBe(0); // l'entrée expirée est supprimée, pas seulement cachée
  });

  it('borne séparément le cache des noms (TTL long et indépendant)', () => {
    const store = new AisTrackStore();
    store.ingest(nameToulon, 0);
    // Après expiration des positions, le nom est conservé pour le MMSI...
    store.ingest(firstToulon, 1);
    store.active(AIS_TTL_MS + 1);
    expect(store.staticSize()).toBe(1);
    // ... mais pas au-delà de son propre TTL.
    store.active(AIS_STATIC_TTL_MS + 1);
    expect(store.staticSize()).toBe(0);
    // Un nom reçu après purge n'est pas recollé indéfiniment : nouvel ingest OK.
    store.ingest({ ...nameToulon }, AIS_STATIC_TTL_MS + 2);
    store.ingest(firstToulon, AIS_STATIC_TTL_MS + 2);
    expect(store.active(AIS_STATIC_TTL_MS + 2)[0]!.label).toBe('SIM CARGO 01');
  });
});
