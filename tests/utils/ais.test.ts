import { describe, expect, it } from 'vitest';
import { decodePayloadBits, nmeaChecksumOk, parseAisSentence } from '../../utils/ais';

// Trame réelle de référence (manuel AIVDM/gpsd, baie de San Francisco) — vérifiée.
const REAL_SF_BAY = '!AIVDM,1,1,,B,15M67FC000G?ufbE`FepT@3n00Sa,0*5C';
const FIRST_TL = '!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B';
const FIFTH_TL = '!AIVDM,1,1,,A,13HOBC@03h0K?:PHaAD72;4d0000,0*65';

describe('nmeaChecksumOk', () => {
  it('accepte une phrase valide', () => {
    expect(nmeaChecksumOk(REAL_SF_BAY)).toBe(true);
  });
  it('rejette un checksum corrompu', () => {
    const bad = REAL_SF_BAY.slice(0, -2) + '00';
    expect(nmeaChecksumOk(bad)).toBe(false);
  });
  it('rejette une phrase non-NMEA', () => {
    expect(nmeaChecksumOk('garbage')).toBe(false);
  });
});

describe('decodePayloadBits', () => {
  it('décode le payload 6-bit en bits MSB-first', () => {
    const bits = decodePayloadBits('15M67FC000G?ufbE`FepT@3n00Sa');
    expect(bits).not.toBeNull();
    expect(bits!).toHaveLength(28 * 6);
    expect(bits!.slice(0, 6)).toBe('000001'); // type 1
  });
});

describe('parseAisSentence — types 1/2/3', () => {
  it('parse la trame réelle de SF Bay', () => {
    const fix = parseAisSentence(REAL_SF_BAY);
    expect(fix).toMatchObject({
      type: 1, mmsi: 366053209,
      latitude: 37.80211833333333, longitude: -122.34161833333333,
      sog: 0.0, cog: 219.3, heading: 1,
    });
  });
  it('parse la 1re trame synthétique Toulon', () => {
    expect(parseAisSentence(FIRST_TL)).toMatchObject({
      type: 1, mmsi: 227001001, latitude: 43.12, longitude: 5.93,
      sog: 12.2, cog: 45.2, heading: 118,
    });
  });
  it('parse la dernière trame synthétique Toulon', () => {
    expect(parseAisSentence(FIFTH_TL)).toMatchObject({
      type: 1, mmsi: 227005005, latitude: 43.07, longitude: 5.95,
      sog: 24.0, cog: 180.0, heading: 354,
    });
  });
  it('renvoie null pour une phrase inconnue ou invalide', () => {
    expect(parseAisSentence('!AIVDM,1,1,,A,999999,0*00')).toBeNull();
    expect(parseAisSentence('!GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47')).toBeNull();
  });
});

describe('parseAisSentence — type 5 (nom du navire)', () => {
  it('extrait le nom du navire (trame locale Syracuse, Manuel AIVDM)', () => {
    const fix = parseAisSentence('!AIVDM,1,1,,A,53HO2b@00001I400732=Uo1=69Mw0073333333160000000000978t<<<<<<<<<<<<<<<<0,0*02');
    expect(fix).toMatchObject({ type: 5, mmsi: 227001001, name: 'SIM CARGO 01' });
  });
});
