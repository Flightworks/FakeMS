import { useEffect, useMemo, useRef, useState } from 'react';
import { isUciWaypointMessage, UCI_GEOGRAPHIC_SCHEMA_VERSION } from '@flightworks/sigma-contracts/uci-geographic';
import type { UciWaypointMessage } from '@flightworks/sigma-contracts/uci-geographic';
import {
  createBroadcastGeographicLink, createGeographicExchange, WAYPOINT_TOPIC,
} from '@flightworks/sigma-interop/geographic-exchange';
import type { GeographicExchange, GeographicFrame } from '@flightworks/sigma-interop/geographic-exchange';
import { createOwpGeographicLink } from '@flightworks/sigma-interop/owp-geographic';
import { EntityType } from '../types';
import type { DisplayWaypoint, LocalWaypoint } from './waypoints';
import type { SurfaceTrack } from './surfaceTracks';

export const bootstrapMode = import.meta.env.MODE === 'bootstrap';
export const bootstrapWaypointStorage = 'fakems.bootstrap.local-waypoints.v1';
export const bootstrapRouteStorage = 'fakems.bootstrap.local-routes.v1';
const systemId = '242cc15a-9089-4082-8000-7dfaee7e73d0';
const peerId = '9947ee68-01a0-4ed8-98d7-b5aca0ddb06e';
const publishedStorage = 'fakems.bootstrap.published-waypoints.v1';
const radiansPerDegree = Math.PI / 180;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readPublished(): Map<string, UciWaypointMessage> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(publishedStorage) ?? '[]');
    if (Array.isArray(stored)) {
      return new Map(stored.filter((entry): entry is [string, UciWaypointMessage] =>
        Array.isArray(entry) && typeof entry[0] === 'string' && isUciWaypointMessage(entry[1])
        && entry[1].OpPoint.MessageHeader.SystemID.UUID === systemId));
    }
  } catch {
    // The local demonstration can run without a previous persisted session.
  }
  return new Map();
}

function waypointMessage(point: LocalWaypoint, previous?: UciWaypointMessage): UciWaypointMessage | null {
  const prior = previous?.OpPoint;
  const priorData = prior?.MessageData;
  const fixed = priorData?.PointChoice.Point.Position.FixedPoint;
  const Latitude = point.position.lat * radiansPerDegree;
  const Longitude = (point.position.lon === 180 ? -180 : point.position.lon) * radiansPerDegree;
  const DescriptiveLabel = /^[ -~]+$/.test(point.label) ? point.label : undefined;
  if (prior?.ObjectState !== 'REMOVED' && fixed?.Latitude === Latitude && fixed.Longitude === Longitude
    && priorData?.OpPointID.DescriptiveLabel === DescriptiveLabel) return null;

  const localId = point.id.slice(3);
  const UUID = priorData?.OpPointID.UUID ?? (uuid.test(localId) ? localId : crypto.randomUUID());
  const Timestamp = nextTimestamp(prior?.MessageHeader.Timestamp);
  return {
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
}

function nextTimestamp(previous?: string) {
  return new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
}

function receivedObjects(frames: GeographicFrame[]) {
  const waypoints: DisplayWaypoint[] = [];
  const tracks: SurfaceTrack[] = [];
  for (const frame of frames) {
    if (frame.topic === WAYPOINT_TOPIC) {
      const { MessageHeader, MessageData } = frame.message.OpPoint;
      const { OpPointID, PointChoice } = MessageData;
      const { Latitude, Longitude } = PointChoice.Point.Position.FixedPoint;
      waypoints.push({
        id: `rx-wp-${MessageHeader.SystemID.UUID.toLowerCase()}-${OpPointID.UUID.toLowerCase()}`,
        label: OpPointID.DescriptiveLabel ?? OpPointID.UUID,
        position: { lat: Latitude / radiansPerDegree, lon: Longitude / radiansPerDegree },
        provenance: 'received',
      });
      continue;
    }
    const { MessageHeader, MessageData } = frame.message.Entity;
    const { EntityID, Kinematics } = MessageData;
    const { Latitude, Longitude } = Kinematics.Position.FixedPositionType.FixedPoint;
    const velocity = Kinematics.Velocity;
    const speed = velocity ? Math.hypot(velocity.NorthSpeed, velocity.EastSpeed) * 3600 / 1852 : 0;
    const heading = velocity ? (Math.atan2(velocity.EastSpeed, velocity.NorthSpeed) / radiansPerDegree + 360) % 360 : 0;
    tracks.push({
      id: `rx-surface-${MessageHeader.SystemID.UUID.toLowerCase()}-${EntityID.UUID.toLowerCase()}`,
      type: EntityType.SURFACE_TRACK,
      label: EntityID.DescriptiveLabel ?? EntityID.UUID,
      trackNumber: parseInt(EntityID.UUID.slice(-4), 16) % 10000,
      classification: 'unknown',
      position: { lat: Latitude / radiansPerDegree, lon: Longitude / radiansPerDegree },
      heading,
      speed: Number.isFinite(speed * 10) ? Math.round(speed * 10) / 10 : 0,
      observedAt: Kinematics.KinematicsTimeStamp,
      received: true,
      speedAvailable: !!velocity && Number.isFinite(speed * 10),
      courseAvailable: speed > 0 && Number.isFinite(speed),
    });
  }
  return { waypoints, tracks };
}

export function useBootstrapGeography(localWaypoints: LocalWaypoint[], publish = true,
  onRequest?: (id: string, remove: boolean, update: Pick<LocalWaypoint,'label'|'position'>) => void) {
  const callback = useRef(onRequest);
  callback.current = onRequest;
  const exchange = useRef<GeographicExchange | null>(null);
  const published = useRef(new Map<string, UciWaypointMessage>());
  const republish = useRef(false);
  const [frames, setFrames] = useState<GeographicFrame[]>([]);
  const [transport, setTransport] = useState<'local' | 'connecting' | 'ready' | 'disconnected'>();
  const [calRejected, setCalRejected] = useState(false);

  useEffect(() => {
    const mode = new URLSearchParams(location.search).get('sigma');
    if (!bootstrapMode || mode === 'oms' || (!publish && mode === 'owp-geographic')) return;
    const cal = mode === 'owp-geographic';
    if (cal ? typeof WebSocket === 'undefined' : typeof BroadcastChannel === 'undefined') return;
    published.current = publish ? readPublished() : new Map();
    let active = true;
    const url = new URL(`${import.meta.env.BASE_URL}owp`, location.origin);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const owp = cal ? createOwpGeographicLink({
      url, systemId, serviceId: 'sigma-geographic-b',
      onError: reason => {
        if (reason.startsWith('-ERR ')) setCalRejected(true);
        else setTransport('disconnected');
      },
    }) : undefined;
    // Edits are proposals. Only the owner can approve a change in FakeMS.
    const proposals = publish && !cal ? new BroadcastChannel('sigma.demo.waypoint-proposals.v1') : null;
    if (proposals) proposals.onmessage = ({ data }) => {
      const match = [...published.current].find(([, msg]) => msg.OpPoint.ObjectState !== 'REMOVED'
        && msg.OpPoint.MessageData.OpPointID.UUID === data?.id && msg.OpPoint.MessageHeader.Timestamp === data?.version);
      if (!match || typeof data.label !== 'string' || !/^[ -~]{1,40}$/.test(data.label) ||
        !Number.isFinite(data.lat) || Math.abs(data.lat)>90 || !Number.isFinite(data.lon) || Math.abs(data.lon)>180) return;
      callback.current?.(match[0], data.remove === true, { label:data.label, position:{lat:data.lat, lon:data.lon} });
    };
    const link = owp ?? createBroadcastGeographicLink();
    const instance = createGeographicExchange(link, {
      systemId, acceptSource: source => source === peerId,
      getPublishedState: () => [...published.current.values()],
    });
    const ready = !cal ? new BroadcastChannel('sigma.demo.geography-ready.v1') : null;
    if (ready) ready.onmessage = event => {
      if (event.data === peerId) instance.requestSnapshot(peerId);
    };
    exchange.current = instance;
    const unsubscribe = instance.subscribe(() => setFrames(instance.snapshot()));
    if (owp) {
      setTransport('connecting');
      void owp.ready.then(() => {
        if (!active) return;
        republish.current = true;
        setTransport('ready');
      }, () => { if (active) setTransport('disconnected'); });
    } else {
      // A peer that started first may have requested its snapshot before we were listening.
      republish.current = publish;
      setTransport('local');
      instance.requestSnapshot(peerId);
    }
    return () => {
      active = false;
      ready?.close();
      proposals?.close();
      unsubscribe();
      instance.close();
      link.close();
      exchange.current = null;
    };
  }, [publish]);

  useEffect(() => {
    const instance = exchange.current;
    if (!publish || !instance || (transport !== 'local' && transport !== 'ready')) return;
    const changes: UciWaypointMessage[] = [];
    const activeIds = new Set(localWaypoints.map(point => point.id));
    for (const [id, message] of published.current) {
      if (activeIds.has(id) || message.OpPoint.ObjectState === 'REMOVED') continue;
      const OpPoint = { ...message.OpPoint, ObjectState: 'REMOVED' as const,
        MessageHeader: { ...message.OpPoint.MessageHeader, Timestamp: nextTimestamp(message.OpPoint.MessageHeader.Timestamp) } };
      published.current.set(id, { OpPoint });
      changes.push({ OpPoint });
    }
    for (const point of localWaypoints) {
      const message = waypointMessage(point, published.current.get(point.id));
      if (!message) continue;
      published.current.set(point.id, message);
      changes.push(message);
    }
    if (changes.length) {
      try {
        localStorage.setItem(publishedStorage, JSON.stringify([...published.current]));
      } catch {
        // Publication and recovery from this live session remain available.
      }
    }
    const messages = republish.current ? published.current.values() : changes;
    republish.current = false;
    try {
      for (const message of messages) instance.publish(message);
    } catch (problem) {
      if (transport !== 'ready') throw problem;
      setTransport('disconnected');
    }
  }, [localWaypoints, transport, publish]);

  const objects = useMemo(() => receivedObjects(frames), [frames]);
  return { ...objects, calStatus: transport === 'local' ? undefined : transport, calRejected };
}
