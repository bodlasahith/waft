import { BlendMode, PaintStyle, Skia, StrokeCap, TileMode, type SkCanvas } from "@shopify/react-native-skia";
import { INK, clamp01, color, hash, lerp, ribbonPath, ripple, type RGB } from "./bondScene";

// The Network tab's edges as settled bonds: the same hybridized cloud and
// ribbon as the scan animation, already formed, with its look driven by the
// pair's bond score. Strong bonds are tight, dense, bright and calm; weak or
// faded ones are loose, sparse and restless.

export interface EdgeBond {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  a: RGB;
  b: RGB;
  /** Visual strength 0–1 (see `visualStrength`). */
  s: number;
  /** Dots this edge gets from the graph's shared budget. */
  dots: number;
  /** Distinct per edge so neighboring clouds don't flicker in lockstep. */
  seed: number;
}

export interface GraphView {
  scale: number;
  tx: number;
  ty: number;
}

/** Real scores cluster in ~0.2–0.8; spread that across the full visual range. */
export function visualStrength(bond: number | undefined): number {
  return clamp01(((bond ?? 0.35) - 0.2) / 0.6);
}

/** Split a fixed dot budget across edges, favoring strong bonds. */
export function allocateDots(strengths: number[], budget = 1500): number[] {
  const weights = strengths.map((s) => 0.35 + s);
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  return weights.map((w) => Math.max(30, Math.min(260, Math.round((budget * w) / total))));
}

export function drawNetworkBonds(canvas: SkCanvas, t: number, edges: EdgeBond[], view: GraphView) {
  "worklet";
  const ts = t / 1000;
  const dot = Skia.Paint();
  dot.setBlendMode(BlendMode.Plus);
  const ribbon = Skia.Paint();
  ribbon.setAntiAlias(true);
  ribbon.setBlendMode(BlendMode.Plus);
  const streak = Skia.Paint();
  streak.setAntiAlias(true);
  streak.setBlendMode(BlendMode.Plus);
  streak.setStyle(PaintStyle.Stroke);
  streak.setStrokeCap(StrokeCap.Round);

  canvas.save();
  canvas.translate(view.tx, view.ty);
  canvas.scale(view.scale, view.scale);

  for (let e = 0; e < edges.length; e++) {
    const E = edges[e];
    const dx = E.bx - E.ax, dy = E.by - E.ay, L = Math.hypot(dx, dy);
    if (L < 1) continue;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const s = E.s;
    const cloud = lerp(12, 8, s);
    const shimmer = lerp(1.4, 0.8, s);
    const flutter = lerp(2.4, 1.0, s);
    const dotAlpha = lerp(0.26, 0.6, s);
    const base = E.seed * 100003;

    // Bonding-orbital density between the two nuclei (λ = 1: fully formed).
    for (let i = 0; i < E.dots; i++) {
      const life = ((0.35 + hash(base + i * 3 + 1) * 0.75) / shimmer) * 1000;
      const offset = hash(base + i * 3 + 2);
      const u = t / life + offset;
      const cycle = Math.floor(u);
      const age = u - cycle;
      let lx = 0, ly = 0;
      for (let k = 0; k < 10; k++) {
        const seed = base + i * 7919 + cycle * 104729 + k * 613;
        const ox = hash(seed) < 0.5 ? 0 : L;
        const r = -(cloud / 2) * Math.log(hash(seed + 1) * hash(seed + 2) * hash(seed + 3) + 1e-12);
        const z = 2 * hash(seed + 4) - 1, th = 2 * Math.PI * hash(seed + 5), q = Math.sqrt(1 - z * z);
        const px = r * q * Math.cos(th), py = r * q * Math.sin(th), pz = r * z;
        lx = ox + px;
        ly = py;
        const rA = Math.hypot(lx, py, pz), rB = Math.hypot(lx - L, py, pz);
        const gA = Math.exp((-2 * rA) / cloud), gB = Math.exp((-2 * rB) / cloud);
        const c = Math.exp(-(rA + rB) / cloud);
        if (hash(seed + 6) < (gA + gB + 2 * c) / (2 * (gA + gB) + 1e-12)) break;
      }
      const pos = clamp01(lx / L);
      const mid = Math.pow(1 - Math.abs(2 * pos - 1), 2);
      const ink = 0.25 + 0.6 * mid;
      const col: RGB = [
        lerp(lerp(E.a[0], E.b[0], pos), INK[0], ink),
        lerp(lerp(E.a[1], E.b[1], pos), INK[1], ink),
        lerp(lerp(E.a[2], E.b[2], pos), INK[2], ink),
      ];
      dot.setColor(color(col, dotAlpha * Math.pow(Math.sin(Math.PI * age), 0.8)));
      const size = 0.6 + hash(base + i * 3 + 3) * 0.8;
      const x = E.ax + ux * lx + nx * ly, y = E.ay + uy * lx + ny * ly;
      canvas.drawRect(Skia.XYWHRect(x - size / 2, y - size / 2, size, size), dot);
    }

    // The ribbon: thicker and brighter for strong bonds; a second strand
    // braids in once the bond is past the midpoint.
    const tint = (c: RGB): RGB => [lerp(c[0], INK[0], 0.4), lerp(c[1], INK[1], 0.4), lerp(c[2], INK[2], 0.4)];
    ribbon.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: E.ax, y: E.ay },
        { x: E.bx, y: E.by },
        [color(E.a, 0), color(tint(E.a), 0.9), color(INK, 1), color(tint(E.b), 0.9), color(E.b, 0)],
        [0, 0.22, 0.5, 0.78, 1],
        TileMode.Clamp
      )
    );
    ribbon.setAlphaf(lerp(0.3, 0.85, s));
    canvas.drawPath(ribbonPath(E.ax, E.ay, E.bx, E.by, lerp(1.1, 3.4, s), e * 1.7, ts, flutter), ribbon);
    if (s > 0.5) {
      ribbon.setAlphaf(lerp(0, 0.45, (s - 0.5) * 2));
      canvas.drawPath(ribbonPath(E.ax, E.ay, E.bx, E.by, lerp(0.8, 2, s), e * 1.7 + Math.PI, ts, flutter), ribbon);
    }

    // Laminar streaks traveling the bond in both directions.
    const streaks = Math.round(lerp(1, 5, s));
    for (let i = 0; i < streaks; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const v = (0.25 + hash(base + 9001 + i) * 0.3) * (60 / Math.max(L, 60));
      const raw = (ts * v + hash(base + 9101 + i)) % 1;
      const p = dir > 0 ? raw : 1 - raw;
      const off = ripple(p, e * 1.7, ts, flutter) + (hash(base + 9201 + i) * 2 - 1) * 4 * Math.sin(Math.PI * p);
      const cx = E.ax + dx * p + nx * off, cy = E.ay + dy * p + ny * off;
      const len = 3 + hash(base + 9301 + i) * 3;
      streak.setStrokeWidth(0.6 + hash(base + 9401 + i) * 0.5);
      streak.setColor(color(INK, (0.4 + 0.4 * s) * Math.pow(Math.sin(Math.PI * p), 0.7)));
      canvas.drawLine(cx - (ux * len) / 2, cy - (uy * len) / 2, cx + (ux * len) / 2, cy + (uy * len) / 2, streak);
    }
  }
  canvas.restore();
}
