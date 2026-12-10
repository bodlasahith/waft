import {
  BlendMode,
  PaintStyle,
  Skia,
  StrokeCap,
  TileMode,
  type SkCanvas,
  type SkFont,
} from "@shopify/react-native-skia";

// The waft bond: each person is a nucleus inside a 1s-orbital electron
// cloud; connecting hybridizes the clouds into a bonding orbital
// (|ψA + λψB|²) with the logo's rippling ribbon across it.
//
// Every frame is a pure function of time. Each dot cycles through short
// lives, and the position for a given life is re-derived from a hash of
// (dot, life), so nothing has to persist between frames on the UI thread.
// Prototype: https://claude.ai/artifact/Pdxpz9jkUC8E1AxiFTzfmc

/** The five dials from the prototype. Stronger connections can turn them up. */
export interface BondParams {
  /** Orbital radius scale `a`, in points. */
  cloud: number;
  /** Distance between the two nuclei once bonded. */
  length: number;
  /** Number of dots across both clouds. */
  density: number;
  /** How fast dots flicker in and out (lifetime divisor). */
  shimmer: number;
  /** Ribbon ripple amplitude, in points. */
  flutter: number;
}

export const DEFAULT_BOND: BondParams = {
  cloud: 19,
  length: 124,
  density: 800,
  shimmer: 1,
  flutter: 3,
};

export type RGB = [number, number, number];

export interface BondPerson {
  rgb: RGB;
  initial: string;
  shape?: string;
}

/** "new": clouds meet and bond. "again": already bonded, only brightens. */
export type BondMode = "new" | "again";

export interface BondFrame {
  width: number;
  height: number;
  mode: BondMode;
  params: BondParams;
  me: BondPerson;
  them: BondPerson;
  font: SkFont | null;
}

/** When the bond forms (ms): the haptic, bloom, ribbon and wisps land here. */
export const CONTACT_MS: Record<BondMode, number> = { new: 1000, again: 250 };

export const INK: RGB = [238, 242, 255];
const BLOOM: RGB = [108, 140, 255];
const WISP: RGB = [185, 200, 255];
const STREAKS = 10;

interface Scene {
  D: number;
  lambda: number;
  appear: number;
  condense: number;
  bloom: number;
  ribbon: number;
}

export function clamp01(x: number) {
  "worklet";
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function easeOut(t: number) {
  "worklet";
  return 1 - Math.pow(1 - t, 3);
}
function easeInOut(t: number) {
  "worklet";
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function lerp(a: number, b: number, t: number) {
  "worklet";
  return a + (b - a) * t;
}

/** Integer hash → [0, 1). Stable per seed, so a dot's life replays identically. */
export function hash(n: number) {
  "worklet";
  let x = n | 0;
  x = (x ^ 61) ^ (x >>> 16);
  x = (x + (x << 3)) | 0;
  x = x ^ (x >>> 4);
  x = Math.imul(x, 0x27d4eb2d);
  x = x ^ (x >>> 15);
  return (x >>> 0) / 4294967296;
}

export function color(c: RGB, a: number) {
  "worklet";
  return Float32Array.of(c[0] / 255, c[1] / 255, c[2] / 255, a < 0 ? 0 : a > 1 ? 1 : a);
}

function scene(t: number, mode: BondMode, width: number, p: BondParams): Scene {
  "worklet";
  if (mode === "again") {
    return {
      D: p.length,
      lambda: 1,
      appear: easeOut(clamp01(t / 250)),
      condense: easeOut(clamp01(t / 400)),
      bloom: t < 250 ? 0 : 0.3 + 0.35 * Math.exp(-(t - 250) / 500),
      ribbon: easeOut(clamp01((t - 150) / 450)),
    };
  }
  const D0 = Math.min(width - 90, p.length + 110);
  const b = (t - CONTACT_MS.new) / 1000;
  return {
    D: lerp(D0, p.length, easeInOut(clamp01((t - 300) / 700))),
    lambda: easeOut(clamp01((t - 620) / 420)),
    appear: easeOut(clamp01(t / 350)),
    condense: easeOut(clamp01(t / 700)),
    bloom: b < 0 ? 0 : b < 0.1 ? b / 0.1 : 0.32 + 0.68 * Math.exp(-(b - 0.1) * 3),
    ribbon: easeOut(clamp01((t - 950) / 520)),
  };
}

export function ripple(s: number, phase: number, ts: number, amp: number) {
  "worklet";
  return amp * Math.sin(6.8 * s - ts * 2.6 + phase) * Math.sin(Math.PI * s);
}

export function ribbonPath(
  ax: number, ay: number, bx: number, by: number,
  half: number, phase: number, ts: number, amp: number
) {
  "worklet";
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, E = Math.max(0.8, half * 0.22), S = 22;
  const path = Skia.Path.Make();
  const bottom: number[] = [];
  for (let j = 0; j <= S; j++) {
    const s = j / S;
    const w = E + (half - E) * Math.pow(Math.sin(Math.PI * s), 0.85);
    const d = ripple(s, phase, ts, amp);
    const px = ax + dx * s + nx * d, py = ay + dy * s + ny * d;
    if (j === 0) path.moveTo(px + nx * w, py + ny * w);
    else path.lineTo(px + nx * w, py + ny * w);
    bottom.push(px - nx * w, py - ny * w);
  }
  for (let j = bottom.length - 2; j >= 0; j -= 2) path.lineTo(bottom[j], bottom[j + 1]);
  path.close();
  return path;
}

function drawAvatar(
  canvas: SkCanvas, x: number, y: number, r: number,
  person: BondPerson, alpha: number, font: SkFont | null
) {
  "worklet";
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  // Dark ring keeps the nucleus crisp against its own cloud.
  paint.setColor(color([10, 13, 21], alpha));
  canvas.drawCircle(x, y, r + 3, paint);
  paint.setColor(color(person.rgb, alpha));
  const shape = person.shape ?? "circle";
  if (shape === "square") {
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - r, y - r, 2 * r, 2 * r), r * 0.25, r * 0.25), paint);
  } else if (shape === "diamond" || shape === "hexagon") {
    const path = Skia.Path.Make();
    const n = shape === "diamond" ? 4 : 6;
    const k = shape === "diamond" ? 1.15 : 1.08;
    for (let i = 0; i < n; i++) {
      const a = shape === "diamond" ? (Math.PI / 2) * i - Math.PI / 2 : (Math.PI / 3) * i - Math.PI / 6;
      const px = x + r * k * Math.cos(a), py = y + r * k * Math.sin(a);
      if (i === 0) path.moveTo(px, py);
      else path.lineTo(px, py);
    }
    path.close();
    canvas.drawPath(path, paint);
  } else {
    canvas.drawCircle(x, y, r, paint);
  }
  if (font) {
    paint.setColor(color([255, 255, 255], alpha));
    const box = font.measureText(person.initial);
    canvas.drawText(person.initial, x - box.width / 2 - box.x, y - box.y - box.height / 2, paint, font);
  }
}

/** Draws the whole bond at time `t` (ms since it started). */
export function drawBond(canvas: SkCanvas, t: number, f: BondFrame) {
  "worklet";
  const { width: W, height: H, mode, params: p, me, them } = f;
  if (W <= 0 || H <= 0) return;
  const s = scene(t, mode, W, p);
  const cx = W / 2, cy = H / 2;
  const ax = cx - s.D / 2, bx = cx + s.D / 2;
  const ts = t / 1000;
  const contact = CONTACT_MS[mode];

  const add = Skia.Paint();
  add.setAntiAlias(true);
  add.setBlendMode(BlendMode.Plus);

  // Bond bloom.
  if (s.bloom > 0) {
    add.setShader(
      Skia.Shader.MakeRadialGradient(
        { x: cx, y: cy }, 120,
        [color(BLOOM, 0.42 * s.bloom), color(BLOOM, 0)], null, TileMode.Clamp
      )
    );
    canvas.drawRect(Skia.XYWHRect(0, 0, W, H), add);
    add.setShader(null);
  }

  // Electron density: each dot's current life is sampled at the moment it
  // began, relative to its own nucleus, then rides that nucleus.
  const span = bx - ax;
  for (let i = 0; i < p.density; i++) {
    const life = ((0.35 + hash(i * 3 + 1) * 0.75) / p.shimmer) * 1000;
    const offset = hash(i * 3 + 2);
    const u = t / life + offset;
    const cycle = Math.floor(u);
    const age = u - cycle;
    const born = Math.max(0, (cycle - offset) * life);
    const sb = scene(born, mode, W, p);
    const bax = cx - sb.D / 2, bbx = cx + sb.D / 2;

    let owner = 0, dx = 0, dy = 0;
    for (let k = 0; k < 14; k++) {
      const seed = i * 7919 + cycle * 104729 + k * 613;
      owner = hash(seed) < 0.5 ? 0 : 1;
      // 1s orbital: radial r ~ Gamma(3, a/2), isotropic direction.
      const r = -(p.cloud / 2) * Math.log(hash(seed + 1) * hash(seed + 2) * hash(seed + 3) + 1e-12);
      const z = 2 * hash(seed + 4) - 1, th = 2 * Math.PI * hash(seed + 5), q = Math.sqrt(1 - z * z);
      dx = r * q * Math.cos(th);
      dy = r * q * Math.sin(th);
      const dz = r * z;
      const ox = owner === 0 ? bax : bbx;
      const rA = Math.hypot(ox + dx - bax, dy, dz), rB = Math.hypot(ox + dx - bbx, dy, dz);
      const gA = Math.exp((-2 * rA) / p.cloud), gB = Math.exp((-2 * rB) / p.cloud);
      const c = Math.exp(-(rA + rB) / p.cloud);
      const accept = (gA + gB + 2 * sb.lambda * c) / ((1 + sb.lambda) * (gA + gB) + 1e-12);
      if (hash(seed + 6) < accept) break;
    }
    // Before condensing, dots are vapor: scattered wide.
    const vapor = (1 - sb.condense) * 46;
    if (vapor > 0) {
      const g1 = Math.sqrt(-2 * Math.log(1 - hash(i * 31 + cycle * 17 + 7) * 0.999));
      const g2 = Math.cos(2 * Math.PI * hash(i * 31 + cycle * 17 + 8));
      dx += g1 * g2 * vapor;
      dy += g1 * Math.sin(2 * Math.PI * hash(i * 31 + cycle * 17 + 8)) * vapor * 0.7;
    }

    const x = (owner === 0 ? ax : bx) + dx, y = cy + dy;
    const pos = clamp01((x - ax) / span);
    const bond = Math.pow(1 - Math.abs(2 * pos - 1), 2) * s.lambda;
    const inkMix = 0.25 + 0.6 * bond;
    const base: RGB = [
      lerp(lerp(me.rgb[0], them.rgb[0], pos), INK[0], inkMix),
      lerp(lerp(me.rgb[1], them.rgb[1], pos), INK[1], inkMix),
      lerp(lerp(me.rgb[2], them.rgb[2], pos), INK[2], inkMix),
    ];
    const fade = Math.pow(Math.sin(Math.PI * age), 0.8);
    add.setColor(color(base, 0.5 * fade * s.appear));
    const size = 0.6 + hash(i * 3 + 3) * 0.9;
    canvas.drawRect(Skia.XYWHRect(x - size / 2, y - size / 2, size, size), add);
  }

  // Ribbon braid with laminar streaks, as in the logo's W.
  if (s.ribbon > 0) {
    const shader = Skia.Shader.MakeLinearGradient(
      { x: ax, y: cy }, { x: bx, y: cy },
      [
        color(me.rgb, 0),
        color([lerp(me.rgb[0], INK[0], 0.4), lerp(me.rgb[1], INK[1], 0.4), lerp(me.rgb[2], INK[2], 0.4)], 0.9),
        color(INK, 1),
        color([lerp(them.rgb[0], INK[0], 0.4), lerp(them.rgb[1], INK[1], 0.4), lerp(them.rgb[2], INK[2], 0.4)], 0.9),
        color(them.rgb, 0),
      ],
      [0, 0.22, 0.5, 0.78, 1],
      TileMode.Clamp
    );
    add.setShader(shader);
    add.setAlphaf(0.85 * s.ribbon);
    canvas.drawPath(ribbonPath(ax, cy, bx, cy, 5.2 * s.ribbon, 0, ts, p.flutter), add);
    add.setAlphaf(0.45 * s.ribbon);
    canvas.drawPath(ribbonPath(ax, cy, bx, cy, 3.2 * s.ribbon, Math.PI, ts, p.flutter), add);
    add.setShader(null);

    const stroke = Skia.Paint();
    stroke.setAntiAlias(true);
    stroke.setBlendMode(BlendMode.Plus);
    stroke.setStyle(PaintStyle.Stroke);
    stroke.setStrokeCap(StrokeCap.Round);
    for (let i = 0; i < STREAKS; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const v = 0.35 + hash(9001 + i) * 0.35;
      const raw = (ts * v + hash(9101 + i)) % 1;
      const pr = dir > 0 ? raw : 1 - raw;
      const lat = (hash(9201 + i) * 2 - 1) * 0.9;
      const len = 4 + hash(9301 + i) * 4;
      const off = ripple(pr, 0, ts, p.flutter) + lat * 7 * Math.sin(Math.PI * pr);
      const x = ax + span * pr, y = cy + off;
      stroke.setStrokeWidth(0.7 + hash(9401 + i) * 0.6);
      stroke.setColor(color(INK, (0.45 + hash(9501 + i) * 0.4) * Math.pow(Math.sin(Math.PI * pr), 0.7) * s.ribbon));
      canvas.drawLine(x - len / 2, y, x + len / 2, y, stroke);
    }
  }

  // Vapor wisps released when a new bond forms.
  const wu = (t - contact) / 1500;
  if (mode === "new" && wu > 0 && wu < 1) {
    const stroke = Skia.Paint();
    stroke.setAntiAlias(true);
    stroke.setBlendMode(BlendMode.Plus);
    stroke.setStyle(PaintStyle.Stroke);
    stroke.setStrokeCap(StrokeCap.Round);
    stroke.setStrokeWidth(1.8);
    stroke.setColor(color(WISP, Math.sin(wu * Math.PI) * 0.55));
    const curves = [
      [-10, -8, -50, -50, -90, -10, -140, -46],
      [10, 8, 55, 52, 95, 8, 145, 44],
      [0, -14, 20, -60, 70, -70, 110, -96],
    ];
    for (const d of curves) {
      const path = Skia.Path.Make();
      path.moveTo(cx + d[0], cy + d[1]);
      path.cubicTo(cx + d[2], cy + d[3], cx + d[4], cy + d[5], cx + d[6], cy + d[7]);
      const drawn = path.trim(0, Math.min(1, wu * 1.6), false);
      if (drawn) canvas.drawPath(drawn, stroke);
    }
  }

  const r = 22 * (0.7 + 0.3 * s.appear);
  drawAvatar(canvas, ax, cy, r, me, s.appear, f.font);
  drawAvatar(canvas, bx, cy, r, them, s.appear, f.font);
}

/** "#6E7DFF" → [110, 125, 255]; falls back to the accent on anything else. */
export function hexToRgb(hex: string | undefined | null): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return [108, 140, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
