import { act, renderHook } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  isUciWaypointMessage, UCI_GEOGRAPHIC_SCHEMA_VERSION, type UciSurfaceTrackMessage, type UciWaypointMessage,
} from '@flightworks/sigma-contracts/uci-geographic';
import { fakeMsSystemId } from '../../utils/geographicIdentity';
import {
  createSurfaceFixtureMessage, ingestSurfaceFixtures, receivedSurfaceTrack, SYNTHETIC_SURFACE_TRACKS,
} from '../../utils/surfaceTracks';
import { useOmsWaypoints } from '../../utils/useOmsWaypoints';
import { initialWaypoints, type LocalWaypoint } from '../../utils/waypoints';

const observedAt = '2026-12-03T08:00:00Z';
const radians = Math.PI / 180;
const metresPerSecondPerKnot = 1852 / 3600;
const demoProducer = '4c09af13-87c1-4e5e-8919-a77199d5e6c0';
const pointId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const legacyObjectId = '11111111-1111-4111-8111-111111111111';

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  protocol = 'owp';
  readyState = FakeSocket.CONNECTING;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string | URL) {
    sockets.push(this);
    queueMicrotask(() => {
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    });
  }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = FakeSocket.CLOSED; }
  deliver(data: string) { this.onmessage?.({ data }); }
}

let sockets: FakeSocket[] = [];
let geography: typeof import('../../utils/useBootstrapGeography');

function storedWaypointMessages(): UciWaypointMessage[] {
  const messages: UciWaypointMessage[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.includes('/records/')) continue;
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    const message = stored && typeof stored === 'object' && 'message' in stored ? stored.message : undefined;
    if (isUciWaypointMessage(message)) messages.push(message);
  }
  return messages;
}

function withVelocity(message: UciSurfaceTrackMessage, north: number, east: number): UciSurfaceTrackMessage {
  const kinematics = message.Entity.MessageData.Kinematics;
  return {
    Entity: {
      ...message.Entity,
      MessageData: {
        ...message.Entity.MessageData,
        Kinematics: { ...kinematics, Velocity: { ...kinematics.Velocity, NorthSpeed: north, EastSpeed: east } },
      },
    },
  };
}

function waypointMessage(producer: string, id: string, lat: number, lon: number, time: string, state: 'NEW' | 'UPDATED' | 'REMOVED', label?: string) {
  return {
    OpPoint: {
      SecurityInformation: { Classification: 'U', OwnerProducer: [{ GovernmentIdentifier: 'FGI' }] },
      MessageHeader: {
        SystemID: { UUID: producer }, Timestamp: time, SchemaVersion: UCI_GEOGRAPHIC_SCHEMA_VERSION, Mode: 'SIMULATION',
      },
      ObjectState: state,
      MessageData: {
        OpPointID: { UUID: id, ...(label === undefined ? {} : { DescriptiveLabel: label }) },
        PointChoice: { Point: { Position: { FixedPoint: { Latitude: lat * radians, Longitude: lon * radians, Timestamp: time } } } },
        Category: { Reference: 'WAYPOINT' },
      },
    },
  };
}

beforeAll(async () => {
  vi.stubEnv('MODE', 'bootstrap');
  geography = await import('../../utils/useBootstrapGeography');
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterEach(() => {
  localStorage.clear();
  sockets = [];
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/FakeMS/');
});

describe('synthetic surface messages', () => {
  it('encodes true north and east velocity and folds longitude 180 to the negative dateline', () => {
    const sample = { ...SYNTHETIC_SURFACE_TRACKS[0], heading: 90, speed: 10, position: { lat: 0, lon: 180 } };
    const message = createSurfaceFixtureMessage(sample, observedAt);
    const point = message.Entity.MessageData.Kinematics.Position.FixedPositionType.FixedPoint;
    const velocity = message.Entity.MessageData.Kinematics.Velocity;
    expect(point.Longitude).toBeCloseTo(-Math.PI);
    expect(point.Latitude).toBeCloseTo(0);
    expect(velocity.EastSpeed).toBeCloseTo(10 * metresPerSecondPerKnot);
    expect(velocity.NorthSpeed).toBeCloseTo(0, 8);
    expect(message.Entity.MessageHeader.Mode).toBe('SIMULATION');
    expect(() => createSurfaceFixtureMessage({ ...sample, heading: 360 }, observedAt)).toThrow(TypeError);
    expect(() => createSurfaceFixtureMessage({ ...sample, heading: -1 }, observedAt)).toThrow(/Invalid synthetic surface motion/);
    expect(() => createSurfaceFixtureMessage({ ...sample, speed: Number.NaN }, observedAt)).toThrow(TypeError);
  });

  it('reads a received track number from the object id and rounds speed to a tenth of a knot', () => {
    const built = createSurfaceFixtureMessage(SYNTHETIC_SURFACE_TRACKS[0], observedAt);
    const track = receivedSurfaceTrack(withVelocity(built, -8 * metresPerSecondPerKnot, 0));
    const uuid = built.Entity.MessageData.EntityID.UUID.toLowerCase();
    expect(track.id).toBe(`rx-surface-${built.Entity.MessageHeader.SystemID.UUID.toLowerCase()}-${uuid}`);
    expect(track.trackNumber).toBe(parseInt(uuid.slice(-4), 16) % 10000);
    expect(track.heading).toBeCloseTo(180);
    expect(track.speed).toBe(8);
    expect(track).toMatchObject({ classification: 'unknown', received: true, speedAvailable: true, courseAvailable: true });

    expect(receivedSurfaceTrack(withVelocity(built, 10.06 * metresPerSecondPerKnot, 0)).speed).toBe(10.1);
    expect(receivedSurfaceTrack(withVelocity(built, 0, 0))).toMatchObject({
      speed: 0, heading: 0, speedAvailable: true, courseAvailable: false,
    });

    const folded = ingestSurfaceFixtures([{ ...SYNTHETIC_SURFACE_TRACKS[0], position: { lat: 0, lon: 180 } }], observedAt);
    expect(folded[0].position.lon).toBeCloseTo(-180);
    expect(folded[0].position.lat).toBeCloseTo(0);
  });
});

describe('owned waypoint messages', () => {
  it('publishes the seeded points as simulated OpPoint records and round-trips degrees', () => {
    expect(geography.bootstrapMode).toBe(true);
    const view = renderHook(() => geography.useBootstrapGeography(true, vi.fn()));
    const shown = view.result.current.localWaypoints;
    expect(shown.map(item => item.id)).toEqual(initialWaypoints.map(item => item.id));
    for (const seed of initialWaypoints) {
      const display = shown.find(item => item.id === seed.id)!;
      expect(display.label).toBe(seed.label);
      expect(display.provenance).toBe('local');
      expect(display.position.lat).toBeCloseTo(seed.position.lat, 6);
      expect(display.position.lon).toBeCloseTo(seed.position.lon, 6);
    }
    const messages = storedWaypointMessages();
    expect(messages).toHaveLength(2);
    expect(messages.every(message => message.OpPoint.ObjectState === 'NEW')).toBe(true);
    expect(messages.every(message => message.OpPoint.MessageHeader.Mode === 'SIMULATION')).toBe(true);
    expect(messages.every(message => message.OpPoint.MessageHeader.SystemID.UUID === fakeMsSystemId)).toBe(true);
    const labeled = messages.find(message => message.OpPoint.MessageData.OpPointID.DescriptiveLabel === 'G01')!;
    const fixed = labeled.OpPoint.MessageData.PointChoice.Point.Position.FixedPoint;
    expect(fixed.Latitude).toBeCloseTo(34.1 * radians, 8);
    expect(fixed.Longitude).toBeCloseTo(-118.2 * radians, 8);
    view.unmount();
  });

  it('keeps the object id when a point is edited and retires it on deletion', () => {
    const view = renderHook(() => geography.useBootstrapGeography(true, vi.fn()));
    const before = storedWaypointMessages().find(message => message.OpPoint.MessageData.OpPointID.DescriptiveLabel === 'BRAVO')!;
    const uuid = before.OpPoint.MessageData.OpPointID.UUID;
    let saved = false;
    act(() => {
      saved = view.result.current.setLocalWaypoints(points => points.map(point =>
        point.id === 'wp-2' ? { ...point, label: 'BRAVO 2', position: { lat: 12, lon: 34 } } : point));
    });
    expect(saved).toBe(true);
    const edited = view.result.current.localWaypoints.find(point => point.id === 'wp-2')!;
    expect(edited.label).toBe('BRAVO 2');
    expect(edited.position.lat).toBeCloseTo(12, 6);
    expect(edited.position.lon).toBeCloseTo(34, 6);
    const updated = storedWaypointMessages().filter(message => message.OpPoint.MessageData.OpPointID.UUID === uuid);
    expect(updated).toHaveLength(1);
    expect(updated[0].OpPoint.ObjectState).toBe('UPDATED');

    act(() => {
      view.result.current.setLocalWaypoints(points => points.filter(point => point.id !== 'wp-2'));
    });
    expect(view.result.current.localWaypoints.map(point => point.id)).toEqual(['wp-1']);
    const retired = storedWaypointMessages().filter(message => message.OpPoint.MessageData.OpPointID.UUID === uuid);
    expect(retired.map(message => message.OpPoint.ObjectState)).toEqual(['REMOVED']);
    view.unmount();
  });

  it('omits a non-ascii label from the message and stores longitude 180 as -180', () => {
    const view = renderHook(() => geography.useBootstrapGeography(true, vi.fn()));
    const added: LocalWaypoint = { id: 'wp-cafe', label: 'Café', position: { lat: 10, lon: 180 }, provenance: 'local' };
    act(() => {
      view.result.current.setLocalWaypoints(points => [...points, added]);
    });
    const display = view.result.current.localWaypoints.find(point => point.id === 'wp-cafe')!;
    expect(display.label).toBe('Café');
    expect(display.position.lon).toBeCloseTo(-180);
    const saved = storedWaypointMessages().find(item => {
      const fixed = item.OpPoint.MessageData.PointChoice.Point.Position.FixedPoint;
      return !item.OpPoint.MessageData.OpPointID.DescriptiveLabel && Math.abs(fixed.Latitude - 10 * radians) < 1e-6;
    });
    expect(saved?.OpPoint.MessageData.OpPointID.DescriptiveLabel).toBeUndefined();
    expect(saved?.OpPoint.MessageData.PointChoice.Point.Position.FixedPoint.Longitude).toBeCloseTo(-Math.PI);
    view.unmount();
  });

  it('retires a legacy point missing from the saved list and keeps one when that list is absent', () => {
    const previous = waypointMessage(fakeMsSystemId, legacyObjectId, 1, 2, '2026-01-01T00:00:00.000Z', 'NEW', 'OLD');
    expect(isUciWaypointMessage(previous)).toBe(true);
    localStorage.setItem('fakems.bootstrap.published-waypoints.v1', JSON.stringify([['wp-old', previous]]));
    localStorage.setItem('fakems.bootstrap.local-waypoints.v1', '[]');
    const retired = renderHook(() => geography.useBootstrapGeography(true, vi.fn()));
    expect(retired.result.current.localWaypoints).toEqual([]);
    const messages = storedWaypointMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0].OpPoint.ObjectState).toBe('REMOVED');
    expect(messages[0].OpPoint.MessageData.OpPointID.UUID).toBe(legacyObjectId);
    retired.unmount();
    localStorage.clear();

    localStorage.setItem('fakems.bootstrap.published-waypoints.v1', JSON.stringify([['wp-old', previous]]));
    const kept = renderHook(() => geography.useBootstrapGeography(true, vi.fn()));
    expect(kept.result.current.localWaypoints).toMatchObject([
      { id: 'wp-old', label: 'OLD', provenance: 'local' },
    ]);
    expect(kept.result.current.localWaypoints[0].position.lat).toBeCloseTo(1, 6);
    expect(kept.result.current.localWaypoints[0].position.lon).toBeCloseTo(2, 6);
    kept.unmount();
  });
});

describe('read-only OMS waypoint feed', () => {
  async function openFeed() {
    window.history.replaceState(null, '', '/FakeMS/?sigma=oms');
    vi.stubGlobal('WebSocket', FakeSocket);
    const view = renderHook(() => useOmsWaypoints());
    await act(async () => { await Promise.resolve(); });
    const socket = sockets.at(-1)!;
    expect(String(socket.url)).toMatch(/^ws:\/\/.+\/oms$/);
    const init = JSON.parse(socket.sent.find(line => line.startsWith('INIT '))!.slice(5));
    expect(init).toMatchObject({
      versions: ['1.0'], schema: UCI_GEOGRAPHIC_SCHEMA_VERSION, service_id: 'fakems-waypoints', verbose: false,
    });
    act(() => {
      socket.deliver('INFO ' + JSON.stringify({
        version: '1.0', server_id: 'lab', system_label: 'synthetic',
        uuids: { system: fakeMsSystemId, service: demoProducer },
      }));
    });
    expect(socket.sent.filter(line => line.startsWith('SUB '))).toEqual(['SUB sigma-waypoints OpPoint sigma.waypoint']);
    return { view, socket };
  }

  it('stays disconnected unless the OMS query is present and the feed is enabled', async () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const off = renderHook(() => useOmsWaypoints(false));
    const plain = renderHook(() => useOmsWaypoints());
    await act(async () => { await Promise.resolve(); });
    expect(sockets).toHaveLength(0);
    expect(off.result.current).toEqual([]);
    expect(plain.result.current).toEqual([]);
    off.unmount();
    plain.unmount();
  });

  it('shows accepted producers, ignores an unknown one, and applies newer states only', async () => {
    const { view, socket } = await openFeed();
    const deliver = (lat: number, time: string, state: 'NEW' | 'UPDATED' | 'REMOVED', producer = demoProducer, label?: string) => {
      act(() => {
        socket.deliver('MSG sigma-waypoints ' + JSON.stringify(waypointMessage(producer, pointId, lat, 3, time, state, label)));
      });
    };
    deliver(5, '2026-12-03T08:00:02.000Z', 'NEW', demoProducer.toUpperCase(), '   ');
    deliver(9, '2026-12-03T08:00:01.000Z', 'UPDATED');
    deliver(4, '2026-12-03T08:00:03.000Z', 'NEW', '12345678-1234-4234-8234-123456789abc', 'OTHER');
    expect(view.result.current).toHaveLength(1);
    expect(view.result.current[0]).toMatchObject({
      id: `uci:${demoProducer}:${pointId}`, label: 'Synthetic waypoint', provenance: 'received',
    });
    expect(view.result.current[0].position.lat).toBeCloseTo(5, 6);
    expect(view.result.current[0].position.lon).toBeCloseTo(3, 6);

    deliver(6, '2026-12-03T08:00:04.000Z', 'UPDATED', demoProducer, 'Pier');
    expect(view.result.current[0]).toMatchObject({ label: 'Pier' });
    expect(view.result.current[0].position.lat).toBeCloseTo(6, 6);

    deliver(6, '2026-12-03T08:00:05.000Z', 'REMOVED');
    expect(view.result.current).toEqual([]);
    view.unmount();
  });
});
