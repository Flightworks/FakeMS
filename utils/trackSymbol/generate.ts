import type { TrackSymbolAmplifier, TrackSymbolFrame, TrackSymbolInput, TrackSymbolModel, TrackSymbolSelection, TrackSymbolVector } from './model';
import { fakeMsTrackSymbolPolicy, type TrackSymbolPolicy } from './policy';

type DomainName = 'Air' | 'Surface' | 'Ground';

const blocking = new Set([
  'environment-unrecognized',
  'domain-unrecognized',
  'type-unrecognized',
  'type-not-a-track',
  'characteristics-disagree',
]);

function note(list: string[], code: string) {
  if (!list.includes(code)) list.push(code);
}

function blank(value: string | undefined): value is undefined {
  return value === undefined || value === '';
}

/** Distance from the center to the edge of a rectangle along a true-heading ray. */
function edgeDistance(angle: number, halfWidth: number, halfHeight: number) {
  const east = Math.abs(Math.sin(angle));
  const north = Math.abs(Math.cos(angle));
  const limitEast = east === 0 ? Number.POSITIVE_INFINITY : halfWidth / east;
  const limitNorth = north === 0 ? Number.POSITIVE_INFINITY : halfHeight / north;
  return Math.min(limitEast, limitNorth);
}

function readSpeed(input: TrackSymbolInput): 'ok' | 'zero' | 'unavailable' | 'invalid' {
  if (input.speedAvailable === false) return 'unavailable';
  if (input.speedKt === undefined) return input.speedAvailable === true ? 'invalid' : 'unavailable';
  if (!Number.isFinite(input.speedKt) || input.speedKt < 0) return 'invalid';
  if (input.speedKt === 0) return 'zero';
  return 'ok';
}

function readCourse(input: TrackSymbolInput): 'ok' | 'unavailable' | 'invalid' {
  if (input.courseAvailable === false) return 'unavailable';
  if (input.courseDeg === undefined) return input.courseAvailable === true ? 'invalid' : 'unavailable';
  if (!Number.isFinite(input.courseDeg)) return 'invalid';
  return 'ok';
}

function domainVotes(input: TrackSymbolInput, policy: TrackSymbolPolicy, omissions: string[]): DomainName | undefined {
  const votes: DomainName[] = [];
  if (!blank(input.environment)) {
    const agreed = policy.environmentDomain[input.environment];
    if (!agreed) note(omissions, 'environment-unrecognized');
    else votes.push(agreed);
  }
  if (!blank(input.domain)) {
    if (!policy.domains.includes(input.domain)) note(omissions, 'domain-unrecognized');
    else votes.push(input.domain as DomainName);
  }
  if (!blank(input.plotKind)) {
    if (policy.notTrackKinds.includes(input.plotKind)) note(omissions, 'type-not-a-track');
    else if (policy.unverifiedTrackKinds.includes(input.plotKind)) note(omissions, 'type-unrecognized');
    else if (policy.trackKinds[input.plotKind]) votes.push(policy.trackKinds[input.plotKind]);
    else note(omissions, 'type-unrecognized');
  }
  const unique = [...new Set(votes)];
  if (unique.length > 1) note(omissions, 'characteristics-disagree');
  return unique.length === 1 ? unique[0] : undefined;
}

function frameKind(vote: DomainName | undefined, sensor: string | undefined, omissions: string[], policy: TrackSymbolPolicy): TrackSymbolFrame['kind'] {
  if (omissions.some(code => blocking.has(code))) return 'unrecognized';
  if (sensor === policy.radarSensor) return 'diamond';
  if (vote === 'Air') return 'air';
  if (vote === 'Ground') return 'ground';
  return 'square';
}

/**
 * Compose one track symbol from characteristics and a presentation policy.
 * Absent, unrecognized and invalid values are recorded on `omissions` and are not drawn as a known contact.
 */
export function generateTrackSymbol(input: TrackSymbolInput, policy: TrackSymbolPolicy = fakeMsTrackSymbolPolicy): TrackSymbolModel {
  const omissions: string[] = [];
  const vote = domainVotes(input, policy, omissions);
  let sensor = blank(input.sensor) ? undefined : input.sensor;
  if (sensor && sensor !== policy.radarSensor && !policy.plainSensors.includes(sensor)) {
    note(omissions, 'sensor-unrecognized');
    sensor = undefined;
  }

  const kind = frameKind(vote, sensor, omissions, policy);
  const identity = blank(input.identification) ? undefined : policy.identifications[input.identification];
  if (blank(input.identification)) note(omissions, 'identification-unavailable');
  else if (!identity) note(omissions, 'identification-unrecognized');
  const color = identity?.color ?? policy.unavailableColor;
  const code = identity?.code ?? '?';

  let dash: string | undefined;
  if (!blank(input.entityStatus)) {
    if (input.entityStatus === policy.droppedStatus) {
      note(omissions, 'dropped');
      dash = policy.droppedDash;
    } else if (input.entityStatus !== policy.confirmedStatus) {
      note(omissions, 'status-unrecognized');
      dash = policy.statusDash;
    }
  }
  if (kind === 'unrecognized') dash = policy.unrecognizedDash;

  const frame: TrackSymbolFrame = {
    kind, color, fill: policy.fill, strokeWidth: policy.strokeWidth, dash,
  };
  if (kind === 'air' || kind === 'unrecognized') frame.circle = { cx: policy.center, cy: policy.center, r: policy.airRadius };
  else if (kind === 'ground') frame.rect = { ...policy.ground };
  else frame.square = { ...policy.square, rotateDeg: kind === 'diamond' ? 45 : 0 };

  const speed = readSpeed(input);
  const course = readCourse(input);
  if (speed === 'unavailable') note(omissions, 'speed-unavailable');
  if (speed === 'invalid') note(omissions, 'speed-invalid');
  if (speed === 'zero') note(omissions, 'zero-speed');
  if (course === 'unavailable') note(omissions, 'course-unavailable');
  if (course === 'invalid') note(omissions, 'course-invalid');
  if (input.showVector === false) note(omissions, 'vector-hidden');
  const live = !omissions.includes('dropped') && !omissions.includes('status-unrecognized');
  let vector: TrackSymbolVector | null = null;
  let rotation = input.mapRotationDeg ?? 0;
  if (!Number.isFinite(rotation)) {
    note(omissions, 'rotation-invalid');
    rotation = 0;
  }
  if (input.showVector !== false && speed === 'ok' && course === 'ok' && live) {
    const uncapped = input.speedKt! * policy.vectorPxPerKnot;
    const lengthPx = Math.min(uncapped, policy.vectorMaxPx);
    if (uncapped > policy.vectorMaxPx) note(omissions, 'vector-capped');
    const angle = ((input.courseDeg ?? 0) + rotation) * Math.PI / 180;
    const radius = kind === 'air' || kind === 'unrecognized'
      ? policy.airRadius
      : kind === 'ground'
        ? edgeDistance(angle, policy.ground.width / 2, policy.ground.height / 2)
        : edgeDistance(angle, policy.square.width / 2, policy.square.height / 2);
    const x1 = policy.center + Math.sin(angle) * radius;
    const y1 = policy.center - Math.cos(angle) * radius;
    vector = {
      x1, y1,
      x2: x1 + Math.sin(angle) * lengthPx,
      y2: y1 - Math.cos(angle) * lengthPx,
      lengthPx,
    };
  }

  const knownDetail = input.detail === undefined || input.detail === 'full' || input.detail === 'number' || input.detail === 'symbol';
  let detail = knownDetail ? (input.detail ?? 'full') : 'symbol';
  if (!knownDetail) note(omissions, 'detail-unrecognized');
  if (!input.selected && input.viewportWidthPx !== undefined && Number.isFinite(input.viewportWidthPx)
    && input.viewportWidthPx < policy.narrowViewportPx && detail === 'full') {
    detail = 'number';
    note(omissions, 'narrow-viewport');
  }

  const numberOk = typeof input.trackNumber === 'number' && Number.isInteger(input.trackNumber) && input.trackNumber >= 0 && input.trackNumber <= 9999;
  if (!numberOk) note(omissions, 'track-number-unavailable');
  const prefix = input.received ? 'RX ' : '';
  const identityText = numberOk ? `${input.trackNumber} ${prefix}${code}` : `${prefix}${code}`.trim();
  const amplifiers: TrackSymbolAmplifier[] = [];
  if (detail !== 'symbol') amplifiers.push({ id: 'identity', text: identityText, ...policy.identityLabel });
  if (detail === 'full' && (speed === 'ok' || speed === 'zero')) {
    amplifiers.push({ id: 'speed', text: `${input.speedKt} kt`, ...policy.speedLabel });
  }

  if (input.environmentConfidence !== undefined) {
    const confidence = input.environmentConfidence;
    note(omissions, Number.isFinite(confidence) && confidence >= 0 && confidence <= 100 ? 'confidence-not-displayed' : 'confidence-invalid');
  }
  if (!blank(input.label)) note(omissions, 'label-not-displayed');

  let selection: TrackSymbolSelection | null = null;
  if (input.selected === true) {
    if (kind === 'air' || kind === 'unrecognized') selection = { shape: 'circle', cx: policy.center, cy: policy.center, r: policy.selectionAirRadius };
    else if (kind === 'ground') selection = { shape: 'ground', ...policy.selectionGround };
    else selection = { shape: 'square', ...policy.selectionSquare };
  }

  const place = kind === 'diamond' ? 'radar' : kind === 'air' ? 'air' : kind === 'ground' ? 'ground' : kind === 'unrecognized' ? 'unrecognized' : 'surface';
  const origin = input.received ? 'Received synthetic' : 'Simulated';
  const idWord = identity ? input.identification!.toLowerCase() : 'identification unavailable';
  const speedWords = speed === 'ok' || speed === 'zero' ? `${input.speedKt} knots` : 'speed unavailable';
  const numberWords = numberOk ? String(input.trackNumber) : 'without a track number';
  const extras: string[] = [];
  if (omissions.includes('dropped')) extras.push('dropped');
  if (omissions.includes('status-unrecognized')) extras.push('status unrecognized');
  if (speed === 'ok' && (course === 'unavailable' || course === 'invalid')) extras.push('course unavailable');
  if (omissions.includes('environment-unrecognized')) extras.push('unrecognized environment');
  if (omissions.includes('characteristics-disagree')) extras.push('characteristics disagree');
  if (omissions.includes('domain-unrecognized')) extras.push('unrecognized domain');
  if (omissions.includes('type-unrecognized')) extras.push('unrecognized type');
  if (omissions.includes('type-not-a-track')) extras.push('not a track type');
  const ariaLabel = `${origin} ${place} track ${numberWords}, ${idWord}, ${speedWords}${extras.length ? `, ${extras.join(', ')}` : ''}`;

  return { frame, selection, vector, amplifiers, ariaLabel, screenRotationDeg: -rotation, omissions };
}
