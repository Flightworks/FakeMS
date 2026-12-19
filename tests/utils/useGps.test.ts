import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDestinationPoint } from '../../utils/geo';
import { readFix, silenceMs, staleMs, useGps, type Fix } from '../../utils/useGps';

type Watch = {
  ok: (position: GeolocationPosition) => void;
  fail: (error: { code: number }) => void;
  cleared: boolean;
};

const position = (
  time: number, lat: number, speed: number | null = null, heading: number | null = null, accuracy = 5, lon = -4.49,
): GeolocationPosition => ({
  timestamp: time,
  coords: { latitude: lat, longitude: lon, accuracy, altitude: null, speed, heading },
} as GeolocationPosition);

describe('REAL ownship acquisition', () => {
  const watches: Watch[] = [];
  let mode: 'track' | 'deny' | 'timeout' = 'track';

  beforeEach(() => {
    watches.length = 0;
    mode = 'track';
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition(ok: Watch['ok'], fail: Watch['fail']) {
          const watch = { ok, fail, cleared: false };
          watches.push(watch);
          if (mode === 'deny') fail({ code: 1 });
          if (mode === 'timeout') fail({ code: 3 });
          return watches.length - 1;
        },
        clearWatch(id: number) { if (watches[id]) watches[id].cleared = true; },
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const active = () => watches.filter(watch => !watch.cleared);
  it('recovers motion through one fresh request despite repeated unavailable events', () => {
    let finish: Watch['ok'];
    const probe = vi.fn((ok:Watch['ok'])=>{finish=ok;});
    navigator.geolocation.getCurrentPosition = probe;
    const {result}=renderHook(()=>useGps(true));
    publish(48.39);
    for(let i=0;i<8;i++) {
      act(()=>active()[0].fail({code:2}));
      act(()=>vi.advanceTimersByTime(1000));
    }
    expect(probe).toHaveBeenCalledTimes(1);
    act(()=>finish(position(Date.now(),48.391)));
    expect(result.current.fix?.position.lat).toBe(48.391);
    expect(result.current.fix?.speed).toBeGreaterThan(0);
    expect(active()).toHaveLength(1);
  });

  it('does not renew the fix from duplicate callbacks or after permission denial',()=>{
    let finish: Watch['ok'];
    navigator.geolocation.getCurrentPosition=ok=>{finish=ok;};
    const {result}=renderHook(()=>useGps(true));
    const old=position(Date.now(),48.39);
    act(()=>active()[0].ok(old));
    for(let i=0;i<22;i++) {
      act(()=>vi.advanceTimersByTime(1000));
      act(()=>active()[0].ok(old));
    }
    expect(result.current.live).toBe(false);
    act(()=>active()[0].fail({code:1}));
    act(()=>finish(position(Date.now(),48.4)));
    expect(result.current.status).toContain('denied');
    expect(result.current.fix?.position.lat).toBe(48.39);
    expect(active()).toHaveLength(0);
  });

  function publish(lat: number, speed: number | null = null, heading: number | null = null, accuracy = 5, lon = -4.49) {
    act(() => { active().at(-1)?.ok(position(Date.now(), lat, speed, heading, accuracy, lon)); });
  }

  it('follows successive positions and derives ground track and speed when the device omits them', () => {
    const { result } = renderHook(() => useGps(true));
    publish(48.39);
    expect(result.current.fix).toMatchObject({ position: { lat: 48.39 }, speed: undefined, course: undefined });
    expect(result.current.live).toBe(true);
    act(() => { vi.advanceTimersByTime(5000); });
    publish(48.391);
    const fix = result.current.fix as Fix;
    expect(fix.position.lat).toBeCloseTo(48.391, 5);
    expect(fix.course).toBeCloseTo(0, 0);
    expect(fix.speed).toBeCloseTo(43.28, 0);
    act(() => { vi.advanceTimersByTime(1000); });
    publish(48.39102);
    expect(result.current.fix?.course).toBeCloseTo(0, 0);
    expect(result.current.fix?.speed).toBeCloseTo(43.28, 0);
    expect(result.current.fix?.position.lat).toBeCloseTo(48.39102, 5);
    act(() => { vi.advanceTimersByTime(staleMs + 1000); });
    publish(48.5);
    expect(result.current.fix?.position.lat).toBeCloseTo(48.5, 5);
    expect(result.current.fix?.course).toBeUndefined();
    expect(result.current.fix?.speed).toBeUndefined();
    expect(active()).toHaveLength(1);
  });

  it('keeps a reported stop free of an invented track and ignores a heading with no speed', () => {
    expect(readFix(position(1_000, 48.39, null, 150))?.course).toBeUndefined();
    const { result } = renderHook(() => useGps(true));
    publish(48.39, 0, 150);
    expect(result.current.fix).toMatchObject({ speed: 0, course: undefined });
    act(() => { vi.advanceTimersByTime(4000); });
    publish(48.39001, null, 90, 8);
    expect(result.current.fix).toMatchObject({ speed: 0, course: undefined });
    expect(result.current.fix?.position.lat).toBeCloseTo(48.39001, 5);
  });

  it('does not turn a coarse or absurd jump into a speed, and drops an older sample', () => {
    const { result } = renderHook(() => useGps(true));
    publish(48.39, null, null, 1500);
    act(() => { vi.advanceTimersByTime(10000); });
    publish(48.391, null, null, 1500);
    expect(result.current.fix).toMatchObject({ position: { lat: 48.391 }, speed: undefined, course: undefined });
    const held = result.current.fix?.time;
    act(() => { active().at(-1)?.ok(position((held ?? 0) - 1000, 10)); });
    expect(result.current.fix?.position.lat).toBeCloseTo(48.391, 5);
    act(() => { vi.advanceTimersByTime(1000); });
    publish(49.2);
    expect(result.current.fix?.position.lat).toBeCloseTo(49.2, 5);
    expect(result.current.fix?.speed).toBeUndefined();
    expect(result.current.fix?.course).toBeUndefined();
  });

  it('accepts a new coordinate that reuses the previous timestamp', () => {
    const { result } = renderHook(() => useGps(true));
    const stamp = Date.now();
    act(() => { active()[0].ok(position(stamp, 48.39)); });
    act(() => { active()[0].ok(position(stamp, 48.4)); });
    expect(result.current.fix?.position.lat).toBeCloseTo(48.4, 5);
    expect(result.current.fix?.course).toBeUndefined();
    expect(result.current.fix?.speed).toBeUndefined();
  });

  it('rearms one watch after silence and clears it across REAL and SIM', () => {
    const { result, rerender } = renderHook(({ on }: { on: boolean }) => useGps(on), { initialProps: { on: true } });
    publish(48.39);
    act(() => { vi.advanceTimersByTime(silenceMs); });
    expect(watches.length).toBeGreaterThan(1);
    expect(watches[0].cleared).toBe(true);
    expect(active()).toHaveLength(1);
    publish(48.4);
    expect(result.current.fix?.position.lat).toBeCloseTo(48.4, 5);
    expect(result.current.live).toBe(true);

    rerender({ on: false });
    expect(active()).toHaveLength(0);
    expect(result.current.fix).toBeNull();
    const parked = watches.length;
    act(() => { vi.advanceTimersByTime(20000); });
    expect(watches).toHaveLength(parked);

    rerender({ on: true });
    expect(active()).toHaveLength(1);
  });

  it('does not open another watch after a denial', () => {
    mode = 'deny';
    const { result } = renderHook(() => useGps(true));
    expect(result.current.status).toContain('Location denied');
    expect(result.current.live).toBe(false);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(watches).toHaveLength(1);
    expect(watches[0].cleared).toBe(true);
  });

  it('schedules one new watch after a timeout instead of spinning', () => {
    mode = 'timeout';
    renderHook(() => useGps(true));
    expect(watches).toHaveLength(1);
    expect(watches[0].cleared).toBe(true);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(watches).toHaveLength(2);
    act(() => { vi.advanceTimersByTime(500); });
    expect(watches).toHaveLength(2);
    expect(active()).toHaveLength(0);
  });

  it('accumulates a slow walk before publishing a track and prefers a device course', () => {
    const { result } = renderHook(() => useGps(true));
    publish(48.39, null, null, 10);
    for (const step of [1, 2]) {
      act(() => { vi.advanceTimersByTime(1000); });
      publish(48.39 + step * 0.00005, null, null, 10);
      expect(result.current.fix?.course).toBeUndefined();
    }
    act(() => { vi.advanceTimersByTime(1000); });
    publish(48.39 + 3 * 0.00005, null, null, 10);
    expect(result.current.fix?.course).toBeCloseTo(0, 0);
    expect(result.current.fix?.speed).toBeGreaterThan(5);

    act(() => { vi.advanceTimersByTime(5000); });
    publish(48.392, 5, 120);
    expect(result.current.fix?.course).toBe(120);
    expect(result.current.fix?.speed).toBeCloseTo(9.72, 1);
  });

  it('integrates a 1 m/s walk instead of clearing each short step as a stop', () => {
    const { result } = renderHook(() => useGps(true));
    let lat = 48.39;
    const lon = -4.49;
    publish(lat, null, null, 5, lon);
    for (let second = 1; second <= 16; second++) {
      lat = getDestinationPoint(lat, lon, 1, 0).lat;
      act(() => { vi.advanceTimersByTime(1000); });
      publish(lat, null, null, 5, lon);
      expect(result.current.fix?.speed).not.toBe(0);
      if (second === 8) {
        expect(result.current.fix?.position.lat).toBeCloseTo(lat, 5);
        expect(result.current.fix?.course).toBeUndefined();
        expect(result.current.fix?.speed).toBeUndefined();
      }
    }
    expect(result.current.fix?.course).toBeCloseTo(0, 0);
    expect(result.current.fix?.speed).toBeCloseTo(1.94, 1);
  });

  it('derives a course from an older anchor when the device reports speed only', () => {
    const { result } = renderHook(() => useGps(true));
    let lat = 48.39;
    const lon = -4.49;
    publish(lat, 5, null, 5, lon);
    expect(result.current.fix?.speed).toBeCloseTo(9.72, 1);
    expect(result.current.fix?.course).toBeUndefined();
    for (let second = 1; second <= 3; second++) {
      lat = getDestinationPoint(lat, lon, 5, 0).lat;
      act(() => { vi.advanceTimersByTime(1000); });
      publish(lat, 5, null, 5, lon);
      expect(result.current.fix?.speed).toBeCloseTo(9.72, 1);
      if (second < 3) expect(result.current.fix?.course).toBeUndefined();
    }
    expect(result.current.fix?.course).toBeCloseTo(0, 0);
    expect(result.current.fix?.position.lat).toBeCloseTo(lat, 5);
  });

  it('waits out a slow-walk interval before calling a hold a stop', () => {
    const { result } = renderHook(() => useGps(true));
    publish(48.39, null, null, 5);
    act(() => { vi.advanceTimersByTime(4000); });
    publish(48.39001, null, null, 5);
    expect(result.current.fix?.speed).toBeUndefined();
    expect(result.current.fix?.course).toBeUndefined();
    act(() => { vi.advanceTimersByTime(6000); });
    publish(48.39002, null, null, 5);
    expect(result.current.fix?.speed).toBe(0);
    expect(result.current.fix?.course).toBeUndefined();
  });
});
