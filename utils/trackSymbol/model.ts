/** Draw-model for one track symbol. No map, no message schema, no React. */

export interface TrackSymbolInput {
  /** Verified profile value or any other string. Only values named by the policy are recognized. */
  environment?: string;
  /** Verified 0–100 confidence. The policy does not paint it. */
  environmentConfidence?: number;
  /** Published entity status. Only the policy's confirmed and dropped values are recognized. */
  entityStatus?: string;
  /** Optional display label. The current profile does not paint it on the symbol. */
  label?: string;
  /** Local identification name, such as Neutral or Hostile. */
  identification?: string;
  /** Local domain name, such as Air, Surface or Ground. */
  domain?: string;
  /** Foundation plot kind when the caller has one. Not a UCI field. */
  plotKind?: string;
  /** Local sensor name. RADAR selects the diamond cue when the frame is otherwise agreed. */
  sensor?: string;
  trackNumber?: number;
  courseDeg?: number;
  speedKt?: number;
  speedAvailable?: boolean;
  courseAvailable?: boolean;
  received?: boolean;
  selected?: boolean;
  showVector?: boolean;
  /** `full`, `number` or `symbol`. Any other string hides the labels. */
  detail?: string;
  mapRotationDeg?: number;
  viewportWidthPx?: number;
}

export interface TrackSymbolVector {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthPx: number;
}

export interface TrackSymbolAmplifier {
  id: 'identity' | 'speed';
  text: string;
  x: number;
  y: number;
}

export type TrackFrameKind = 'square' | 'diamond' | 'air' | 'ground' | 'unrecognized';

export interface TrackSymbolFrame {
  kind: TrackFrameKind;
  color: string;
  fill: string;
  strokeWidth: number;
  dash?: string;
  square?: { x: number; y: number; width: number; height: number; rotateDeg: number };
  circle?: { cx: number; cy: number; r: number };
  rect?: { x: number; y: number; width: number; height: number };
}

export interface TrackSymbolSelection {
  shape: 'square' | 'circle' | 'ground';
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  cx?: number;
  cy?: number;
  r?: number;
}

export interface TrackSymbolModel {
  frame: TrackSymbolFrame;
  selection: TrackSymbolSelection | null;
  vector: TrackSymbolVector | null;
  amplifiers: TrackSymbolAmplifier[];
  ariaLabel: string;
  screenRotationDeg: number;
  /** Why a value was left off the symbol or why the frame is not a known shape. */
  omissions: string[];
}

export type SymbolGroup = 'map' | 'guard' | 'review';

export interface TrackSymbolExample {
  id: string;
  group: SymbolGroup;
  title: string;
  /** What a person should see, in plain language. */
  look: string;
  input: TrackSymbolInput;
}
