import { describe, expect, it } from 'vitest';
import { isUciSurfaceTrackMessage } from '@flightworks/sigma-contracts/uci-geographic';
import {
  createSurfaceFixtureMessage, ingestSurfaceFixtures, receivedSurfaceTrack, SYNTHETIC_SURFACE_TRACKS,
} from '../../utils/surfaceTracks';

const observedAt = '2026-12-03T08:00:00Z';
const [sample] = SYNTHETIC_SURFACE_TRACKS;

describe('synthetic UCI surface fixture boundary', () => {
  it('publishes the four fixtures as simulated Entity messages and keeps their display identity', () => {
    const message = createSurfaceFixtureMessage(sample, observedAt);
    const { MessageHeader, MessageData, ObjectState } = message.Entity;
    expect(isUciSurfaceTrackMessage(message)).toBe(true);
    expect(MessageHeader).toMatchObject({ Mode: 'SIMULATION', SchemaVersion: '002.6.0', Timestamp: observedAt });
    expect(ObjectState).toBe('NEW');
    expect(MessageData.Source.SourceType).toBe('INTERNALLY_DERIVED');
    expect(MessageData.Kinematics.Position.FixedPositionType.FixedPoint.Latitude).toBeCloseTo(sample.position.lat * Math.PI / 180);
    expect(Math.hypot(MessageData.Kinematics.Velocity.NorthSpeed, MessageData.Kinematics.Velocity.EastSpeed))
      .toBeCloseTo(sample.speed * 1852 / 3600);
    expect(createSurfaceFixtureMessage(sample, '2026-12-03T08:01:00Z').Entity.MessageData.EntityID.UUID)
      .toBe(MessageData.EntityID.UUID);
    const tracks = ingestSurfaceFixtures(SYNTHETIC_SURFACE_TRACKS, observedAt);
    expect(tracks).toHaveLength(4);
    expect(tracks[0]).toMatchObject({ id: 'surface-201', classification: 'neutral', speed: 12, heading: 25, observedAt });
    expect(tracks[0].received).toBeUndefined();
    expect(tracks[3]).toMatchObject({ speed: 0, speedAvailable: true, courseAvailable: false });
  });

  it.each([
    { position: { lat: 99, lon: 0 } }, { position: { lat: 12, lon: 181 } },
    { trackNumber: -1 }, { heading: 360 }, { speed: -1 },
  ])('rejects an invalid local fixture %o', patch => {
    expect(() => ingestSurfaceFixtures([{ ...sample, ...patch }], observedAt)).toThrow(TypeError);
  });

  it('rejects malformed or non-simulation headers at the exchange boundary', () => {
    const message = createSurfaceFixtureMessage(sample, observedAt);
    expect(() => ingestSurfaceFixtures([sample], 'bad timestamp')).toThrow(/Invalid UCI/);
    expect(isUciSurfaceTrackMessage({
      Entity: { ...message.Entity, MessageHeader: { ...message.Entity.MessageHeader, Mode: 'LIVE' } },
    })).toBe(false);
  });

  it('projects received coordinates and observation time and leaves absent motion unavailable', () => {
    const { Entity } = createSurfaceFixtureMessage(sample, observedAt);
    const { Velocity: _velocity, ...Kinematics } = Entity.MessageData.Kinematics;
    const track = receivedSurfaceTrack({ Entity: {
      ...Entity,
      MessageHeader: { ...Entity.MessageHeader, Timestamp: '2026-12-03T08:01:00Z' },
      MessageData: { ...Entity.MessageData, Kinematics },
    } });
    expect(track).toMatchObject({ classification: 'unknown', received: true, observedAt, speedAvailable: false, courseAvailable: false });
    expect(track.position.lat).toBeCloseTo(sample.position.lat);
    expect(track.position.lon).toBeCloseTo(sample.position.lon);
  });
});
