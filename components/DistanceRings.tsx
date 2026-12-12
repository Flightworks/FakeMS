import { memo, useMemo, useSyncExternalStore } from 'react';
import { Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Position } from '../types';
import { EARTH_RADIUS } from '../utils/geo';

// Local Mercator scale at the simulated aircraft. Keep the rings below the route
// and rotate the overlay back so the distance labels stay upright in heading-up.
export const DistanceRings = memo(function DistanceRings({ center, rotation }: { center: Position; rotation: number }) {
  const map = useMap();
  const zoom = useSyncExternalStore(notify => {
    map.on('zoomend', notify);
    return () => { map.off('zoomend', notify); };
  }, () => map.getZoom());
  const metersPerPixel = 2 * Math.PI * EARTH_RADIUS * Math.cos(Math.min(85, Math.abs(center.lat)) * Math.PI / 180)
    / map.options.crs.scale(zoom);
  const targetNm = 135 * metersPerPixel / 1852;
  const magnitude = 10 ** Math.floor(Math.log10(targetNm));
  const step = Number(([1, 2, 5, 10].find(n => n * magnitude >= targetNm * 0.7) * magnitude).toPrecision(2));
  const radius = Math.round(step * 1852 / metersPerPixel);
  const icon = useMemo(() => L.divIcon({
    className: 'range-reference',
    iconSize: [0, 0],
    html: `<div style="transform:rotate(${-rotation}deg)">${[1, 2].map(n =>
      `<div class="range-ring" style="width:${2 * n * radius}px;height:${2 * n * radius}px"><span>${step * n} NM</span></div>`
    ).join('')}</div>`,
  }), [radius, rotation, step]);
  return <Marker pane="tilePane" interactive={false} keyboard={false} icon={icon} position={[center.lat, center.lon]} />;
});
