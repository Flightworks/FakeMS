import { describe, expect, it } from 'vitest';
import { EntityType } from '../../types';
import { aisFixToTrack, AisTrackStore, AIS_TTL_MS } from '../../utils/aisTracks';
import { parseAisSentence } from '../../utils/ais';

const sfBay = parseAisSentence('!AIVDM,1,1,,B,15M67FC000G?ufbE`FepT@3n00Sa,0*5C')!;
const firstToulon = parseAisSentence('!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B')!;
const nameToulon = parseAisSentence('!AIVDM,1,1,,A,53HO2b@00001I400732=Uo1=69Mw0073333333160000000000978t<<<<<<<<<<<<<<<<0,0*02')!;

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
});

describe('AisTrackStore', () => {
  it('upsert par MMSI et fusionne le nom du type 5', () => {
    const store = new AisTrackStore();
    store.ingest(firstToulon, 1_000);
    store.ingest(nameToulon, 1_000);
    const active = store.active(1_000);
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe('ais-227001001');
    expect(active[0].metadata.name).toBe('SIM CARGO 01');
    expect(active[0].label).toBe('SIM CARGO 01');
  });

  it('expirre les navires silencieux après le TTL', () => {
    const store = new AisTrackStore();
    store.ingest(firstToulon, 0);
    expect(store.active(0)).toHaveLength(1);
    expect(store.active(AIS_TTL_MS - 1)).toHaveLength(1);
    expect(store.active(AIS_TTL_MS)).toHaveLength(0);
    expect(store.active(Date.now())).toHaveLength(0);
  });

  it('reçoit un rafraîchissement et repousse l\'expiration', () => {
    const store = new AisTrackStore();
    store.ingest(firstToulon, 0);
    store.ingest(firstToulon, AIS_TTL_MS - 10);
    expect(store.active(AIS_TTL_MS)).toHaveLength(1);
  });

  it('ignore les fixes sans position', () => {
    const store = new AisTrackStore();
    const noPos = { ...sfBay, latitude: undefined, longitude: undefined };
    store.ingest(noPos, 0);
    expect(store.active(0)).toHaveLength(0);
  });
});
