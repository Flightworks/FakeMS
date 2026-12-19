/**
 * AIS NMEA parser (ITU-R M.1371, sentence types 1/2/3 position and type 5 static data).
 *
 * Pure, dependency-free, no clock and no I/O: it turns one NMEA sentence into a
 * plain object (or null). FakeMS decodes local `.nmea` files and every « !AIVDM »
 * sentence carried by a live AIS stream (e.g. Open Waters) through this single
 * parser, so there is exactly one source of truth for decoding.
 */

const LAT_SCALE = 600000;
const LON_SCALE = 600000;

export type AisFix = {
  type: number;
  mmsi: number;
  latitude?: number;
  longitude?: number;
  sog?: number; // knots
  cog?: number; // degrees 0..360 (360 = unavailable)
  heading?: number; // degrees 0..359
  name?: string; // type 5, trimmed
};

/**
 * ITU-R M.1371 six-bit alphabet for TEXT fields (ship name, destination, …):
 * values 0..31 are ASCII 64..95 ('@'..'_', with '@' = 0 used as padding), values
 * 32..63 are ASCII 32..63 (' '..'?', space = 32). This is the table in
 * Recommendation ITU-R M.1371 (text encoding), distinct from the payload
 * character set ('0'..'W', '`'..'w' handled by `bits6Value`).
 */
function textChar(value: number): string {
  if (value < 0 || value > 63) return '';
  return String.fromCharCode(value < 32 ? value + 64 : value);
}

/** Decode one 6-bit payload character (wire armour) to its integer value, or -1
 * if outside the ITU-R M.1371 set. '0'..'W' (ASCII 48..87) encode values 0..39;
 * the reserved block 88..95 is skipped; '`'..'w' (ASCII 96..119) encode 40..63. */
function bits6Value(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code >= 48 && code <= 87) return code - 48; // '0'..'W' -> 0..39
  if (code >= 96 && code <= 119) return code - 56; // '`'..'w' -> 40..63
  return -1;
}

/** Expand a 6-bit payload into a string of '0'/'1' (MSB-first), or null on a bad char. */
export function decodePayloadBits(payload: string): string | null {
  let out = '';
  for (const ch of payload) {
    const value = bits6Value(ch);
    if (value < 0) return null;
    out += value.toString(2).padStart(6, '0');
  }
  return out;
}

function takeAsInt(bits: string, start: number, length: number): number {
  return Number.parseInt(bits.slice(start, start + length), 2);
}

const NEG28 = 2 ** 28; // longitude field is 28 bits
const NEG27 = 2 ** 27; // latitude field is 27 bits
const SIGN_LAT = 2 ** 26; // sign bit of the 27-bit latitude field
const SIGN_LON = 2 ** 27; // sign bit of the 28-bit longitude field

/** Validate the NMEA XOR checksum of a sentence like `..data*HH` (optional <CR><LF>). */
export function nmeaChecksumOk(sentence: string): boolean {
  const star = sentence.lastIndexOf('*');
  if (star !== sentence.length - 3 || sentence.length>256) return false;
  const body = sentence.slice(1, star); // after '!'
  const given = sentence.slice(star + 1, star + 3);
  if (!/^[0-9A-Fa-f]{2}$/.test(given)) return false;
  let xor = 0;
  for (const ch of body) xor ^= ch.charCodeAt(0);
  return xor.toString(16).toUpperCase().padStart(2, '0') === given.toUpperCase();
}

export function parseAisSentence(sentence: string): AisFix | null {
  const trimmed = sentence.trim();
  if (!nmeaChecksumOk(trimmed)) return null;
  const fields = trimmed.split(',');
  const talkerKind = fields[0]; // VDM received reports, VDO own-vessel reports
  if (talkerKind !== '!AIVDM' && talkerKind !== '!AIVDO') return null;
  if (fields[1] !== '1' || fields[2] !== '1') return null; // multi-part: FragmentAssembler
  const payload = fields[5];
  if (!payload || fields.length!==7) return null;
  const bits = decodePayloadBits(payload);
  if (!bits) return null;

  const type = takeAsInt(bits, 0, 6);
  if (type === 1 || type === 2 || type === 3) {
    // --- Position report ---
    // A position report is 168 useful bits. A shorter payload (truncated or
    // garbage sentence with a valid checksum) must not reach the store: field
    // extraction would read past the end and yield NaN / wrong values.
    if (bits.length < 168) return null;
    const mmsi = takeAsInt(bits, 8, 30);
    const sogRaw = takeAsInt(bits, 50, 10);
    const lonRaw = takeAsInt(bits, 61, 28);
    const latRaw = takeAsInt(bits, 89, 27);
    const cogRaw = takeAsInt(bits, 116, 12);
    const hdgRaw = takeAsInt(bits, 128, 9);
    if (!mmsi || mmsi>999999999) return null;
    const missingLat = latRaw === 91 * LAT_SCALE;
    const missingLon = lonRaw === 181 * LON_SCALE;
    const latitude = missingLat ? undefined : (latRaw >= SIGN_LAT ? latRaw - NEG27 : latRaw) / LAT_SCALE;
    const longitude = missingLon ? undefined : (lonRaw >= SIGN_LON ? lonRaw - NEG28 : lonRaw) / LON_SCALE;
    // Geodetic bounds: a decoded pair outside them is garbage. A genuine
    // position at (0, 0) stays valid (Number.isFinite and the bounds allow it).
    const latOk = latitude === undefined || (Number.isFinite(latitude) && latitude >= -90 && latitude <= 90);
    const lonOk = longitude === undefined || (Number.isFinite(longitude) && longitude >= -180 && longitude <= 180);
    if (!latOk || !lonOk) return null;
    return {
      type,
      mmsi,
      latitude,
      longitude,
      sog: sogRaw >= 1023 ? undefined : sogRaw / 10,
      cog: cogRaw === 3600 ? undefined : cogRaw / 10,
      heading: hdgRaw === 511 ? undefined : hdgRaw,
    };
  }

  if (type === 5) {
    // --- Static data (single-part; multi-part handled upstream) ---
    // A static report is 424 useful bits: the ship name field ends at bit 232
    // and the destination at bit 422. Truncated fields would decode garbage.
    if (bits.length < 424) return null;
    const mmsi = takeAsInt(bits, 8, 30);
    const chars: string[] = [];
    for (let i = 0; i < 20; i++) {
      chars.push(textChar(takeAsInt(bits, 112 + i * 6, 6)));
    }
    const name = chars.join('').replace(/@+$/, '').trim();
    return { type, mmsi, name: name || undefined };
  }

  return null;
}

/** Compute the NMEA XOR checksum of a line's body (the part after '!' and before '*'). */
export function nmeaChecksumCompute(body: string): string {
  let xor = 0;
  for (const ch of body) xor ^= ch.charCodeAt(0);
  return xor.toString(16).toUpperCase().padStart(2, '0');
}

interface MultiPartSession {
  parts: Map<number, string>;
  channel: string;
  expected: number;
  type: number;
  mmsi: number;
}

/** Reassemble fragmented AIVDM messages (types split across 2-3 sentences).
 *
 * Each fragment carries its own valid checksum; once every part is present the
 * payloads are concatenated, a fresh checksum is computed on the rebuilt
 * sentence, and the result is parsed like a single-part sentence.
 */
export class FragmentAssembler {
  private pending = new Map<string, MultiPartSession>();

  /** Ingest one NMEA sentence. Returns null until the message is complete. */
  ingest(line: string): AisFix | null {
    const trimmed = line.trim();
    if (!trimmed.startsWith('!AIVDM') && !trimmed.startsWith('!AIVDO')) return null;
    if (!nmeaChecksumOk(trimmed)) return null;

    const fields = trimmed.split(',');
    const count = Number.parseInt(fields[1], 10);
    const partNum = Number.parseInt(fields[2], 10);

    // Single-part sentence: complete immediately.
    if (count === 1) return parseAisSentence(trimmed);

    // Session key: channel + multi-part id (fields[3]) uniquely identifies the
    // fragmented message across its parts; type/MMSI live only in part 1's
    // payload so they cannot be used as a key here.
    const id = Number.parseInt(fields[3], 10);
    const channel = fields[4];
    const payload = fields[5];
    if (!Number.isFinite(count) || !Number.isFinite(partNum) || partNum < 1 || partNum > count)
      return null;
    if (!Number.isFinite(id) || id<0 || id>9 || count>9 || !payload || fields.length!==7 || !/^[AB12]?$/.test(channel)) return null;

    const key = `${channel}|${count}|${id}`;

    let session = this.pending.get(key);
    if (!session) {
      session = { parts: new Map(), channel, expected: count, type: -1, mmsi: -1 };
      this.pending.set(key, session);
    } else if (session.expected !== count || session.channel !== channel) {
      return null;
    }
    session.parts.set(partNum, payload);
    if (session.parts.size < session.expected) return null;

    let rebuilt = '';
    for (let i = 1; i <= session.expected; i++) rebuilt += session.parts.get(i)!;
    this.pending.delete(key);

    const rebuiltLine = `!AIVDM,1,1,,A,${rebuilt},0*${nmeaChecksumCompute(`AIVDM,1,1,,A,${rebuilt},0`)}`;
    return parseAisSentence(rebuiltLine);
  }
}
