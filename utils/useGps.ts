import { useEffect, useState } from 'react';
import { isGeoPosition } from '@flightworks/sigma-contracts';
import type { Position } from '../types';

export type Fix = {
  position: Position;
  time: number;
  accuracy: number;
  speed?: number;
  course?: number;
  altitude?: number;
};

export function readFix(raw: GeolocationPosition): Fix | null {
  const { latitude, longitude, accuracy, heading, speed, altitude } = raw.coords;
  const position = { lat: latitude, lon: longitude };
  if (!isGeoPosition(position) || !Number.isFinite(raw.timestamp) || !Number.isFinite(accuracy) || accuracy < 0) return null;
  return {
    position, time: raw.timestamp, accuracy,
    speed: Number.isFinite(speed) && speed >= 0 ? speed * 3600 / 1852 : undefined,
    course: Number.isFinite(heading) && heading >= 0 && heading < 360 && speed !== 0 ? heading : undefined,
    altitude: Number.isFinite(altitude) ? altitude / 0.3048 : undefined,
  };
}

export const staleMs = 20000;
export function useGps(enabled: boolean) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) { setFix(null); setError(''); return; }
    if (!window.isSecureContext || !navigator.geolocation) {
      setError(!window.isSecureContext ? 'Location requires HTTPS or localhost' : 'Location unavailable on this device');
      return;
    }
    let active = true;
    let watch: number | undefined;
    setError(attempt ? 'Acquiring GPS…' : '');
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    try {
      watch = navigator.geolocation.watchPosition(raw => {
        if (!active) return;
        const next = readFix(raw);
        if (!next) return;
        setNow(Date.now());
        setFix(prev => prev && next.time <= prev.time ? prev : next);
        setError('');
      }, problem => {
        if (!active) return;
        setError(problem.code === 1 ? 'Location denied · Allow in site settings'
          : problem.code === 3 ? 'GPS timed out' : 'Position unavailable');
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    } catch {
      setError('Location unavailable on this device');
    }
    return () => {
      active = false;
      window.clearInterval(clock);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    };
  }, [enabled, attempt]);
  const age = fix ? Math.max(0, Math.floor((now - fix.time) / 1000)) : null;
  const live = !!fix && !error && now - fix.time < staleMs;
  const status = error || (!fix ? 'Acquiring GPS…' : live ? 'GPS connected' : 'GPS stale');
  return { fix, live, status, age, retry: () => setAttempt(n => n + 1) };
}
