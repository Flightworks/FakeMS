import type { Map } from 'leaflet';
import type { Position } from '../types';

/** Undo the stabilized map's CSS rotation before asking Leaflet to unproject a pixel. */
export function mapPositionAtClientPoint(map: Map, x: number, y: number): Position {
  const container = map.getContainer();
  const bounds = container.getBoundingClientRect();
  const inverse = new DOMMatrixReadOnly(getComputedStyle(container).transform).inverse();
  const point = inverse.transformPoint({ x: x - bounds.left - bounds.width / 2, y: y - bounds.top - bounds.height / 2 });
  const { lat, lng } = map.wrapLatLng(map.containerPointToLatLng([
    point.x + container.clientWidth / 2,
    point.y + container.clientHeight / 2,
  ]));
  return { lat, lon: lng };
}
