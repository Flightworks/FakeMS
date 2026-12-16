import { useEffect, useRef, useState } from 'react';
import { isGeoPosition } from '@flightworks/sigma-contracts';
import type { Position } from '../types';
import { bearingBetween, distanceBetween } from './geo';

export type Fix = {
  position: Position;
  time: number;
  accuracy: number;
  speed?: number;
  course?: number;
  altitude?: number;
};

const knotsFromMetresPerSecond = 3600 / 1852;
const courseSpeedMps = 0.5;

export function readFix(raw: GeolocationPosition): Fix | null {
  const { latitude, longitude, accuracy, heading, speed, altitude } = raw.coords;
  const position = { lat: latitude, lon: longitude };
  if (!isGeoPosition(position) || !Number.isFinite(raw.timestamp) || !Number.isFinite(accuracy) || accuracy < 0) return null;
  // coords.heading is only a ground track when the device also reports motion.
  // A compass-like heading, or any heading at rest, must not become COG.
  const moving = Number.isFinite(speed) && speed > courseSpeedMps;
  return {
    position, time: raw.timestamp, accuracy,
    speed: Number.isFinite(speed) && speed >= 0 ? speed * knotsFromMetresPerSecond : undefined,
    course: moving && Number.isFinite(heading) && heading >= 0 && heading < 360 ? heading : undefined,
    altitude: Number.isFinite(altitude) ? altitude / 0.3048 : undefined,
  };
}

export const staleMs = 20000;
/** Re-arm a watch that has gone quiet, before a good fix is marked stale. */
export const silenceMs = 12000;
const maxTrackKt = 450;

function samePlace(a: Position, b: Position) {
  return Math.abs(a.lat - b.lat) < 1e-8 && Math.abs(a.lon - b.lon) < 1e-8;
}

function projectFix(anchor: Fix | null, sample: Fix, previous: Fix | null): { fix: Fix; anchor: Fix } {
  if (!anchor || sample.time <= anchor.time || sample.time - anchor.time > staleMs) {
    return { fix: sample, anchor: sample };
  }
  const dt = (sample.time - anchor.time) / 1000;
  const meters = distanceBetween(anchor.position.lat, anchor.position.lon, sample.position.lat, sample.position.lon);
  const noise = Math.max(anchor.accuracy, sample.accuracy);
  const geometricKt = meters / dt * knotsFromMetresPerSecond;
  if (sample.speed === 0) return { fix: { ...sample, course: undefined }, anchor: sample };
  if (sample.speed !== undefined && sample.speed > 0 && sample.course !== undefined) return { fix: sample, anchor: sample };

  const beyondNoise = meters > Math.max(12, noise) && dt >= 1;
  if (beyondNoise && geometricKt <= maxTrackKt) {
    const course = bearingBetween(anchor.position.lat, anchor.position.lon, sample.position.lat, sample.position.lon);
    return {
      fix: {
        ...sample,
        speed: sample.speed !== undefined && sample.speed > 0 ? sample.speed : geometricKt,
        course: sample.course ?? course,
      },
      anchor: sample,
    };
  }
  // A spike can move the marker, but it is not a ground speed or a track.
  if (beyondNoise) return { fix: { ...sample, speed: sample.speed, course: sample.course }, anchor: sample };
  if (sample.speed !== undefined && sample.speed > 0) return { fix: { ...sample, course: undefined }, anchor: sample };
  const stopped = meters <= Math.max(4, noise * 0.25) && noise <= 30 && dt >= 2;
  if (stopped) return { fix: { ...sample, speed: 0, course: undefined }, anchor: sample };
  // Keep the anchor so a slow walk can grow past the accuracy gate.
  // A recent track stays on the readout until a stop, a new leg, or a gap replaces it.
  const carried = previous && sample.time - previous.time <= staleMs
    ? { speed: previous.speed, course: previous.course }
    : { speed: undefined, course: undefined };
  return { fix: { ...sample, speed: carried.speed, course: carried.course }, anchor };
}

export function acceptFix(previous: Fix | null, anchor: Fix | null, raw: GeolocationPosition) {
  const sample = readFix(raw);
  if (!sample) return { fix: previous, anchor };
  if (previous && sample.time < previous.time) return { fix: previous, anchor };
  if (previous && sample.time === previous.time && samePlace(previous.position, sample.position)) {
    return { fix: previous, anchor };
  }
  const base = anchor && sample.time > anchor.time ? anchor : null;
  return projectFix(base, sample, previous);
}

const watchOptions: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 };

export function useGps(enabled: boolean) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [attempt, setAttempt] = useState(0);
  const shown = useRef<Fix | null>(null);
  const anchor = useRef<Fix | null>(null);

  useEffect(() => {
    if (!enabled) {
      shown.current = null;
      anchor.current = null;
      setFix(null);
      setError('');
      return;
    }
    if (!window.isSecureContext || !navigator.geolocation) {
      setError(!window.isSecureContext ? 'Location requires HTTPS or localhost' : 'Location unavailable on this device');
      return;
    }
    let mounted = true;
    let watch: number | undefined;
    let denied = false;
    let received = false;
    let lastEvent = Date.now();
    let restartTimer: number | undefined;

    const stop = () => {
      if (watch === undefined) return;
      navigator.geolocation?.clearWatch(watch);
      watch = undefined;
    };
    const start = () => {
      stop();
      lastEvent = Date.now();
      let rejected = false;
      try {
        const id = navigator.geolocation.watchPosition(raw => {
          if (!mounted) return;
          received = true;
          lastEvent = Date.now();
          if (restartTimer !== undefined) window.clearTimeout(restartTimer);
          restartTimer = undefined;
          const next = acceptFix(shown.current, anchor.current, raw);
          if (!next.fix) return;
          shown.current = next.fix;
          anchor.current = next.anchor;
          setNow(Date.now());
          setFix(next.fix);
          setError('');
        }, problem => {
          if (!mounted) return;
          rejected = true;
          lastEvent = Date.now();
          if (problem.code === 1) {
            denied = true;
            if (restartTimer !== undefined) window.clearTimeout(restartTimer);
            restartTimer = undefined;
            setError('Location denied · Allow in site settings');
            return;
          }
          setError(problem.code === 3 ? 'GPS timed out' : 'Position unavailable');
          if (restartTimer === undefined) {
            restartTimer = window.setTimeout(() => {
              restartTimer = undefined;
              if (mounted && !denied) start();
            }, 1000);
          }
        }, watchOptions);
        watch = id;
        if (rejected || !mounted) stop();
      } catch {
        denied = true;
        setError('Location unavailable on this device');
      }
    };

    setError(attempt ? 'Acquiring GPS…' : '');
    const clock = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (!mounted || denied || !received || document.visibilityState === 'hidden') return;
      if (time - lastEvent >= silenceMs) start();
    }, 1000);
    const onVisible = () => {
      if (!mounted || denied || document.visibilityState !== 'visible') return;
      if (Date.now() - lastEvent >= 2000) start();
    };
    document.addEventListener('visibilitychange', onVisible);
    start();
    return () => {
      mounted = false;
      window.clearInterval(clock);
      if (restartTimer !== undefined) window.clearTimeout(restartTimer);
      document.removeEventListener('visibilitychange', onVisible);
      stop();
    };
  }, [enabled, attempt]);

  const denied = error.startsWith('Location denied');
  const age = fix ? Math.max(0, Math.floor((now - fix.time) / 1000)) : null;
  const live = !!fix && !denied && now - fix.time < staleMs;
  const status = denied ? error : !fix ? (error || 'Acquiring GPS…') : live ? 'GPS connected' : (error || 'GPS stale');
  return { fix, live, status, age, retry: () => setAttempt(n => n + 1) };
}
