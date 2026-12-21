import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlotEvent, PLOT_TOPIC } from '@flightworks/sigma-contracts';
import { BOOTSTRAP_PLOT_CHANNEL, createBroadcastPlotBus } from '@flightworks/sigma-interop';
import { EntityType, NavMode, type Entity, type SystemStatus } from '../../types';
import { getCommands, type CommandContext } from '../../utils/CommandRegistry';
import { EARTH_RADIUS } from '../../utils/geo';
import { SYNTHETIC_SURFACE_TRACKS } from '../../utils/surfaceTracks';
import { useExercisePlots } from '../../utils/useExercisePlots';
import { guidedStep, stepEntity, useSimulation, type Guidance } from '../../utils/useSimulation';

const ownship: Entity = {
  id: 'ownship', type: EntityType.OWNSHIP, label: 'VIPER', position: { lat: 0, lon: 0 },
  heading: 0, targetHeading: 0, speed: 100, targetSpeed: 100, turnRate: 3, acceleration: 5,
};

const mover: Entity = {
  id: 'en-1', type: EntityType.ENEMY, label: 'HOSTILE', position: { lat: 0, lon: 0 },
  heading: 0, targetHeading: 0, speed: 100, targetSpeed: 100,
};

const systems = (patch: Partial<SystemStatus> = {}): SystemStatus => ({
  radar: true, adsb: false, ais: false, eots: false, ...patch,
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/FakeMS/');
});

describe('simulation and real-mode stepping', () => {
  it('advances ownship only while the mode is SIM', () => {
    vi.useFakeTimers();
    const setOwnship = vi.fn();
    const sim = renderHook(() => useSimulation([], ownship, setOwnship, NavMode.SIM));
    expect(vi.getTimerCount()).toBe(1);
    act(() => { vi.advanceTimersByTime(400); });
    expect(setOwnship).toHaveBeenCalled();
    const stepped = setOwnship.mock.calls.at(-1)?.[0] as Entity;
    expect(stepped.position.lat).toBeGreaterThan(ownship.position.lat);
    expect(stepped.position.lon).toBeCloseTo(0, 6);
    sim.unmount();

    setOwnship.mockClear();
    const real = renderHook(() => useSimulation([], ownship, setOwnship, NavMode.REAL));
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(setOwnship).not.toHaveBeenCalled();
    real.unmount();
  });

  it('keeps stepping other entities after a switch to REAL and stops ownship there', () => {
    vi.useFakeTimers();
    const setOwnship = vi.fn();
    const view = renderHook(
      ({ mode }: { mode: NavMode }) => useSimulation([mover], ownship, setOwnship, mode),
      { initialProps: { mode: NavMode.SIM } },
    );
    act(() => { vi.advanceTimersByTime(300); });
    const callsAfterSim = setOwnship.mock.calls.length;
    const moved = view.result.current.entities[0].position.lat;
    expect(callsAfterSim).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(0);

    view.rerender({ mode: NavMode.REAL });
    act(() => { vi.advanceTimersByTime(500); });
    expect(setOwnship.mock.calls.length).toBe(callsAfterSim);
    expect(view.result.current.entities[0].position.lat).toBeGreaterThan(moved);
    view.unmount();
  });

  it('steers toward a distant waypoint, captures one inside 200 m, and lets a continuous turn win', () => {
    const north = { lat: 0.02, lon: 0 };
    const steered = stepEntity({ ...mover, heading: 90, targetHeading: 90, waypoints: [north] }, 1);
    expect(steered.targetHeading).toBeCloseTo(0, 5);
    expect(steered.heading).toBeCloseTo(87, 5);
    expect(steered.waypoints).toEqual([north]);

    const near = { lat: (100 / EARTH_RADIUS) * (180 / Math.PI), lon: 0 };
    const captured = stepEntity({ ...mover, heading: 90, targetHeading: 90, waypoints: [near, north] }, 1);
    expect(captured.waypoints).toEqual([north]);
    expect(captured.targetHeading).toBe(90);
    expect(captured.heading).toBe(90);

    const orbit = stepEntity({ ...mover, heading: 0, continuousTurn: 'R', waypoints: [north] }, 1);
    expect(orbit.heading).toBe(3);
    expect(orbit.targetHeading).toBe(3);
    expect(orbit.waypoints).toEqual([north]);
  });

  it('wraps a short turn through north and does not drive speed below zero', () => {
    expect(stepEntity({ ...mover, heading: 350, targetHeading: 10, turnRate: 3 }, 10).heading).toBe(10);
    expect(stepEntity({ ...mover, speed: 20, targetSpeed: 0, acceleration: 5 }, 10).speed).toBe(0);
    const stopped = { ...mover, speed: 0, targetSpeed: 0, waypoints: [{ lat: 1, lon: 0 }] };
    expect(stepEntity(stopped, 5)).toBe(stopped);
  });

  it('snaps onto a reached guidance point and leaves a distant point untouched', () => {
    let arrivals = 0;
    const close: Guidance = {
      destination: { lat: 1 / (EARTH_RADIUS * Math.PI / 180), lon: 0 },
      tactical: false,
      arrive: () => { arrivals += 1; },
    };
    const arrived = guidedStep({ ...ownship, speed: 30 }, close, 1);
    expect(arrivals).toBe(1);
    expect(arrived.position).toEqual(close.destination);
    expect(arrived.speed).toBe(0);
    expect(arrived.targetSpeed).toBe(0);

    const far: Guidance = { destination: { lat: 1, lon: 0 }, tactical: false, arrive: () => { arrivals += 1; } };
    const enroute = guidedStep(ownship, far, 1);
    expect(arrivals).toBe(1);
    expect(enroute.position).not.toEqual(far.destination);
    expect(enroute.speed).toBeGreaterThan(0);
  });
});

describe('mode commands and the exercise bus', () => {
  const context = (mode: NavMode, toggleNavMode: () => void): CommandContext => ({
    entities: [ownship], ownship, systems: systems(), setMapMode: vi.fn(), toggleSystem: vi.fn(),
    panTo: vi.fn(), history: [], openDocument: vi.fn(), ownshipNavMode: mode, toggleNavMode,
    selectEntity: vi.fn(),
  });

  it('requests a mode change only when the scratchpad command names the other mode', () => {
    const toggle = vi.fn();
    getCommands('NAV REAL', context(NavMode.REAL, toggle)).find(command => command.id === 'nav-mode-real')?.action();
    getCommands('nav   sim', context(NavMode.SIM, toggle)).find(command => command.id === 'nav-mode-sim')?.action();
    expect(toggle).not.toHaveBeenCalled();
    getCommands('  NAV SIM  ', context(NavMode.REAL, toggle)).find(command => command.id === 'nav-mode-sim')?.action();
    getCommands('NAV REAL', context(NavMode.SIM, toggle)).find(command => command.id === 'nav-mode-real')?.action();
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(getCommands('REAL', context(NavMode.SIM, toggle)).some(command => command.id === 'nav-mode-real')).toBe(false);
  });

  it('does not publish exercise plots in REAL, and publishes surface plots only when AIS is on', async () => {
    const heard: string[] = [];
    const spy = createBroadcastPlotBus({ channelName: BOOTSTRAP_PLOT_CHANNEL });
    spy.subscribe(PLOT_TOPIC, event => { heard.push(event.plot.kind + ':' + event.plot.id); });
    const surface = SYNTHETIC_SURFACE_TRACKS[0];
    const real = renderHook(() => useExercisePlots(true, true, ownship, [surface, mover], systems({ ais: true }), () => {}));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    expect(heard).toEqual([]);
    real.unmount();

    heard.length = 0;
    const sim = renderHook(() => useExercisePlots(true, false, ownship, [surface, mover], systems(), () => {}));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    expect(heard.some(item => item.startsWith('air-track:fakems/ownship'))).toBe(true);
    expect(heard.some(item => item.startsWith('air-track:fakems/en-1'))).toBe(true);
    expect(heard.some(item => item.includes('ais-vessel'))).toBe(false);
    sim.unmount();

    heard.length = 0;
    const shown = renderHook(() => useExercisePlots(true, false, ownship, [surface], systems({ ais: true, radar: false }), () => {}));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    expect(heard.some(item => item === `ais-vessel:fakems/${surface.id}`)).toBe(true);
    shown.unmount();
    spy.close();
  });

  it('accepts a fresh synthetic sensor plot and ignores a stale or unclassified one', async () => {
    const view = renderHook(() => useExercisePlots(true, false, ownship, [], systems(), () => {}));
    const bus = createBroadcastPlotBus();
    const now = new Date().toISOString();
    const uuid = '12345678-1234-4234-8234-123456789abc';
    const plot = {
      source: 'synthetic' as const, id: `sensors/suspect/42/${uuid}`, label: 'RX 42',
      position: { lat: 1.5, lon: 2.5 }, kind: 'ais-vessel' as const, mmsi: '123456789',
      observedAt: now, speedKt: 14, courseDeg: 180,
    };
    bus.publish(createPlotEvent(plot, crypto.randomUUID(), now));
    bus.publish(createPlotEvent({ ...plot, id: 'sensors/friend/7/' + uuid, speedKt: 1000 }, crypto.randomUUID(), now));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 700)); });
    expect(view.result.current.tracks).toHaveLength(1);
    expect(view.result.current.tracks[0]).toMatchObject({
      id: plot.id, classification: 'suspect', trackNumber: 42, received: true, speed: 14, heading: 180,
    });
    view.unmount();
    bus.close();
  });
});
