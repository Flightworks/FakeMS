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

class FakeWebSocket {
  url = '';
  readyState = WebSocket.OPEN;
  static OPEN = 1;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  send = vi.fn();
  close = vi.fn();
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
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

  it('se connecte, s’abonne à la bbox Toulon, reçoit un événement et affiche la track', () => {
    render(<HookCmp />);
    expect(screen.getByTestId('tracks').textContent).toBe('0');
    fireEvent.click(screen.getByTestId('conn'));
    const ws = FakeWebSocket.instances[0];
    expect(ws).toBeDefined();
    expect(ws.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'subscribe', bbox: [[42.6, 5.6, 43.5, 7.2]] }),
    );
    act(() => ws.simulate(JSON.stringify({
      type: 'event', msg_type: 'PositionReport', mmsi: 228123456, lat: 43.11, lon: 5.93,
      sog: 12.2, cog: 45.2, heading: 118,
      nmea: ['!AIVDM,1,1,,B,15M67FC000G?ufbE`FepT@3n00Sa,0*5C'],
    })));
    expect(screen.getByTestId('tracks').textContent).toBe('1');
    expect(screen.getByTestId('error').textContent).toBe('-');
  });

  it('enregistre un handler d’erreur pour signaler une coupure', () => {
    render(<HookCmp />);
    fireEvent.click(screen.getByTestId('conn'));
    expect(FakeWebSocket.instances[0].onerror).toBeTypeOf('function');
  });

  it('déconnecte proprement', () => {
    render(<HookCmp />);
    fireEvent.click(screen.getByTestId('conn'));
    fireEvent.click(screen.getByTestId('disc'));
    expect(FakeWebSocket.instances[0].close).toHaveBeenCalled();
  });
});

describe('fixture publique public/samples/ais-demo.nmea', () => {
  it('ingère les 10 lignes et produit 5 tracks nommées au large de Toulon', () => {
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
