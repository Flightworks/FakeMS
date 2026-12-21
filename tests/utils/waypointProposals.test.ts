import { describe, expect, it } from 'vitest';
import type { UciWaypointMessage } from '@flightworks/sigma-contracts/uci-geographic';
import { validateWaypointProposal } from '../../utils/waypointProposals';

const owner = '20529186-e27d-43e9-84d0-ce38eca9c4a0';
const peer = '9947ee68-01a0-4ed8-98d7-b5aca0ddb06e';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const version = '2026-12-20T08:00:00.000Z';

function waypoint(timestamp = version, objectId = id, label = 'G01'): UciWaypointMessage {
  return {
    OpPoint: {
      SecurityInformation: { Classification: 'U', OwnerProducer: [{ GovernmentIdentifier: 'FGI' }] },
      MessageHeader: { SystemID: { UUID: owner }, Timestamp: timestamp, SchemaVersion: '002.6.0', Mode: 'SIMULATION' },
      ObjectState: 'NEW',
      MessageData: {
        OpPointID: { UUID: objectId, DescriptiveLabel: label },
        PointChoice: { Point: { Position: { FixedPoint: { Latitude: 0.5, Longitude: -1, Timestamp: timestamp } } } },
        Category: { Reference: 'WAYPOINT' },
      },
    },
  };
}

function proposal(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'proposal',
    requestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    sourceSystemId: peer,
    targetSystemId: owner,
    id,
    version,
    label: 'NORTH01',
    lat: 43.1,
    lon: 5.9,
    remove: false,
    ...overrides,
  };
}

describe('waypoint proposal validation', () => {
  it('accepts a valid proposal only for the owner and exact current version', () => {
    expect(validateWaypointProposal(proposal(), owner, peer, [waypoint()])).toMatchObject({
      ok: true,
      proposal: { id, version, label: 'NORTH01', remove: false },
    });
  });

  it('distinguishes an unknown waypoint from a stale version', () => {
    expect(validateWaypointProposal(proposal(), owner, peer, [])).toMatchObject({ ok: false, reason: 'unknown' });
    expect(validateWaypointProposal(proposal(), owner, peer, [waypoint('2026-12-20T08:00:01.000Z')]))
      .toMatchObject({ ok: false, reason: 'stale' });
  });

  it('allows removal of an owned point with a non-ASCII current label', () => {
    const current = waypoint(version, id, 'Épervière');
    expect(validateWaypointProposal(proposal({ label: 'Épervière', remove: true }), owner, peer, [current]))
      .toMatchObject({ ok: true, proposal: { remove: true }, waypoint: current });
  });

  it('rejects malformed, wrong-owner, wrong-peer and out-of-range proposals', () => {
    for (const invalid of [
      proposal({ sourceSystemId: owner }),
      proposal({ targetSystemId: peer }),
      proposal({ label: 'Épervière' }),
      proposal({ label: '' }),
      proposal({ lat: 91 }),
      proposal({ lon: 180 }),
      proposal({ remove: 'yes' }),
    ]) {
      expect(validateWaypointProposal(invalid, owner, peer, [waypoint()])).toMatchObject({ ok: false, reason: 'invalid' });
    }
  });
});
