import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

it('ignores acknowledgements before and after caching a proposal response', async () => {
  vi.stubEnv('MODE', 'bootstrap');
  const channels = new Map<string, Channel>();
  class Channel {
    constructor(name: string) { channels.set(name, this); }
    onmessage?: (event: { data: unknown }) => void;
    postMessage = vi.fn();
    close() {}
  }
  vi.stubGlobal('BroadcastChannel', Channel);
  try {
    const { useBootstrapGeography } = await import('../../utils/useBootstrapGeography');
    const apply = vi.fn();
    const { unmount } = renderHook(() => useBootstrapGeography(true, apply));
    try {
      const channel = channels.get('sigma.demo.waypoint-proposals.v1')!;
      const ids = { requestId: crypto.randomUUID(), id: crypto.randomUUID() };
      const deliver = (kind: string) => channel.onmessage!({ data: { ...ids, kind } });
      deliver('ack');
      expect(channel.postMessage).not.toHaveBeenCalled();
      deliver('proposal'); // Malformed requests still get a correlated rejection.
      expect(channel.postMessage).toHaveBeenCalledWith(expect.objectContaining({ ...ids, kind: 'ack', reason: 'invalid' }));
      deliver('ack');
      expect(channel.postMessage).toHaveBeenCalledTimes(1);
      deliver('proposal');
      expect(channel.postMessage).toHaveBeenCalledTimes(2);
      expect(apply).not.toHaveBeenCalled();
    } finally { unmount(); }
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
