import type { TrackSymbolModel } from '../utils/trackSymbol';

/** Paint a generated symbol. Geometry and color come only from the model. */
export function TrackSymbolMark({ model, viewBox = '0 0 48 48' }: { model: TrackSymbolModel; viewBox?: string }) {
  const { frame, selection, vector, amplifiers } = model;
  return (
    <svg viewBox={viewBox} role="img" aria-label={model.ariaLabel}
      className="w-full h-full overflow-visible pointer-events-none drop-shadow-[0_0_2px_#020617]"
      style={{ color: frame.color, transform: `rotate(${model.screenRotationDeg}deg)` }}>
      {vector && <line x1={vector.x1} y1={vector.y1} x2={vector.x2} y2={vector.y2}
        stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}
      {frame.circle ? <circle cx={frame.circle.cx} cy={frame.circle.cy} r={frame.circle.r}
        fill={frame.fill} stroke="currentColor" strokeWidth={frame.strokeWidth} strokeDasharray={frame.dash} /> : null}
      {frame.rect ? <rect x={frame.rect.x} y={frame.rect.y} width={frame.rect.width} height={frame.rect.height}
        fill={frame.fill} stroke="currentColor" strokeWidth={frame.strokeWidth} strokeDasharray={frame.dash} /> : null}
      {frame.square ? <rect x={frame.square.x} y={frame.square.y} width={frame.square.width} height={frame.square.height}
        transform={frame.square.rotateDeg ? `rotate(${frame.square.rotateDeg} 24 24)` : undefined}
        fill={frame.fill} stroke="currentColor" strokeWidth={frame.strokeWidth} strokeDasharray={frame.dash} /> : null}
      {selection?.shape === 'square' && <rect x={selection.x} y={selection.y} width={selection.width} height={selection.height}
        fill="none" stroke="white" strokeWidth="1.5" />}
      {selection?.shape === 'circle' && <circle cx={selection.cx} cy={selection.cy} r={selection.r}
        fill="none" stroke="white" strokeWidth="1.5" />}
      {selection?.shape === 'ground' && <rect x={selection.x} y={selection.y} width={selection.width} height={selection.height}
        fill="none" stroke="white" strokeWidth="1.5" />}
      {amplifiers.length > 0 && (
        <g className="font-mono font-bold" fontSize="10" fill="white" stroke="#020617" strokeWidth="2.5" paintOrder="stroke">
          {amplifiers.map(item => <text key={item.id} x={item.x} y={item.y}>{item.text}</text>)}
        </g>
      )}
    </svg>
  );
}
