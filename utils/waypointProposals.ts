import type { UciWaypointMessage } from '@flightworks/sigma-contracts/uci-geographic';

export interface WaypointProposal {
  kind: 'proposal';
  requestId: string;
  sourceSystemId: string;
  targetSystemId: string;
  id: string;
  version: string;
  label: string;
  lat: number;
  lon: number;
  remove: boolean;
}

export type ProposalRejectionReason = 'invalid' | 'unknown' | 'stale';

export type ProposalValidation =
  | { ok: true; proposal: WaypointProposal; waypoint: UciWaypointMessage }
  | { ok: false; reason: ProposalRejectionReason; currentVersion?: string };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const label = /^[ -~]{1,40}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateWaypointProposal(
  value: unknown,
  ownerSystemId: string,
  peerSystemId: string,
  owned: readonly UciWaypointMessage[],
): ProposalValidation {
  if (!isRecord(value) || value.kind !== 'proposal' ||
      typeof value.requestId !== 'string' || !uuid.test(value.requestId) ||
      typeof value.sourceSystemId !== 'string' || !uuid.test(value.sourceSystemId) ||
      typeof value.targetSystemId !== 'string' || !uuid.test(value.targetSystemId) ||
      typeof value.id !== 'string' || !uuid.test(value.id) ||
      typeof value.version !== 'string' || !value.version || !Number.isFinite(Date.parse(value.version)) ||
      typeof value.label !== 'string' || (value.remove !== true && !label.test(value.label)) ||
      typeof value.lat !== 'number' || !Number.isFinite(value.lat) || Math.abs(value.lat) > 90 ||
      typeof value.lon !== 'number' || !Number.isFinite(value.lon) || value.lon < -180 || value.lon >= 180 ||
      typeof value.remove !== 'boolean') {
    return { ok: false, reason: 'invalid' };
  }
  if (value.sourceSystemId.toLowerCase() !== peerSystemId.toLowerCase() ||
      value.targetSystemId.toLowerCase() !== ownerSystemId.toLowerCase()) {
    return { ok: false, reason: 'invalid' };
  }

  const waypoint = owned.find(message => message.OpPoint.MessageData.OpPointID.UUID === value.id);
  if (!waypoint) return { ok: false, reason: 'unknown' };
  if (waypoint.OpPoint.MessageHeader.Timestamp !== value.version) {
    return { ok: false, reason: 'stale', currentVersion: waypoint.OpPoint.MessageHeader.Timestamp };
  }

  return {
    ok: true,
    proposal: {
      kind: 'proposal', requestId: value.requestId,
      sourceSystemId: value.sourceSystemId, targetSystemId: value.targetSystemId,
      id: value.id, version: value.version, label: value.label,
      lat: value.lat, lon: value.lon, remove: value.remove,
    },
    waypoint,
  };
}
