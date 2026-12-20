/**
 * Flux d'AIS réel dans FakeMS.
 *
 * Deux sources, deux entrées possibles :
 *  - un fichier `.nmea` local (chargeur de fichier),
 *  - le flux WebSocket Open Waters (`wss://ais.openwaters.io/v1/stream`,
 *    anonyme, sans clé API).
 *
 * Les phrases `!AIVDM` (brutes pour Open Waters, ligne par ligne pour un
 * fichier) sont routées dans le même parseur que la simulation
 * (`FragmentAssembler` → `AisTrackStore`) via les fonctions pures exposées ici
 * — testées unitairement sans DOM. Le hook React assemble tout cela côté UI.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { FragmentAssembler } from './ais';
import { AisTrackStore, hasValidPosition } from './aisTracks';
import type { SurfaceTrack } from './surfaceTracks';

const OPEN_WATERS_URL = 'wss://ais.openwaters.io/v1/stream';
// Open Waters: [[minLat, minLon, maxLat, maxLon]] (une bbox plate de 4 valeurs).
const OPEN_WATERS_BBOX = [[42.6, 5.6, 43.5, 7.2]] as const;
const OPEN_WATERS_SOURCE = 'openwaters';
const FILE_SOURCE = 'nmea-file';

/** Extrait les phrases NMEA d'un message entrant (cadre Open Waters JSON ou texte brut). */
export function nmeaPhrasesFromFrame(raw: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    /* texte brut — pas du JSON */
  }
  if (parsed && typeof parsed === 'object') {
    const nmea = (parsed as { nmea?: unknown }).nmea;
    if (Array.isArray(nmea)) return nmea.filter((p): p is string => typeof p === 'string');
    return [];
  }
  const trimmed = raw.trim();
  return trimmed.startsWith('!AIVDM') || trimmed.startsWith('!AIVDO') ? [trimmed] : [];
}

/** Ingère le texte NMEA d'un fichier, ligne par ligne, et retourne les tracks actives. */
export function ingestNmeaText(
  text: string,
  store: AisTrackStore,
  now: number,
  assembler: FragmentAssembler,
  source: string,
): SurfaceTrack[] {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const fix = assembler.ingest(trimmed);
    if (fix) store.ingest(fix, now, source);
  }
  return store.active(now);
}

/** Alimente la carte en navires AIS réels (fichier local et/ou flux Open Waters). */
export function useRealAis() {
  const storeRef = useRef<AisTrackStore | null>(null);
  if (!storeRef.current) storeRef.current = new AisTrackStore();
  const assemblerRef = useRef<FragmentAssembler | null>(null);
  if (!assemblerRef.current) assemblerRef.current = new FragmentAssembler();

  const lastFix=useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const [tracks, setTracks] = useState<SurfaceTrack[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);

  const refresh = useCallback(() => {
    const active=storeRef.current?.active(Date.now()) ?? [];
    setTracks(prev=>prev.length || active.length ? active : prev);
    if (wsRef.current && Date.now()-lastFix.current>120000) setError('No AIS positions for 120 s');
  }, []);

  const ingestSentences = useCallback(
    (sentences: string[], source: string) => {
      for (const sentence of sentences) {
        const fix = assemblerRef.current?.ingest(sentence);
        if (fix) {
          storeRef.current?.ingest(fix, Date.now(), source);
          if (hasValidPosition(fix)) {lastFix.current=Date.now();setError(null);}
        }
      }
      refresh();
    },
    [refresh],
  );

  /** Abonne le WebSocket à la bbox Open Waters et alimente le store à chaque diffusion. */
  const connect = useCallback(
    (url: string = OPEN_WATERS_URL) => {
      if (wsRef.current) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        setError('Cannot connect to AIS');
        return;
      }
      wsRef.current = ws;
      setIsConnecting(true);
      storeRef.current?.clear();
      assemblerRef.current=new FragmentAssembler();
      lastFix.current=Date.now();
      setTracks([]);
      setError(null);
      // L'abonnement n'est envoyé qu'une fois la socket ouverte : un envoi
      // pendant CONNECTING lèverait InvalidStateError.
      ws.onopen = () => {
        if (wsRef.current!==ws) return;
        try {
          ws.send(JSON.stringify({ type: 'subscribe', bbox: OPEN_WATERS_BBOX }));
          setIsConnecting(false);
          setIsConnected(true);
        } catch {
          setError('Open Waters subscription failed.');
          ws.close();
        }
      };
      ws.onmessage = (message) => {
        if (wsRef.current===ws) ingestSentences(nmeaPhrasesFromFrame(String(message.data)), OPEN_WATERS_SOURCE);
      };
      ws.onerror = () => {if (wsRef.current===ws) setError('AIS feed unavailable');};
      ws.onclose = () => {
        // Ne pas laisser la fermeture d'une ancienne socket effacer une
        // nouvelle connexion établie entre-temps.
        if (wsRef.current === ws) {
          wsRef.current = null;
          setIsConnecting(false);
          setError('AIS feed lost');
          setIsConnected(false);
        }
      };
    },
    [ingestSentences],
  );

  const disconnect = useCallback(() => {
    const ws=wsRef.current;
    wsRef.current=null;
    ws?.close();
    setError(null);
    setIsConnecting(false);
    setIsConnected(false);
    // Couper le lien arrête la réception mais conserve le magasin :
    // les pistes déjà acquises restent affichées et expirent par TTL (~120 s,
    // refresh() toutes les 1 s) au lieu de disparaître brutalement.
  }, []);

  /** Lit le texte d'un fichier `.nmea` local et ingère les positions qu'il contient. */
  const loadFile = useCallback(
    (text: string) => {
      disconnect();
      // Un fichier remplace entièrement la flotte affichée : magasin vide d'abord.
      storeRef.current?.clear();
      assemblerRef.current=new FragmentAssembler();
      const next=ingestNmeaText(text, storeRef.current!, Date.now(), assemblerRef.current, FILE_SOURCE);
      setTracks(next);
      if (!next.length) setError('No valid positions in file');
    },
    [disconnect],
  );

  // Expire les navires devenus silencieux (TTL ~120 s).
  useEffect(() => {
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Ferme le WebSocket au démontage.
  useEffect(() => () => disconnect(), [disconnect]);

  return { tracks, error, isConnected, isConnecting, connect, disconnect, loadFile };
}
