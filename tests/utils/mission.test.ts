import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { durationLabel, prepareMission, sampleMission, useRehearsal } from '../../utils/mission';
import { sampleStops } from '../../utils/routes';
import type { LocalWaypoint } from '../../utils/waypoints';

function point(lon: number): LocalWaypoint {
  return { id: 'wp-' + lon, label: String(lon), position: { lat: 0, lon }, provenance: 'local' };
}

describe('local mission rehearsal', () => {
  afterEach(() => vi.useRealTimers());

  it('rejects unusable legs but supports returning to a previous stop', () => {
    expect(prepareMission('Empty', [])).toBeNull();
    expect(prepareMission('Single', [point(1)])).toBeNull();
    expect(prepareMission('Invalid', [point(0), point(181)])).toBeNull();
    expect(prepareMission('Repeat', [point(1), point(1)])).toBeNull();
    expect(prepareMission('Loop', [point(1), point(2), point(1)])?.legs).toHaveLength(2);
  });

  it('takes the short path across the date line, transitions exactly at a stop and clamps the finish', () => {
    const mission = prepareMission('Test', [point(179), point(-179), point(-178)])!;
    const turn = mission.legs[0].distanceNm;
    const midway = sampleMission(mission, turn / 2);
    expect(Math.abs(midway.position.lon)).toBeCloseTo(180, 5);
    expect(midway.heading).toBeCloseTo(90);
    expect(sampleMission(mission, turn)).toMatchObject({ index: 1, complete: false });
    expect(sampleMission(mission, mission.totalNm + 45)).toMatchObject({
      complete: true, remainingNm: 0, position: { lat: 0, lon: -178 },
    });
    expect(durationLabel(125)).toBe('01:02:30');
  });

  it('pauses, changes rate, finishes once, replays and leaves no running timer on exit', () => {
    vi.useFakeTimers();
    const mission = prepareMission('Exercise', sampleStops)!;
    const { result } = renderHook(useRehearsal);
    act(() => result.current.start(mission));
    act(() => vi.advanceTimersByTime(1000));
    const remaining = result.current.frame.remainingNm;
    expect(mission.totalNm - remaining).toBeCloseTo(1, 1);
    act(() => result.current.togglePause());
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.frame.remainingNm).toBe(remaining);
    act(() => { result.current.setRate(10); result.current.togglePause(); });
    act(() => vi.advanceTimersByTime(3000));
    expect(remaining - result.current.frame.remainingNm).toBeCloseTo(1, 1);
    act(() => vi.advanceTimersByTime(180000));
    expect(result.current.frame.complete).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    act(() => result.current.start(mission));
    expect(result.current.frame.remainingNm).toBe(mission.totalNm);
    act(() => result.current.exit());
    expect(result.current.frame).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
