import { useEffect, useState } from 'react';
import { geographicDisplayPosition, type UciWaypointMessage } from '@flightworks/sigma-contracts/uci-geographic';
import { createGeographicExchange, WAYPOINT_TOPIC } from '@flightworks/sigma-interop/geographic-exchange';
import { createOwpGeographicLink } from '@flightworks/sigma-interop/owp-geographic';
import { bootstrapPeerSystemId, fakeMsSystemId } from './geographicIdentity';
import type { DisplayWaypoint } from './waypoints';

const waypointDemoProducer = '4c09af13-87c1-4e5e-8919-a77199d5e6c0';

function displayWaypoint({ OpPoint }: UciWaypointMessage): DisplayWaypoint {
  const { MessageHeader, MessageData } = OpPoint;
  const { OpPointID, PointChoice } = MessageData;
  return {
    id: `uci:${MessageHeader.SystemID.UUID.toLowerCase()}:${OpPointID.UUID.toLowerCase()}`,
    label: OpPointID.DescriptiveLabel?.trim() ? OpPointID.DescriptiveLabel : 'Synthetic waypoint',
    position: geographicDisplayPosition(PointChoice.Point.Position.FixedPoint),
    provenance: 'received',
  };
}

/** Synthetic read-only waypoint overlay, enabled explicitly for the local demo. */
export function useOmsWaypoints(enabled = true): DisplayWaypoint[] {
  const [waypoints, setWaypoints] = useState<DisplayWaypoint[]>([]);

  useEffect(() => {
    if (!enabled || new URLSearchParams(window.location.search).get('sigma') !== 'oms'
      || typeof WebSocket === 'undefined') return;

    const endpoint = new URL('oms', new URL(import.meta.env.BASE_URL, window.location.origin));
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
    const link = createOwpGeographicLink({
      url: endpoint, serviceId: 'fakems-waypoints', receiveWaypointsOnly: true,
    });
    const exchange = createGeographicExchange(link, {
      systemId: fakeMsSystemId,
      acceptSource: source => source === waypointDemoProducer || source === bootstrapPeerSystemId,
    });
    const unsubscribe = exchange.subscribe(() => {
      setWaypoints(exchange.snapshot().flatMap(frame =>
        frame.topic === WAYPOINT_TOPIC ? [displayWaypoint(frame.message)] : []));
    });
    void link.ready.catch(() => exchange.close());

    return () => {
      unsubscribe();
      exchange.close();
      link.close();
    };
  }, [enabled]);

  return waypoints;
}
