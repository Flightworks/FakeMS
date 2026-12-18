import { describe, expect, it } from 'vitest';
import { FragmentAssembler, decodePayloadBits, nmeaChecksumOk, parseAisSentence } from '../../utils/ais';

// Trame réelle de référence (manuel AIVDM/gpsd, baie de San Francisco) — vérifiée.
const REAL_SF_BAY = '!AIVDM,1,1,,B,15M67FC000G?ufbE`FepT@3n00Sa,0*5C';
const FIRST_TL = '!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B';
const FIFTH_TL = '!AIVDM,1,1,,A,13HOBC@03h0K?:PHaAD72;4d0000,0*65';

// Type 5 multipartite de référence, encodé indépendamment (script hors du
// dépôt) selon l'alphabet texte ITU-R M.1371 : valeurs 0..31 = '@'..'_'
// (@ = 0, padding), 32..63 = ' '..'?'. Nom complet de 20 chars : "SIM CARGO 01"
// + 8 caractères de remplissage '@'. Round-trip vérifié : mmsi 227001001.
// Répartition standard : 56 chars au 1er fragment, 15 au second (id=1).
const REF_T5_PART1 = '!AIVDM,2,1,1,A,53HO2b@00001<To3341<Tn0<58Lv334000000016000004000053mC3k,0*7C';
const REF_T5_PART2 = '!AIVDM,2,2,1,A,P00000000000000,2*45';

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
  it('accepte les fragments multipartites (checksum du 1er fragment)', () => {
    expect(nmeaChecksumOk(REF_T5_PART1)).toBe(true);
    expect(nmeaChecksumOk(REF_T5_PART2)).toBe(true);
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

describe('parseAisSentence — longueur utile des trames', () => {
  it('rejette une position tronquée même à checksum valide (cas de la revue)', () => {
    // La revue souligne qu'une trame peut passer le checksum avec un payload
    // trop court : 7 chars = 42 bits alors qu'un rapport de position en
    // demande 168. Les champs lus après la fin donneraient NaN.
    expect(parseAisSentence('!AIVDM,1,1,,A,13HO2b@,0*33')).toBeNull();
  });
  it('rejette un type 5 tronqué (l’ancienne fixture, 372 < 424 bits utiles)', () => {
    // Ancienne démo : même convention que l'ancien décodeur, mais tronquée :
    // le champ nom s'étend jusqu'au bit 232 et la destination jusqu'au 422.
    expect(parseAisSentence('!AIVDM,1,1,,A,53HO2b@000000000002=Uo1=69Mw005111111100000000@d00000,0*1B')).toBeNull();
  });
});

describe('parseAisSentence — cap et route fond (COG)', () => {
  it('traite COG brut 3600 comme indisponible (pas comme 360°)', () => {
    // COG = 3600 (indisponible) et heading = 511 (indisponible).
    const fix = parseAisSentence('!AIVDM,1,1,,A,13HO2b@01rPK9CPHc6P>4?v00000,0*4F');
    expect(fix).toMatchObject({ type: 1, mmsi: 227001001, latitude: 43.12, longitude: 5.93, sog: 12.2 });
    expect(fix!.cog).toBeUndefined();
    expect(fix!.heading).toBeUndefined();
  });
  it('conserve un COG valide avec un cap indisponible (511)', () => {
    const fix = parseAisSentence('!AIVDM,1,1,,A,13HO2b@01rPK9CPHc6P1i?v00000,0*1D');
    expect(fix!.cog).toBe(45.2);
    expect(fix!.heading).toBeUndefined();
  });
});

describe('parseAisSentence — type 5 (nom du navire)', () => {
  it('assemble un type 5 multipartite et extrait le nom (alphabet ITU-R M.1371)', () => {
    const assembler = new FragmentAssembler();
    expect(assembler.ingest(REF_T5_PART1)).toBeNull(); // 1er fragment seul
    const fix = assembler.ingest(REF_T5_PART2);
    expect(fix).toMatchObject({ type: 5, mmsi: 227001001, name: 'SIM CARGO 01' });
  });
  it('décode les espaces, chiffres et le remplissage @ au bon endroit', () => {
    // "SIM CARGO 01" : espaces (valeur 32), chiffres '0'/'1' (48/49) — le
    // remplissage '@' (valeur 0) ne doit laisser aucune trace.
    const assembler = new FragmentAssembler();
    assembler.ingest(REF_T5_PART1);
    const fix = assembler.ingest(REF_T5_PART2)!;
    expect(fix.name).toBe('SIM CARGO 01');
    expect(fix.name).not.toContain('@');
    expect(fix.name).not.toMatch(/C9=P31B7\?P/); // signature de l'ancien alphabet
  });
});
