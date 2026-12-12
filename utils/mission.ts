import { useEffect, useState } from 'react';
import { bearingBetween, EARTH_RADIUS } from './geo';
import { navigationLeg } from './navigation';
import type { LocalWaypoint } from './waypoints';
import type { Position } from '../types';

export const rehearsalSpeedKt = 120;

interface Leg {
  from: LocalWaypoint;
  to: LocalWaypoint;
  startNm: number;
  distanceNm: number;
  bearing: number;
}

export interface Mission {
  name: string;
  legs: Leg[];
  totalNm: number;
}

export function prepareMission(name: string, stops: LocalWaypoint[]): Mission | null {
  if (stops.length < 2) return null;
  let totalNm = 0;
  const legs: Leg[] = [];
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1];
    const to = stops[i];
    const leg = navigationLeg(from.position, to.position, rehearsalSpeedKt);
    if (!leg || leg.bearingDeg === null || !Number.isFinite(leg.distanceNm)) return null;
    legs.push({ from, to, startNm: totalNm, distanceNm: leg.distanceNm, bearing: leg.bearingDeg });
    totalNm += leg.distanceNm;
  }
  return { name, legs, totalNm };
}

// Sample a great-circle leg from its fixed start. No cumulative drift or missed turns at high playback rates.
function positionOnLeg(leg: Leg, distanceNm: number): Position {
  const rad = Math.PI / 180;
  const lat = leg.from.position.lat * rad;
  const course = leg.bearing * rad;
  const arc = distanceNm * 1852 / EARTH_RADIUS;
  const sinLat = Math.sin(lat) * Math.cos(arc) + Math.cos(lat) * Math.sin(arc) * Math.cos(course);
  const delta = Math.atan2(Math.sin(course) * Math.sin(arc) * Math.cos(lat), Math.cos(arc) - Math.sin(lat) * sinLat);
  return { lat: Math.asin(Math.max(-1, Math.min(1, sinLat))) / rad,
    lon: (leg.from.position.lon + delta / rad + 540) % 360 - 180 };
}

export function sampleMission(mission: Mission, flownNm: number) {
  const { legs, totalNm } = mission;
  const complete = flownNm >= totalNm;
  const index = complete ? legs.length - 1 : legs.findIndex(leg => flownNm < leg.startNm + leg.distanceNm);
  const leg = legs[index];
  const end = leg.to.position;
  const position = complete ? end : positionOnLeg(leg, flownNm - leg.startNm);
  const heading = complete ? leg.bearing : bearingBetween(position.lat, position.lon, end.lat, end.lon);
  return { mission, index, leg, position, heading, complete, remainingNm: totalNm - Math.min(flownNm, totalNm) };
}

export function durationLabel(distanceNm: number) {
  const seconds = Math.round(distanceNm * 3600 / rehearsalSpeedKt);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export function useRehearsal() {
  const [mission, setMission] = useState<Mission | null>(null);
  const [flownNm, setFlownNm] = useState(0);
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState(30);
  const frame = mission && sampleMission(mission, flownNm);
  const running = mission && !paused && !frame.complete;

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = now - last;
      last = now;
      setFlownNm(previous => Math.min(mission.totalNm, previous + elapsed * rate * rehearsalSpeedKt / 3600000));
    }, 1000 / 30);
    return () => clearInterval(timer);
  }, [mission, running, rate]);

  return {
    frame, rate, setRate, paused,
    togglePause: () => setPaused(previous => !previous),
    start: (plan: Mission) => {
      setMission(plan);
      setFlownNm(0);
      setPaused(false);
    },
    exit: () => setMission(null),
  };
}
