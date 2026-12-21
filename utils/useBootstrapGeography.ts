import { releaseToPeer } from './displaySession';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import {
  geographicDisplayPosition, isUciWaypointMessage, UCI_GEOGRAPHIC_SCHEMA_VERSION,
} from '@flightworks/sigma-contracts/uci-geographic';
import type { UciZoneMessage, UciWaypointMessage } from '@flightworks/sigma-contracts/uci-geographic';
import {
  createBroadcastGeographicLink, createGeographicExchange, createLocalGeographicLink, WAYPOINT_TOPIC, ZONE_TOPIC,
} from '@flightworks/sigma-interop/geographic-exchange';
import type { GeographicExchange, GeographicFrame } from '@flightworks/sigma-interop/geographic-exchange';
import { createOwpGeographicLink } from '@flightworks/sigma-interop/owp-geographic';
import { bootstrapPeerSystemId as peerId, fakeMsSystemId as systemId } from './geographicIdentity';
import type { DisplayWaypoint, LocalWaypoint } from './waypoints';
import { initialWaypoints, readStoredWaypoints } from './waypoints';
import { validateWaypointProposal } from './waypointProposals';
import type { ProposalRejectionReason } from './waypointProposals';
import { receivedSurfaceTrack, type SurfaceTrack } from './surfaceTracks';

export const bootstrapMode = import.meta.env.MODE === 'bootstrap';
export const bootstrapRouteStorage = 'fakems.bootstrap.local-routes.v1';
const legacyWaypointStorage = 'fakems.bootstrap.local-waypoints.v1';
const legacyPublishedStorage = 'fakems.bootstrap.published-waypoints.v1';
const displayStorage = 'fakems.bootstrap.waypoint-display.v2';
const radiansPerDegree = Math.PI / 180;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type WaypointProposalAck = {
  kind: 'ack'; requestId: string; sourceSystemId: string; targetSystemId: string;
  id: string; accepted: boolean; reason?: ProposalRejectionReason | 'apply-failed';
};

function waypointMessage(point: LocalWaypoint, previous?: UciWaypointMessage): UciWaypointMessage {
  const prior = previous?.OpPoint;
  const priorData = prior?.MessageData;
  const Latitude = point.position.lat * radiansPerDegree;
  const Longitude = (point.position.lon === 180 ? -180 : point.position.lon) * radiansPerDegree;
  const DescriptiveLabel = /^[ -~]+$/.test(point.label) ? point.label : undefined;

  const localId = point.id.slice(3);
  const UUID = priorData?.OpPointID.UUID ?? (uuid.test(localId) ? localId
    : localStorage.getItem(`${displayStorage}/object-ids/${point.id}`) ?? crypto.randomUUID());
  const Timestamp = nextTimestamp(prior?.MessageHeader.Timestamp);
  const message: UciWaypointMessage = {
    OpPoint: {
      SecurityInformation: { Classification: 'U', OwnerProducer: [{ GovernmentIdentifier: 'FGI' }] },
      MessageHeader: { SystemID: { UUID: systemId }, Timestamp, SchemaVersion: UCI_GEOGRAPHIC_SCHEMA_VERSION, Mode: 'SIMULATION' },
      ObjectState: prior ? 'UPDATED' : 'NEW',
      MessageData: {
        OpPointID: { UUID, ...(DescriptiveLabel === undefined ? {} : { DescriptiveLabel }) },
        PointChoice: { Point: { Position: { FixedPoint: { Latitude, Longitude, Timestamp } } } },
        Category: { Reference: 'WAYPOINT' },
      },
    },
  };
  saveDisplayIdentity(point.id, UUID);
  if (DescriptiveLabel === undefined) localStorage.setItem(`${displayStorage}/${UUID}/labels/${Timestamp}`, point.label);
  return message;
}

function nextTimestamp(previous?: string) {
  return new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
}

function saveDisplayIdentity(id: string, objectId: string) {
  if (id !== `wp-${objectId}`) {
    localStorage.setItem(`${displayStorage}/object-ids/${id}`, objectId);
    localStorage.setItem(`${displayStorage}/${objectId}/id`, id);
  }
}

function localDisplay({ OpPoint }: UciWaypointMessage): LocalWaypoint {
  const { OpPointID, PointChoice } = OpPoint.MessageData;
  const id = OpPointID.UUID;
  return {
    id: localStorage.getItem(`${displayStorage}/${id}/id`) ?? `wp-${id}`,
    position: geographicDisplayPosition(PointChoice.Point.Position.FixedPoint),
    label: OpPointID.DescriptiveLabel ?? localStorage.getItem(`${displayStorage}/${id}/labels/${OpPoint.MessageHeader.Timestamp}`)
      ?? OpPointID.UUID,
    provenance: 'local',
  };
}

function restoreLegacyWaypoints(): UciWaypointMessage[] {
  const raw: unknown = JSON.parse(localStorage.getItem(legacyPublishedStorage) ?? '[]');
  if (!Array.isArray(raw)) throw new TypeError('Invalid legacy waypoint checkpoint');
  const legacy = new Map(raw.filter((entry): entry is [string, UciWaypointMessage] =>
    Array.isArray(entry) && typeof entry[0] === 'string' && isUciWaypointMessage(entry[1])
    && entry[1].OpPoint.MessageHeader.SystemID.UUID.toLowerCase() === systemId));
  for (const [id, { OpPoint }] of legacy) saveDisplayIdentity(id, OpPoint.MessageData.OpPointID.UUID);

  const local = readStoredWaypoints(legacyWaypointStorage) ?? (legacy.size ? undefined : initialWaypoints);
  if (!local) return [...legacy.values()];
  const active = new Map(local.map(point => [point.id, point]));
  const result: UciWaypointMessage[] = [];
  for (const [id, previous] of legacy) {
    const point = active.get(id);
    const { OpPoint } = previous;
    if (OpPoint.ObjectState === 'REMOVED') result.push(previous);
    else if (!point) result.push({ OpPoint: { ...OpPoint, ObjectState: 'REMOVED',
      MessageHeader: { ...OpPoint.MessageHeader, Timestamp: nextTimestamp(OpPoint.MessageHeader.Timestamp) } } });
    else result.push(waypointMessage(point, previous));
    active.delete(id);
  }
  for (const point of active.values()) result.push(waypointMessage(point));
  return result;
}

function receivedObjects(frames: GeographicFrame[]) {
  const waypoints: DisplayWaypoint[] = [];
  const tracks: SurfaceTrack[] = [];
  for (const frame of frames) {
    if (frame.topic === WAYPOINT_TOPIC) {
      const { MessageHeader, MessageData } = frame.message.OpPoint;
      const { OpPointID, PointChoice } = MessageData;
      waypoints.push({
        id: `rx-wp-${MessageHeader.SystemID.UUID.toLowerCase()}-${OpPointID.UUID.toLowerCase()}`,
        label: OpPointID.DescriptiveLabel ?? OpPointID.UUID,
        position: geographicDisplayPosition(PointChoice.Point.Position.FixedPoint),
        provenance: 'received',
      });
      continue;
    }
    if (frame.topic!==ZONE_TOPIC) tracks.push(receivedSurfaceTrack(frame.message));
  }
  return { waypoints, tracks };
}

export function useBootstrapGeography(publish: boolean,
  onRequest: (id: string, remove: boolean, update: Pick<LocalWaypoint, 'label' | 'position'>) => boolean) {
  const callback = useRef(onRequest);
  callback.current = onRequest;
  const exchange = useRef<GeographicExchange | null>(null);
  const handledProposals = useRef(new Map<string, WaypointProposalAck>());
  const canTransmit = useRef(false);
  const [localWaypoints, showLocalWaypoints] = useState<LocalWaypoint[]>([]);
  const [zone,setZone]=useState<UciZoneMessage>();
  const [frames, setFrames] = useState<GeographicFrame[]>([]);
  const [calStatus, setCalStatus] = useState<'connecting' | 'ready' | 'disconnected'>();
  const [calRejected, setCalRejected] = useState(false);
  const [checkpointFailed, setCheckpointFailed] = useState(false);

  useEffect(() => {
    const mode = new URLSearchParams(location.search).get('sigma');
    if (!bootstrapMode || (!publish && mode === 'owp-geographic')) return;
    const cal = mode === 'owp-geographic';
    const receiveOnly = mode === 'oms';
    if (cal ? typeof WebSocket === 'undefined' : !receiveOnly && typeof BroadcastChannel === 'undefined') return;
    let active = true;
    const url = new URL(`${import.meta.env.BASE_URL}owp`, location.origin);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const owp = cal ? createOwpGeographicLink({
      url, systemId, serviceId: 'sigma-geographic-b',
      onError: reason => {
        if (reason.startsWith('-ERR ')) setCalRejected(true);
        else {
          canTransmit.current = false;
          setCalStatus('disconnected');
        }
      },
    }) : undefined;
    const link = owp ?? (receiveOnly ? createLocalGeographicLink() : createBroadcastGeographicLink());
    let instance: GeographicExchange | undefined;
    let unsubscribe: (() => void) | undefined;
    try {
      instance = createGeographicExchange(cal || receiveOnly ? link : {
        subscribe:listener=>link.subscribe(listener),
        send(frame){link.send(frame);releaseToPeer('geo',frame);},
      }, {
        systemId, acceptSource: source => !receiveOnly && source === peerId,
        checkpoint: publish ? { storage: localStorage, key: 'fakems.bootstrap.geographic.v2', migrate: restoreLegacyWaypoints } : undefined,
        onCheckpointError: () => setCheckpointFailed(true),
      });
      const current = instance;
      unsubscribe = current.subscribe(() => setFrames(current.snapshot()));
      setFrames(current.snapshot());
      showLocalWaypoints(readOwnedWaypoints(current).map(localDisplay));
      setZone(publish && !cal && !receiveOnly ? ownedZone(current) : undefined);
      canTransmit.current = !owp;
      if (!owp && !receiveOnly) {
        if (publish) current.synchronize(peerId);
        else current.requestSnapshot(peerId);
      }
    } catch {
      instance?.close();
      link.close();
      setCheckpointFailed(true);
      return;
    }
    const current = instance;
    exchange.current = current;
    const ready = !cal && !receiveOnly ? new BroadcastChannel('sigma.demo.geography-ready.v1') : null;
    const resync=()=>current.requestSnapshot(peerId);
    if (ready) window.addEventListener('sigma-pair-sync',resync);
    if (ready) ready.onmessage = ({ data }) => {
      if (data === peerId) current.requestSnapshot(peerId);
    };
    const proposals = publish && !cal && !receiveOnly
      ? new BroadcastChannel('sigma.demo.waypoint-proposals.v1') : null;
    if (proposals) proposals.onmessage = ({ data }) => {
      const candidate = data && typeof data === 'object' ? data as Record<string, unknown> : undefined;
      // Both directions share this channel. Never answer an ack, even on a cache hit.
      if (candidate?.kind !== 'proposal') return;
      const requestId = candidate.requestId;
      const id = candidate.id;
      if (typeof requestId !== 'string' || !uuid.test(requestId) || typeof id !== 'string' || !uuid.test(id)) return;
      const sendAcknowledgement = (ack: WaypointProposalAck) => {
        proposals.postMessage(ack);
        releaseToPeer('proposal', ack);
      };
      const previous = handledProposals.current.get(requestId);
      if (previous) {
        sendAcknowledgement(previous);
        return;
      }

      const result = validateWaypointProposal(data, systemId, peerId, readOwnedWaypoints(current));
      const ack: WaypointProposalAck = {
        kind: 'ack', requestId, sourceSystemId: systemId, targetSystemId: peerId,
        id, accepted: false,
      };
      if (result.ok === false) ack.reason = result.reason;
      else {
        try {
          ack.accepted = callback.current(localDisplay(result.waypoint).id, result.proposal.remove,
            { label: result.proposal.label, position: { lat: result.proposal.lat, lon: result.proposal.lon } });
        } catch {
          ack.accepted = false;
        }
        if (!ack.accepted) ack.reason = 'apply-failed';
      }
      if (handledProposals.current.size >= 128) {
        const oldest = handledProposals.current.keys().next().value;
        if (oldest) handledProposals.current.delete(oldest);
      }
      handledProposals.current.set(requestId, ack);
      sendAcknowledgement(ack);
    };
    if (owp) {
      setCalStatus('connecting');
      void owp.ready.then(() => {
        if (!active) return;
        try {
          // The reference CAL has no zone registration.
          for (const frame of current.ownedSnapshot()) if (frame.topic!==ZONE_TOPIC) owp.send(frame);
          canTransmit.current = true;
          setCalStatus('ready');
        } catch {
          setCalStatus('disconnected');
        }
      }, () => { if (active) setCalStatus('disconnected'); });
    }
    return () => {
      active = false;
      window.removeEventListener('sigma-pair-sync',resync);
      ready?.close();
      proposals?.close();
      unsubscribe?.();
      current.close();
      link.close();
      exchange.current = null;
    };
  }, [publish]);

  const setLocalWaypoints = useCallback((update: SetStateAction<LocalWaypoint[]>) => {
    const instance = exchange.current;
    if (!instance) return false;
    let saved = true;
    try {
      const prior = readOwnedWaypoints(instance).map(message => ({ message, display: localDisplay(message) }));
      const byId = new Map(prior.map(entry => [entry.display.id, entry]));
      const previous = prior.map(entry => entry.display);
      const next = new Map((typeof update === 'function' ? update(previous) : update).map(point => [point.id, point]));
      for (const { message, display } of prior) {
        if (!next.has(display.id)) instance.withdraw(WAYPOINT_TOPIC, message.OpPoint.MessageData.OpPointID.UUID, canTransmit.current);
      }
      for (const point of next.values()) {
        const entry = byId.get(point.id);
        if (entry?.display === point) continue;
        instance.publish(waypointMessage(point, entry?.message), canTransmit.current);
      }
      setCheckpointFailed(false);
    } catch {
      saved = false;
      setCheckpointFailed(true);
    }
    try {
      showLocalWaypoints(readOwnedWaypoints(instance).map(localDisplay));
    } catch {
      setCheckpointFailed(true);
      return false;
    }
    return saved;
  }, []);

  const objects = useMemo(() => receivedObjects(frames), [frames]);
  function saveZone(next?:UciZoneMessage) {
    const current=exchange.current;
    if (!current || !publish || !canTransmit.current) return false;
    try {
      const prior=ownedZone(current);
      if (prior?.OpZone.MessageHeader.Timestamp!==zone?.OpZone.MessageHeader.Timestamp ||
          prior?.OpZone.MessageData.OpZoneID.UUID!==zone?.OpZone.MessageData.OpZoneID.UUID) {
        setZone(prior);
        return false;
      }
      if (next) current.publish(next);
      else if (!prior || !current.withdraw(ZONE_TOPIC,prior.OpZone.MessageData.OpZoneID.UUID)) return false;
      setZone(next);
      return true;
    } catch { setCheckpointFailed(true); return false; }
  }
  return { ...objects, zone, saveZone, localWaypoints, setLocalWaypoints, calStatus, calRejected, checkpointFailed };
}

function ownedZone(instance:GeographicExchange) {
  for (const frame of instance.ownedSnapshot()) {
    if (frame.topic===ZONE_TOPIC && frame.message.OpZone.ObjectState!=='REMOVED') return frame.message;
  }
}

function readOwnedWaypoints(instance: GeographicExchange): UciWaypointMessage[] {
  return instance.ownedSnapshot().flatMap(frame => frame.topic === WAYPOINT_TOPIC && frame.message.OpPoint.ObjectState !== 'REMOVED'
    ? [frame.message] : []);
}
