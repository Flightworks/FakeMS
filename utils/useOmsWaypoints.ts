import { useEffect, useMemo, useState } from 'react';
import { PLOT_TOPIC, type Plot } from '@flightworks/sigma-contracts';
import { createOmsWaypointFeed } from '@flightworks/sigma-interop/oms-waypoints';

export type OmsWaypoint = Extract<Plot, { kind: 'waypoint' }>;

interface WaypointUpdate {
  plot: OmsWaypoint;
  timestamp: number;
}

/** Synthetic read-only waypoint overlay, enabled explicitly for the local demo. */
export function useOmsWaypoints(): OmsWaypoint[] {
  const [updates, setUpdates] = useState<ReadonlyMap<string, WaypointUpdate>>(() => new Map());

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('sigma') !== 'oms'
      || typeof WebSocket === 'undefined') return;

    const endpoint = new URL('oms', new URL(import.meta.env.BASE_URL, window.location.origin));
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
    const feed = createOmsWaypointFeed({ url: endpoint, serviceId: 'fakems-waypoints' });
    const unsubscribe = feed.subscribe(PLOT_TOPIC, ({ plot, emittedAt }) => {
      if (plot.kind !== 'waypoint') return;
      const timestamp = Date.parse(emittedAt);
      setUpdates(previous => {
        const current = previous.get(plot.id);
        if (current && timestamp <= current.timestamp) return previous;
        const next = new Map(previous);
        next.set(plot.id, { plot, timestamp });
        return next;
      });
    });

    return () => {
      unsubscribe();
      feed.close();
    };
  }, []);

  return useMemo(() => Array.from(updates.values(), ({ plot }) => plot), [updates]);
}
