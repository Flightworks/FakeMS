import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useRealAis, ingestNmeaText, nmeaPhrasesFromFrame } from '../../utils/useRealAis';
import { AisTrackStore } from '../../utils/aisTracks';
import { FragmentAssembler } from '../../utils/ais';

// --- fonctions pures (testables sans DOM) --------------------------------

describe('nmeaPhrasesFromFrame', () => {
  it('extrait les phrases NMEA d’un événement Open Waters', () => {
    const frame = JSON.stringify({
      type: 'event', msg_type: 'PositionReport', mmsi: 228123456,
      nmea: ['!AIVDM,1,1,,A,15M67FC000G?ufbE`FepT@3n00Sa,0*5C'],
    });
    expect(nmeaPhrasesFromFrame(frame)).toEqual([
      '!AIVDM,1,1,,A,15M67FC000G?ufbE`FepT@3n00Sa,0*5C',
    ]);
  });

  it('renvoie le texte brut quand c’est déjà une phrase NMEA', () => {
    expect(nmeaPhrasesFromFrame('!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B')).toEqual([
      '!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B',
    ]);
  });

  it('ignore un cadre invalide', () => {
    expect(nmeaPhrasesFromFrame('garbage')).toEqual([]);
    expect(nmeaPhrasesFromFrame(JSON.stringify({ type: 'welcome', role: 'anonymous' }))).toEqual([]);
  });
});

describe('ingestNmeaText', () => {
  it('ingère plusieurs lignes et expose les tracks actives', () => {
    const store = new AisTrackStore();
    const assembler = new FragmentAssembler();
    const now = 1_700_000_000_000;
    const text = [
      '!AIVDM,1,1,,A,13HO2b@01r0K9CPHc6P1i3dH0000,0*1B',
      '!AIVDM,1,1,,A,13HOBC@03h0K?:PHaAD72;4d0000,0*65',
      '!GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47',
    ].join('\n');
    const tracks = ingestNmeaText(text, store, now, assembler, 'nmea');
    expect(tracks).toHaveLength(2);
    expect(tracks.map((t) => t.id)).toEqual(['ais-227001001', 'ais-227005005']);
    expect(tracks.every((t) => t.metadata?.sensor === 'AIS')).toBe(true);
  });
});

// --- hook React ----------------------------------------------------------

// Double fidèle du cycle de vie d'une WebSocket : l'état initial est
// CONNECTING ; tout envoi pendant cet état lève InvalidStateError (comme le
// vrai navigateur). `open()` simule l'ouverture réelle de la socket.
class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  url = '';
  readyState: number = FakeWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onclose: (() => void) | null = null;
  send = vi.fn((data: string) => {
    if (this.readyState !== FakeWebSocket.OPEN) {
      throw new Error('InvalidStateError: send() avant ouverture');
    }
    return data;
  });
  close = vi.fn(() => {
    this.readyState = FakeWebSocket.CLOSED;
  });
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  open() {
    if (this.readyState !== FakeWebSocket.CONNECTING) {
      throw new Error('open(): socket déjà ouverte');
    }
    this.readyState = FakeWebSocket.OPEN;
    if (this.onopen) this.onopen();
  }
  simulate(data: string) {
    if (this.onmessage) this.onmessage({ data } as any);
  }
}

function HookCmp() {
  const { tracks, error, isConnected, connect, disconnect, loadFile } = useRealAis();
  return (
    <div>
      <div data-testid="tracks">{tracks.length}</div>
      <div data-testid="error">{error ?? '-'}</div>
      <button data-testid="conn" disabled={isConnected} onClick={() => connect('wss://ais.openwaters.io/v1/stream')}>
        connect
      </button>
      <button data-testid="disc" disabled={!isConnected} onClick={disconnect}>
        disconnect
      </button>
      <input
        data-testid="file"
        type="file"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) loadFile(await f.text());
        }}
      />
    </div>
  );
}

const BBOX_Toulon = JSON.stringify({ type: 'subscribe', bbox: [[42.6, 5.6, 43.5, 7.2]] });

describe('useRealAis hook', () => {
  let orig: any;

  beforeEach(() => {
    FakeWebSocket.instances.length = 0;
    orig = globalThis.WebSocket;
    (globalThis as any).WebSocket = FakeWebSocket as any;
  });

  afterEach(() => {
    (globalThis as any).WebSocket = orig;
  });

  it('démarre en CONNECTING sans envoyer, puis s’abonne à la bbox dès l’ouverture', () => {
    render(<HookCmp />);
    expect(screen.getByTestId('tracks').textContent).toBe('0');
    fireEvent.click(screen.getByTestId('conn'));
    const ws = FakeWebSocket.instances[0];
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(FakeWebSocket.CONNECTING);
    // Aucun envoi tant que la socket n'est pas ouverte (sinon InvalidStateError).
    expect(ws.send).not.toHaveBeenCalled();
    act(() => ws.open());
    // Un seul abonnement, après ouverture.
    expect(ws.send).toHaveBeenCalledTimes(1);
    expect(ws.send).toHaveBeenCalledWith(BBOX_Toulon);
    expect((screen.getByTestId('conn') as HTMLButtonElement).disabled).toBe(true);
    // Réception d'une piste : la carte s'enrichit sans erreur.
    act(() => ws.simulate(JSON.stringify({
      type: 'event', msg_type: 'PositionReport', mmsi: 228123456, lat: 43.11, lon: 5.93,
      sog: 12.2, cog: 45.2, heading: 118,
      nmea: ['!AIVDM,1,1,,B,15M67FC000G?ufbE`FepT@3n00Sa,0*5C'],
    })));
    expect(screen.getByTestId('tracks').textContent).toBe('1');
    expect(screen.getByTestId('error').textContent).toBe('-');
  });

  it('n’ouvre qu’une seule connexion malgré plusieurs appels à connect', () => {
    render(<HookCmp />);
    fireEvent.click(screen.getByTestId('conn'));
    fireEvent.click(screen.getByTestId('conn'));
    fireEvent.click(screen.getByTestId('conn'));
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('enregistre un handler d’erreur pour signaler une coupure', () => {
    render(<HookCmp />);
    fireEvent.click(screen.getByTestId('conn'));
    expect(FakeWebSocket.instances[0].onerror).toBeTypeOf('function');
  });

  it('déconnecte proprement et repasse à l’état déconnecté', () => {
    render(<HookCmp />);
    fireEvent.click(screen.getByTestId('conn'));
    const ws = FakeWebSocket.instances[0];
    act(() => ws.open());
    expect((screen.getByTestId('disc') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('disc'));
    expect(ws.close).toHaveBeenCalled();
    // La fermeture réelle (onclose) remet le hook à l'état déconnecté.
    act(() => ws.onclose?.());
    expect((screen.getByTestId('conn') as HTMLButtonElement).disabled).toBe(false);
  });

  it('garde les pistes après coupure puis les expire après le TTL', () => {
    vi.useFakeTimers();
    try {
      render(<HookCmp />);
      fireEvent.click(screen.getByTestId('conn'));
      const ws = FakeWebSocket.instances[0];
      act(() => ws.open());
      act(() => ws.simulate(JSON.stringify({
        type: 'event', msg_type: 'PositionReport', mmsi: 228123456, lat: 43.11, lon: 5.93,
        sog: 12.2, cog: 45.2, heading: 118,
        nmea: ['!AIVDM,1,1,,B,15M67FC000G?ufbE`FepT@3n00Sa,0*5C'],
      })));
      expect(screen.getByTestId('tracks').textContent).toBe('1');
      fireEvent.click(screen.getByTestId('disc'));
      expect(ws.close).toHaveBeenCalled();
      // La socket est fermée mais la piste reste visible jusqu'à son TTL.
      expect(screen.getByTestId('tracks').textContent).toBe('1');
      act(() => vi.advanceTimersByTime(120_000));
      expect(screen.getByTestId('tracks').textContent).toBe('0');
    } finally {
      vi.useRealTimers();
    }
  });

  it('peut se reconnecter après une fermeture (la fermeture d’une ancienne socket n’est pas celle de la nouvelle)', () => {
    render(<HookCmp />);
    fireEvent.click(screen.getByTestId('conn'));
    const first = FakeWebSocket.instances[0];
    act(() => first.open());
    fireEvent.click(screen.getByTestId('disc'));
    act(() => first.onclose?.());
    fireEvent.click(screen.getByTestId('conn'));
    expect(FakeWebSocket.instances).toHaveLength(2);
    const second = FakeWebSocket.instances[1];
    expect((screen.getByTestId('conn') as HTMLButtonElement).disabled).toBe(false);
    act(() => second.open());
    expect((screen.getByTestId('conn') as HTMLButtonElement).disabled).toBe(true);
    // La fermeture tardive de l'ancienne socket ne doit pas déconnecter l'état.
    act(() => first.onclose?.());
    expect((screen.getByTestId('conn') as HTMLButtonElement).disabled).toBe(true);
    expect(new Set(FakeWebSocket.instances.map((w) => w.url))).toEqual(
      new Set(['wss://ais.openwaters.io/v1/stream']),
    );
  });
});

describe('fixture publique public/samples/ais-demo.nmea', () => {
  it('ingère positions + type 5 multipartites et produit 5 tracks nommées au large de Toulon', () => {
    const text = readFileSync(resolve('public/samples/ais-demo.nmea'), 'utf8');
    const store = new AisTrackStore();
    const now = Date.now();
    ingestNmeaText(text, store, now, new FragmentAssembler(), 'nmea-file');
    const list = store.active(now);
    expect(list).toHaveLength(5);
    expect(list.map((t) => t.trackNumber).sort()).toEqual(
      [227001001, 227002002, 227003003, 227004004, 227005005],
    );
    expect(list.map((t) => t.label).sort()).toEqual(
      ['SIM BARGE 04', 'SIM CARGO 01', 'SIM FERRY 02', 'SIM PILOT 05', 'SIM TUG 03'],
    );
    const byMmsi = new Map(list.map((t) => [t.trackNumber, t]));
    expect(byMmsi.get(227001001)?.position.lat).toBeCloseTo(43.12, 6);
    expect(byMmsi.get(227001001)?.position.lon).toBeCloseTo(5.93, 6);
    expect(byMmsi.get(227005005)?.label).toBe('SIM PILOT 05');
  });
});
