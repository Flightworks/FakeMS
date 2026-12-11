import { VECTOR_PIXELS_PER_KNOT, type AmplifierVisibility, type SurfaceClassification, type SurfaceTrack } from '../utils/surfaceTracks';

export type SurfaceTrackDisplayClassification = SurfaceClassification | 'friend';

const appearance: Record<SurfaceTrackDisplayClassification, { color: string; code: string }> = {
  neutral: { color: '#4ade80', code: 'N' },
  hostile: { color: '#f87171', code: 'H' },
  suspect: { color: '#fb923c', code: 'S' },
  unknown: { color: '#ffffff', code: 'U' },
  friend: { color: '#67e8f9', code: 'F' },
};

const CENTER = 24;
const HALF_SQUARE = 6;

function ScreenVector({ x, y, angle, length }: { x: number; y: number; angle: number; length: number }) {
  return <line x1={x} y1={y} x2={x + Math.sin(angle) * length} y2={y - Math.cos(angle) * length}
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />;
}

export function SurfaceTrackSymbol({
  classification, trackNumber, label, heading, speed, rotation, selected, showVector,
  amplifiers = 'full', received, speedAvailable = true,
}: Pick<SurfaceTrack, 'trackNumber' | 'heading' | 'speed' | 'received' | 'speedAvailable'> & {
  classification: SurfaceTrackDisplayClassification;
  label?: string;
  rotation: number;
  selected: boolean;
  showVector: boolean;
  amplifiers?: AmplifierVisibility;
}) {
  const { color, code } = appearance[classification];
  const angle = (heading + rotation) * Math.PI / 180;
  const radius = HALF_SQUARE / Math.max(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle)));
  const shortLabel = label && label.length > 8 ? `${label.slice(0, 7)}…` : label;
  const identifier = amplifiers === 'full' ? shortLabel ?? trackNumber : trackNumber;
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label={`${received ? 'Received synthetic' : 'Simulated'} surface track ${label ?? trackNumber}, ${classification}, ${speedAvailable ? `${speed} knots` : 'speed unavailable'}`}
      className="w-full h-full overflow-visible pointer-events-none drop-shadow-[0_0_2px_#020617]"
      style={{ color, transform: `rotate(${-rotation}deg)` }}>
      {showVector && speedAvailable && speed > 0 && <ScreenVector x={CENTER + Math.sin(angle) * radius} y={CENTER - Math.cos(angle) * radius}
        angle={angle} length={speed * VECTOR_PIXELS_PER_KNOT} />}
      <rect x="18" y="18" width="12" height="12" fill="#020617" stroke="currentColor" strokeWidth="2" />
      {selected && <rect x="14" y="14" width="20" height="20" fill="none" stroke="white" strokeWidth="1.5" />}
      {amplifiers !== 'symbol' && (
        <g className="font-mono font-bold" fontSize="10" fill="white" stroke="#020617" strokeWidth="2.5" paintOrder="stroke">
          <text x="35" y="15">{identifier} {received ? 'RX' : code}</text>
          {amplifiers === 'full' && speedAvailable && <text x="35" y="42">{speed} kt</text>}
        </g>
      )}
    </svg>
  );
}
