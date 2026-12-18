import type { Map as LeafletMap } from 'leaflet';
import {
  geographicDisplayPosition, surfaceDisplayMotion, UCI_GEOGRAPHIC_SCHEMA_VERSION, type UciSurfaceTrackMessage,
} from '@flightworks/sigma-contracts/uci-geographic';
import {
  createGeographicExchange, createLocalGeographicLink, SURFACE_TRACK_TOPIC,
} from '@flightworks/sigma-interop/geographic-exchange';
import { EntityType, type Entity, type Position } from '../types';
import { fakeMsSystemId } from './geographicIdentity';
import { mapPositionAtClientPoint } from './mapPosition';

export type SurfaceClassification = 'friend' | 'neutral' | 'hostile' | 'suspect' | 'unknown';

export interface SurfaceTrack extends Entity {
  type: EntityType.SURFACE_TRACK;
  trackNumber: number;
  classification: SurfaceClassification;
  heading: number;
  /** Course over ground (AIS COG), when known — drives the speed vector. The
   * ship's true heading stays in `heading`; they can disagree (drift, turn). */
  course?: number;
  speed: number;
  observedAt?: string;
  received?: true;
  speedAvailable?: boolean;
  courseAvailable?: boolean;
  /** UCI `Identity.Environment` value when the message carried one agreed value. Presentation only. */
  environment?: string;
  /** UCI `EntityStatus` as published. Presentation only. */
  entityStatus?: string;
}

export function isSurfaceTrack(entity: Entity): entity is SurfaceTrack {
  return entity.type === EntityType.SURFACE_TRACK;
}

/**
 * Screen-space speed vector. 1.5 CSS px per knot keeps a 28 kt vector at 42 px,
 * inside a phone-width map. The suggested 1 cm per 10 kt is about 106 CSS px
 * at 28 kt on the 96 px/in reference scale and clips that same view.
 * Length is not a geographic prediction horizon.
 */
export const VECTOR_PIXELS_PER_KNOT = 1.5;

/** Center-to-center gap that still fits track number and speed beside a 48 px marker. */
export const FULL_LABEL_SEPARATION_PX = 88;
/** Below this gap only the track number is kept. Closer than the number gap, the square stands alone. */
export const NUMBER_LABEL_SEPARATION_PX = 52;

export type AmplifierVisibility = 'full' | 'number' | 'symbol';

export function amplifierVisibility(
  index: number,
  points: readonly { x: number; y: number }[],
  selected = false,
): AmplifierVisibility {
  if (selected) return 'full';
  const here = points[index];
  if (!here) return 'full';
  let nearest = Number.POSITIVE_INFINITY;
  for (let other = 0; other < points.length; other += 1) {
    if (other === index) continue;
    nearest = Math.min(nearest, Math.hypot(points[other].x - here.x, points[other].y - here.y));
  }
  if (nearest >= FULL_LABEL_SEPARATION_PX) return 'full';
  if (nearest >= NUMBER_LABEL_SEPARATION_PX) return 'number';
  return 'symbol';
}

// The display places these fictional contacts in the current view when AIS is enabled.
export const SYNTHETIC_SURFACE_TRACKS: SurfaceTrack[] = [
  { id: 'surface-201', type: EntityType.SURFACE_TRACK, label: 'SIM 201', trackNumber: 201, classification: 'neutral', position: { lat: 34.28, lon: -118.51 }, heading: 25, speed: 12 },
  { id: 'surface-202', type: EntityType.SURFACE_TRACK, label: 'SIM 202', trackNumber: 202, classification: 'hostile', position: { lat: 34.28, lon: -117.98 }, heading: 105, speed: 20 },
  { id: 'surface-203', type: EntityType.SURFACE_TRACK, label: 'SIM 203', trackNumber: 203, classification: 'suspect', position: { lat: 33.83, lon: -118.53 }, heading: 260, speed: 28 },
  { id: 'surface-204', type: EntityType.SURFACE_TRACK, label: 'SIM 204', trackNumber: 204, classification: 'unknown', position: { lat: 33.83, lon: -117.97 }, heading: 0, speed: 0 },
];

const DENSE_CLASSES: SurfaceClassification[] = ['neutral', 'hostile', 'suspect', 'unknown'];

/** Extra fictional contacts for the density check. The layout parks the last three in a tight cluster. */
export const DENSE_SURFACE_TRACKS: SurfaceTrack[] = Array.from({ length: 8 }, (_, index) => {
  const trackNumber = 301 + index;
  const clustered = index >= 5;
  return {
    id: `surface-${trackNumber}`,
    type: EntityType.SURFACE_TRACK,
    label: `SIM ${trackNumber}`,
    trackNumber,
    classification: DENSE_CLASSES[index % DENSE_CLASSES.length],
    position: { lat: 34.05, lon: -118.24 },
    heading: (40 + index * 35) % 360,
    speed: clustered ? 0 : 6 + index * 2,
  };
});

const fixtureProducerId = '31faed44-a425-4cfd-999c-b679cef482f7';
const radiansPerDegree = Math.PI / 180;
const metresPerSecondPerKnot = 1852 / 3600;

export function createSurfaceFixtureMessage(track: SurfaceTrack, timestamp: string): UciSurfaceTrackMessage {
  if (!Number.isFinite(track.speed) || track.speed < 0
    || !Number.isFinite(track.heading) || track.heading < 0 || track.heading >= 360) {
    throw new TypeError('Invalid synthetic surface motion');
  }
  const course = track.heading * radiansPerDegree;
  const speed = track.speed * metresPerSecondPerKnot;
  const longitude = track.position.lon === 180 ? -180 : track.position.lon;
  return {
    Entity: {
      SecurityInformation: { Classification: 'U', OwnerProducer: [{ GovernmentIdentifier: 'FGI' }] },
      MessageHeader: {
        SystemID: { UUID: fixtureProducerId }, Timestamp: timestamp,
        SchemaVersion: UCI_GEOGRAPHIC_SCHEMA_VERSION, Mode: 'SIMULATION',
      },
      ObjectState: 'NEW',
      MessageData: {
        EntityID: {
          UUID: `8c3a841c-38e4-49e1-9b63-${track.trackNumber.toString(16).padStart(12, '0')}`,
          DescriptiveLabel: track.label,
        },
        CreationTimestamp: { DateTime: timestamp },
        Source: { SystemID: { UUID: fixtureProducerId }, SourceType: 'INTERNALLY_DERIVED' },
        EntityStatus: 'CONFIRMED',
        Identity: {
          Environment: [{ Environment: 'SEA_SURFACE', Confidence: 100 }],
          IdentityTimestamp: timestamp,
        },
        Kinematics: {
          KinematicsTimeStamp: timestamp,
          Position: { FixedPositionType: { FixedPoint: {
            Latitude: track.position.lat * radiansPerDegree, Longitude: longitude * radiansPerDegree, Timestamp: timestamp,
          } } },
          Velocity: { NorthSpeed: speed * Math.cos(course), EastSpeed: speed * Math.sin(course), Timestamp: timestamp },
        },
      },
    },
  };
}

function surfaceTrackDisplay({ Entity }: UciSurfaceTrackMessage) {
  const { EntityID, Kinematics, Identity, EntityStatus } = Entity.MessageData;
  const { speedKt, courseDeg } = surfaceDisplayMotion(Kinematics.Velocity);
  const speed = Math.round((speedKt ?? NaN) * 10) / 10;
  const speedAvailable = Number.isFinite(speed);
  const environments = Identity.Environment.map(item => item.Environment);
  const environment = environments.every(value => value === environments[0]) ? environments[0] : environments.join('+');
  return {
    label: EntityID.DescriptiveLabel ?? EntityID.UUID,
    position: geographicDisplayPosition(Kinematics.Position.FixedPositionType.FixedPoint),
    heading: courseDeg ?? 0,
    speed: speedAvailable ? speed : 0,
    observedAt: Kinematics.KinematicsTimeStamp,
    speedAvailable,
    courseAvailable: courseDeg !== undefined,
    environment,
    entityStatus: EntityStatus,
  };
}

export function receivedSurfaceTrack(message: UciSurfaceTrackMessage): SurfaceTrack {
  const { MessageHeader, MessageData } = message.Entity;
  const uuid = MessageData.EntityID.UUID.toLowerCase();
  return {
    ...surfaceTrackDisplay(message),
    id: `rx-surface-${MessageHeader.SystemID.UUID.toLowerCase()}-${uuid}`,
    type: EntityType.SURFACE_TRACK,
    trackNumber: parseInt(uuid.slice(-4), 16) % 10000,
    classification: 'unknown',
    received: true,
  };
}

/** Boundary between the local fictional fixture producer and the simulation state. */
export function ingestSurfaceFixtures(fixtures: readonly SurfaceTrack[], observedAt: string): SurfaceTrack[] {
  const link = createLocalGeographicLink();
  const producer = createGeographicExchange(link, { systemId: fixtureProducerId, acceptSource: () => false });
  const receiver = createGeographicExchange(link, {
    systemId: fakeMsSystemId, acceptSource: source => source === fixtureProducerId,
  });
  const displayById = new Map<string, SurfaceTrack>();
  try {
    for (const track of fixtures) {
      const message = createSurfaceFixtureMessage(track, observedAt);
      displayById.set(message.Entity.MessageData.EntityID.UUID, track);
      producer.publish(message);
    }
    return receiver.snapshot().flatMap(frame => {
      if (frame.topic !== SURFACE_TRACK_TOPIC) return [];
      const display = displayById.get(frame.message.Entity.MessageData.EntityID.UUID);
      return display ? [{ ...display, ...surfaceTrackDisplay(frame.message) }] : [];
    });
  } finally {
    receiver.close();
    producer.close();
    link.close();
  }
}

/** Viewport offsets for the contacts enabled with AIS. Four contacts keep the corner layout. */
export function surfaceScreenOffsets(width: number, height: number, count: number): { x: number; y: number }[] {
  if (count <= 4) {
    const column = Math.min(115, width * 0.24);
    const row = Math.min(100, height * 0.16);
    const corners: [number, number][] = [[-column, -row], [column, -row], [-column, row], [column, row]];
    return corners.slice(0, count).map(([dx, dy]) => ({ x: width / 2 + dx, y: height / 2 + dy }));
  }

  const cluster = [
    { x: width - 70, y: height - 80 },
    { x: width - 44, y: height - 74 },
    { x: width - 62, y: height - 50 },
  ];
  const gridCount = count - cluster.length;
  const cols = width < 500 ? 3 : 5;
  const rows = Math.ceil(gridCount / cols);
  const gapX = Math.min(140, (width * 0.72) / Math.max(cols - 1, 1));
  // Keep the grid in the upper half so it does not sit on the ownship at screen center.
  const gapY = Math.min(96, (height * 0.34) / Math.max(rows - 1, 1));
  const gridTop = Math.max(96, height * 0.16);
  const grid: { x: number; y: number }[] = [];
  for (let index = 0; index < gridCount; index += 1) {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const usedCols = Math.min(cols, gridCount - row * cols);
    grid.push({
      x: width / 2 + (col - (usedCols - 1) / 2) * gapX,
      y: gridTop + row * gapY,
    });
  }
  return [...grid, ...cluster];
}

export function surfaceTrackPositions(
  map: LeafletMap,
  viewport: DOMRect,
  tracks: readonly { id: string }[] = SYNTHETIC_SURFACE_TRACKS,
): ReadonlyMap<string, Position> {
  const offsets = surfaceScreenOffsets(viewport.width, viewport.height, tracks.length);
  return new Map(tracks.map(({ id }, index) => {
    const { x, y } = offsets[index];
    return [id, mapPositionAtClientPoint(map, viewport.left + x, viewport.top + y)];
  }));
}
