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

/** Origin is the course baseline. Still is the last point that left the stop circle. */
type Leg = { origin: Fix; still: Fix };

function begin(sample: Fix): { fix: Fix; leg: Leg } {
  return { fix: sample, leg: { origin: sample, still: sample } };
}

function projectFix(leg: Leg | null, sample: Fix, previous: Fix | null): { fix: Fix; leg: Leg } {
  if (!leg || sample.time <= leg.origin.time || sample.time - leg.origin.time > staleMs) {
    return begin(sample);
  }
  const origin = leg.origin;
  const dt = (sample.time - origin.time) / 1000;
  const meters = distanceBetween(origin.position.lat, origin.position.lon, sample.position.lat, sample.position.lon);
  const noise = Math.max(origin.accuracy, sample.accuracy);
  const geometricKt = meters / dt * knotsFromMetresPerSecond;
  if (sample.speed === 0) return { fix: { ...sample, course: undefined }, leg: { origin: sample, still: sample } };
  if (sample.speed !== undefined && sample.speed > 0 && sample.course !== undefined) return begin(sample);

  const beyondNoise = meters > Math.max(12, noise) && dt >= 1;
  if (beyondNoise && geometricKt <= maxTrackKt) {
    const course = bearingBetween(origin.position.lat, origin.position.lon, sample.position.lat, sample.position.lon);
    return {
      fix: {
        ...sample,
        speed: sample.speed !== undefined && sample.speed > 0 ? sample.speed : geometricKt,
        course: sample.course ?? course,
      },
      leg: { origin: sample, still: sample },
    };
  }
  // A spike can move the marker, but it is not a ground speed or a track.
  if (beyondNoise) return { fix: { ...sample, speed: sample.speed, course: sample.course }, leg: { origin: sample, still: sample } };

  // A 1 m/s walk moves less than the stop radius between one-second fixes.
  // Judge a stop from the last point that actually left that circle, and keep
  // the origin until the whole leg clears the track gate or the hold expires.
  const stopRadius = Math.max(4, noise * 0.25);
  const stillMeters = distanceBetween(leg.still.position.lat, leg.still.position.lon, sample.position.lat, sample.position.lon);
  const stillDt = (sample.time - leg.still.time) / 1000;
  const stopHold = stopRadius / courseSpeedMps + 1;
  const nextLeg = { origin, still: stillMeters > stopRadius ? sample : leg.still };
  const recent = previous && sample.time - previous.time <= staleMs
    ? { speed: previous.speed, course: previous.course }
    : { speed: undefined, course: undefined };
  // Device speed is shown at once. The origin stays so a missing heading can
  // still be derived once the leg is longer than the accuracy gate.
  if (sample.speed !== undefined && sample.speed > 0) {
    return { fix: { ...sample, course: recent.course }, leg: nextLeg };
  }
  const stopped = stillMeters <= stopRadius && stillDt >= stopHold && noise <= 30;
  if (stopped) return { fix: { ...sample, speed: 0, course: undefined }, leg: { origin: sample, still: sample } };
  // A carried zero is a stop. Once this leg leaves that circle, wait for a new track.
  const leftStop = meters > stopRadius && recent.speed === 0;
  return {
    fix: { ...sample, speed: leftStop ? undefined : recent.speed, course: leftStop ? undefined : recent.course },
    leg: nextLeg,
  };
}

export function acceptFix(previous: Fix | null, leg: Leg | null, raw: GeolocationPosition) {
  const sample = readFix(raw);
  if (!sample) return { fix: previous, leg };
  if (previous && sample.time < previous.time) return { fix: previous, leg };
  if (previous && sample.time === previous.time && samePlace(previous.position, sample.position)) {
    return { fix: previous, leg };
  }
  const base = leg && sample.time > leg.origin.time ? leg : null;
  return projectFix(base, sample, previous);
}

const watchOptions: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 };

export function useGps(enabled: boolean) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [attempt, setAttempt] = useState(0);
  const shown = useRef<Fix | null>(null);
  const leg = useRef<Leg | null>(null);

  useEffect(() => {
    if (!enabled) {
      shown.current = null;
      leg.current = null;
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
    let generation = 0;
    let lastProgress = Date.now();
    let pending = false;
    let lastProbe = 0;
    let lastEvent = Date.now();
    let restartTimer: number | undefined;

    const stop = () => {
      if (watch === undefined) return;
      navigator.geolocation?.clearWatch(watch);
      watch = undefined;
    };
    function receive(raw: GeolocationPosition) {
      if (!mounted || denied) return;
      const next = acceptFix(shown.current, leg.current, raw);
      // Repeated cached positions are not proof that the provider is alive.
      if (!next.fix || next.fix === shown.current) return;
      lastProgress = Date.now();
      shown.current = next.fix;
      leg.current = next.leg;
      setNow(lastProgress);
      setFix(next.fix);
      setError('');
    }
    function deny() {
      denied = true;
      stop();
      window.clearTimeout(restartTimer);
      setError('Location denied · Allow in site settings');
    }
    function probe() {
      if (pending || !navigator.geolocation.getCurrentPosition) return;
      pending = true;
      lastProbe = Date.now();
      try {
        navigator.geolocation.getCurrentPosition(raw => {
          pending = false;
          receive(raw);
        }, problem => {
          pending = false;
          if (mounted && problem.code === 1) deny();
        }, { ...watchOptions, timeout: 8000 });
      } catch { pending = false; }
    }
    const start = () => {
      stop();
      window.clearTimeout(restartTimer);
      restartTimer = undefined;
      const token = ++generation;
      lastEvent = Date.now();
      let rejected = false;
      try {
        const id = navigator.geolocation.watchPosition(raw => {
          if (token !== generation || !mounted || denied) return;
          const previous = shown.current;
          receive(raw);
          if (shown.current !== previous) {
            lastEvent = Date.now();
            window.clearTimeout(restartTimer);
            restartTimer = undefined;
          }
        }, problem => {
          if (token !== generation || !mounted || denied) return;
          rejected = true;
          if (problem.code === 1) return deny();
          setError(problem.code === 3 ? 'GPS timed out' : 'Position unavailable');
          if (restartTimer === undefined) {
            restartTimer = window.setTimeout(() => {
              if (mounted && !denied && document.visibilityState !== 'hidden') start();
              else restartTimer = undefined;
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
      if (!mounted || denied || document.visibilityState === 'hidden') return;
      // A watch can go silent after one fix or keep returning POSITION_UNAVAILABLE.
      // Keep one independent fresh request in flight even during watch retries.
      if (time - lastProgress >= 5000 && time - lastProbe >= 5000) probe();
      if (!denied && time - lastEvent >= silenceMs && restartTimer === undefined) start();
    }, 1000);
    const onVisible = () => {
      if (!mounted || denied || document.visibilityState !== 'visible') return;
      if (Date.now() - lastProgress >= 2000) { start(); if (!denied) probe(); }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    window.addEventListener('focus', onVisible);
    start();
    return () => {
      mounted = false;
      window.clearInterval(clock);
      if (restartTimer !== undefined) window.clearTimeout(restartTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
      window.removeEventListener('focus', onVisible);
      stop();
    };
  }, [enabled, attempt]);

  const denied = error.startsWith('Location denied');
  const age = fix ? Math.max(0, Math.floor((now - fix.time) / 1000)) : null;
  const live = !!fix && !denied && now - fix.time < staleMs;
  const status = denied ? error : !fix ? (error || 'Acquiring GPS…') : live ? 'GPS connected' : (error || 'GPS stale');
  return { fix, live, status, age, retry: () => setAttempt(n => n + 1) };
}
