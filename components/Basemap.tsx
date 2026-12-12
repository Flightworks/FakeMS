import { memo, useEffect, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import atlasUrl from './earth.bin?url';

type Shape = [string, [number, number, number, number], number[][]];
type Place = [number, number, string, number];
type Atlas = Map<number, [Shape[], Place[]]>;
const cellSize = 256 * 2 ** (16 - 6);

// Index the decoded data once. The SDK's minimum zoom is 6, so a rendered
// tile always fits in one cell. Include labels that reach across cell edges.
function indexAtlas([shapes, places]: [Shape[], Place[]]): Atlas {
  const cells: Atlas = new Map();
  function insert([left, top, right, bottom]: number[], add: (cell: [Shape[], Place[]]) => void) {
    for (let x = Math.floor(left / cellSize); x <= Math.floor(right / cellSize); x++) {
      for (let y = Math.floor(top / cellSize); y <= Math.floor(bottom / cellSize); y++) {
        const key = y * 100 + x;
        if (!cells.has(key)) cells.set(key, [[], []]);
        add(cells.get(key)!);
      }
    }
  }
  for (const shape of shapes) insert(shape[1], cell => cell[0].push(shape));
  for (const place of places) {
    const [x, y] = place;
    insert([x - 112640, y - 20480, x + 112640, y + 20480], cell => cell[1].push(place));
  }
  return cells;
}
let pending: Promise<Atlas> | undefined;

// Local Natural Earth overview underneath street tiles. The browser only needs
// the bundled asset to draw the simulation, including a disconnected relaunch.
function loadAtlas(): Promise<Atlas> {
  return pending ??= fetch(atlasUrl).then(async response => {
    if (!response.ok || !response.body) throw new Error('Missing local atlas');
    const data = response.body.pipeThrough(new DecompressionStream('gzip'));
    return indexAtlas(await new Response(data).json());
  });
}

const colors: Record<string, string> = {
  land: '#1e3036', urban: '#293940', water: '#081927', river: '#285e7b',
  highway: '#81775e', road: '#475860',
};

class AtlasLayer extends L.GridLayer {
  constructor(private atlas: Atlas) {
    super({ className: 'fakems-offline-grid', zIndex: 1, keepBuffer: 1 });
  }
  createTile(coords: L.Coords) {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = 256 * ratio;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = colors.water;
    ctx.fillRect(0, 0, 256, 256);
    // Atlas coordinates are Web Mercator world pixels at z16, delta encoded per path.
    const scale = 2 ** (coords.z - 16);
    const left = coords.x * 256 / scale;
    const top = coords.y * 256 / scale;
    const right = left + 256 / scale;
    const bottom = top + 256 / scale;
    const cell = this.atlas.get(Math.floor(top / cellSize) * 100 + Math.floor(left / cellSize));
    if (!cell) return canvas;
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const [kind, [x, y, x2, y2], paths] of cell[0]) {
      if (x2 < left || y2 < top || x > right || y > bottom) continue;
      // Natural Earth roads and urban boundaries are too generalized
      // for a close coastal view. Keep the shore and place names clear.
      if (coords.z >= 12 && ['road', 'highway', 'urban'].includes(kind)) continue;
      if (coords.z < 7 && (kind === 'road' || kind === 'urban')) continue;
      ctx.beginPath();
      for (const path of paths) {
        let px = x, py = y;
        for (let i = 0; i < path.length; i += 2) {
          px += path[i];
          py += path[i + 1];
          if (i === 0) ctx.moveTo((px - left) * scale, (py - top) * scale);
          else ctx.lineTo((px - left) * scale, (py - top) * scale);
        }
      }
      if (kind === 'road' || kind === 'highway' || kind === 'river') {
        ctx.lineWidth = coords.z < 8 ? .65 : kind === 'highway' ? 1.5 : 1;
        ctx.strokeStyle = colors[kind];
        ctx.stroke();
      } else {
        ctx.fillStyle = colors[kind];
        ctx.fill('evenodd');
      }
    }
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#152632';
    for (const [x, y, name, rank] of cell[1]) {
      if (rank > coords.z - 1) continue;
      const px = (x - left) * scale, py = (y - top) * scale;
      if (px < -110 || py < -20 || px > 366 || py > 276) continue;
      if (coords.z < 11 && rank >= 9) continue;
      ctx.font = rank < 4 ? 'bold 15px sans-serif' : '12px sans-serif';
      ctx.fillStyle = rank < 4 ? '#eef4ef' : '#c1d3d9';
      ctx.strokeText(name, px, py);
      ctx.fillText(name, px, py);
    }
    return canvas;
  }
}

// The SDK oversizes its canvas for rotation. Request only the square that can
// rotate into the viewport. Leaflet 1.9 uses this hook to enumerate tile URLs.
class Streets extends L.TileLayer {
  protected _getTiledPixelBounds(center: L.LatLng) {
    const pixel = this._map.project(center, this._tileZoom).floor();
    const radius = Math.hypot(window.innerWidth, window.innerHeight) / 2;
    return L.bounds(pixel.subtract([radius, radius]), pixel.add([radius, radius]));
  }
}

export const Basemap = memo(function Basemap({ streets, onStatus }: {
  streets: boolean; onStatus: (value: string) => void;
}) {
  const map = useMap();
  const [detail, setDetail] = useState(false);
  const [atlas, setAtlas] = useState('Loading map…');
  useEffect(() => {
    let active = true;
    let layer: AtlasLayer | undefined;
    loadAtlas().then(data => {
      if (!active) return;
      layer = new AtlasLayer(data).addTo(map);
      setAtlas('Natural Earth · Overview');
    }).catch(() => { if (active) setAtlas('Overview unavailable'); });
    return () => { active = false; layer?.remove(); };
  }, [map]);
  useEffect(() => { onStatus(streets && detail ? 'OpenStreetMap' : atlas); }, [detail, atlas, streets, onStatus]);
  useEffect(() => {
    if (!streets) { setDetail(false); return; }
    const layer = new Streets('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      className: 'street-map', zIndex: 2, keepBuffer: 1, updateWhenIdle: true,
    });
    function updateStatus() {
      // Canceled requests can leave Leaflet's transparent placeholder in the DOM.
      const tiles = layer.getContainer()?.querySelectorAll<HTMLImageElement>('img.leaflet-tile-loaded[src^="https://"]');
      setDetail(!!tiles && Array.from(tiles).some(tile => tile.naturalWidth > 1));
    }
    function reconnect() { if (map.hasLayer(layer)) layer.redraw(); else layer.addTo(map); }
    function disconnect() { layer.remove(); setDetail(false); }
    layer.on('load', updateStatus);
    if (navigator.onLine) layer.addTo(map);
    window.addEventListener('offline', disconnect);
    window.addEventListener('online', reconnect);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', disconnect);
      layer.off('load', updateStatus).remove();
    };
  }, [map, streets]);
  return null;
});
