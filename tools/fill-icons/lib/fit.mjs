// Turn boolean-op output (dense polygons) back into the lines, circular arcs
// and Bezier curves it was made of.
//
// Lucide is drawn with straight lines and circular arcs, and offsetting those
// by the stroke radius gives straight lines and circular arcs again. So the
// polygon is not smoothed: the primitives themselves are recovered. A shortest
// path over the contour's vertices picks the fewest lines and arcs that stay
// within tolerance of every vertex and edge, and only where the source really
// was a free curve are several arcs merged into one cubic. A circle comes out
// as two arcs, a rounded square as four lines and four arcs.
import { fromClipper } from './geom.mjs';
import { packContours } from './pack.mjs';

/** Largest distance, in viewBox units, between the polygon and the path. */
const TOLERANCE = 0.0045;
const LINE_TOLERANCE = 0.0035;
/** Free curves may stray a little further than the exact primitives. */
const CUBIC_TOLERANCE = 0.007;
/** Two neighbouring edges meeting sharper than this are never one curve. */
const CORNER_ANGLE = (22 * Math.PI) / 180;
/** Weight of each command: roughly how much path data it takes. */
const COST = { line: 1, arc: 1.7, cubic: 2.3 };
/** Among equally short answers, prefer the more accurate one. */
const ERROR_WEIGHT = 0.35;
/** An arc flatter than this radius is a straight line in practice. */
const MAX_RADIUS = 160;
/** Distance within which a coordinate is taken to lie on Lucide's half grid. */
const SNAP = 0.0025;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function dedupe(pts, eps = 0.0008) {
  const out = [];
  for (const p of pts) {
    if (!out.length || dist(out[out.length - 1], p) > eps) out.push(p);
  }
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= eps) out.pop();
  return out;
}

const turnAt = (a, b, c) => {
  const t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.atan2(Math.sin(t), Math.cos(t));
};

/** The best circle through both ends of `pts`, or null if it strays too far. */
function fitArc(pts, i, j, tolerance = TOLERANCE) {
  const a = pts[i];
  const b = pts[j];
  const chord = dist(a, b);
  if (chord < 1e-4 || j - i < 2) return null;
  const h = chord / 2;
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const ux = (b[0] - a[0]) / chord;
  const uy = (b[1] - a[1]) / chord;
  let num = 0;
  let den = 0;
  for (let k = i + 1; k < j; k += 1) {
    const dx = pts[k][0] - m[0];
    const dy = pts[k][1] - m[1];
    const u = dx * ux + dy * uy;
    const v = -dx * uy + dy * ux;
    num += v * (u * u + v * v - h * h);
    den += 2 * v * v;
  }
  if (den < 1e-12) return null;
  const t = num / den;
  const c = [m[0] - t * uy, m[1] + t * ux];
  const r = Math.hypot(h, t);
  if (r > MAX_RADIUS) return null;
  let error = 0;
  let sweep = 0;
  let sign = 0;
  for (let k = i; k < j; k += 1) {
    const p = pts[k];
    const q = pts[k + 1];
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    // The chord's midpoint sits inside the arc by its sagitta; allow for that
    // much, so a long straight edge is never taken for part of a curve.
    error = Math.max(error, Math.abs(dist(p, c) - r), Math.abs(dist(mid, c) - r) - 0.0012);
    if (error > tolerance) return null;
    const step = Math.atan2(
      cross(c, p, q),
      (p[0] - c[0]) * (q[0] - c[0]) + (p[1] - c[1]) * (q[1] - c[1]),
    );
    if (Math.abs(step) > 1e-5) {
      if (sign && Math.sign(step) !== sign) return null;
      sign = Math.sign(step);
    }
    sweep += step;
  }
  if (Math.abs(sweep) > 1.75 * Math.PI) return null;
  return {
    type: 'arc',
    r,
    center: c,
    large: Math.abs(sweep) > Math.PI,
    positive: sweep > 0,
    error,
    end: b,
  };
}

function fitLine(pts, i, j) {
  const a = pts[i];
  const b = pts[j];
  const l = dist(a, b);
  if (l < 1e-6) return null;
  let error = 0;
  for (let k = i + 1; k < j; k += 1) {
    error = Math.max(error, Math.abs(cross(a, b, pts[k])) / l);
    if (error > LINE_TOLERANCE) return null;
  }
  return { type: 'line', error, end: b };
}

/** One-sided tangent of the run at `at`, looking towards `step`. */
function tangent(pts, at, limit, step) {
  let near = at + step;
  while (near !== limit && dist(pts[at], pts[near]) < 0.06) near += step;
  let far = near;
  while (far !== limit && dist(pts[at], pts[far]) < 0.16) far += step;
  const p = pts[at];
  const q = pts[near];
  let d = [q[0] - p[0], q[1] - p[1]];
  if (far !== near) {
    // Tangent at p of the parabola through p, q and s.
    const s = pts[far];
    const t1 = dist(p, q);
    const t2 = t1 + dist(q, s);
    d = [0, 1].map((k) => ((q[k] - p[k]) * t2) / t1 - ((s[k] - p[k]) * t1) / t2);
  }
  const l = Math.hypot(d[0], d[1]) || 1;
  return [d[0] / l, d[1] / l];
}

const bezier = (c, t) => {
  const u = 1 - t;
  return [0, 1].map(
    (k) =>
      u * u * u * c[0][k] + 3 * u * u * t * c[1][k] + 3 * u * t * t * c[2][k] + t * t * t * c[3][k],
  );
};

/** Schneider's single-cubic fit with Newton reparameterisation. */
function fitCubic(pts, i, j) {
  if (j - i < 3) return null;
  const run = pts.slice(i, j + 1);
  const n = run.length - 1;
  const t1 = tangent(pts, i, j, 1);
  const t2 = tangent(pts, j, i, -1);
  const u = [0];
  for (let k = 1; k <= n; k += 1) u.push(u[k - 1] + dist(run[k - 1], run[k]));
  const total = u[n];
  for (let k = 0; k <= n; k += 1) u[k] /= total;
  const a = run[0];
  const b = run[n];
  let best = null;
  for (let pass = 0; pass < 12; pass += 1) {
    let c00 = 0;
    let c01 = 0;
    let c11 = 0;
    let x0 = 0;
    let x1 = 0;
    for (let k = 0; k <= n; k += 1) {
      const t = u[k];
      const s = 1 - t;
      const b1 = 3 * s * s * t;
      const b2 = 3 * s * t * t;
      const p = s * s * s + b1;
      const q = t * t * t + b2;
      const rx = run[k][0] - a[0] * p - b[0] * q;
      const ry = run[k][1] - a[1] * p - b[1] * q;
      c00 += b1 * b1;
      c01 += b1 * b2 * (t1[0] * t2[0] + t1[1] * t2[1]);
      c11 += b2 * b2;
      x0 += b1 * (rx * t1[0] + ry * t1[1]);
      x1 += b2 * (rx * t2[0] + ry * t2[1]);
    }
    const det = c00 * c11 - c01 * c01;
    if (Math.abs(det) < 1e-12) break;
    const al = (x0 * c11 - x1 * c01) / det;
    const ar = (c00 * x1 - c01 * x0) / det;
    if (al < 0.02 * total || ar < 0.02 * total || al > 2 * total || ar > 2 * total) break;
    const c = [
      a,
      [a[0] + t1[0] * al, a[1] + t1[1] * al],
      [b[0] + t2[0] * ar, b[1] + t2[1] * ar],
      b,
    ];
    let error = 0;
    for (let k = 0; k <= n; k += 1) error = Math.max(error, dist(bezier(c, u[k]), run[k]));
    if (!best || error < best.error) best = { type: 'cubic', c, error, end: b };
    if (error > 0.4) break;
    for (let k = 1; k < n; k += 1) {
      const t = u[k];
      const s = 1 - t;
      const p = bezier(c, t);
      const d1 = [0, 1].map(
        (m) =>
          3 * s * s * (c[1][m] - c[0][m]) +
          6 * s * t * (c[2][m] - c[1][m]) +
          3 * t * t * (c[3][m] - c[2][m]),
      );
      const d2 = [0, 1].map(
        (m) =>
          6 * s * (c[2][m] - 2 * c[1][m] + c[0][m]) + 6 * t * (c[3][m] - 2 * c[2][m] + c[1][m]),
      );
      const e = [p[0] - run[k][0], p[1] - run[k][1]];
      const f = e[0] * d1[0] + e[1] * d1[1];
      const g = d1[0] ** 2 + d1[1] ** 2 + e[0] * d2[0] + e[1] * d2[1];
      if (Math.abs(g) > 1e-9) u[k] = Math.max(0, Math.min(1, t - f / g));
    }
  }
  return best && best.error <= CUBIC_TOLERANCE ? best : null;
}

const cost = (s) => COST[s.type] + (ERROR_WEIGHT * s.error) / TOLERANCE;

/** Cheapest chain of segments from `nodes[0]` to its last entry. */
function shortestChain(count, segmentsFrom) {
  const best = new Array(count).fill(Infinity);
  const prev = new Array(count).fill(null);
  best[0] = 0;
  for (let i = 0; i < count - 1; i += 1) {
    if (best[i] === Infinity) continue;
    for (const [j, seg] of segmentsFrom(i)) {
      const total = best[i] + cost(seg);
      if (total < best[j] - 1e-9) {
        best[j] = total;
        prev[j] = { from: i, seg };
      }
    }
  }
  const chain = [];
  for (let at = count - 1; at > 0; at = prev[at].from)
    chain.unshift({ ...prev[at].seg, from: prev[at].from, to: at });
  return chain;
}

/** The whole loop as one circle, if it is one. */
function fitCircle(pts) {
  if (pts.length < 12) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (Math.abs(x1 - x0 - (y1 - y0)) > 3 * TOLERANCE) return null;
  const c = [(x0 + x1) / 2, (y0 + y1) / 2];
  const r = (x1 - x0 + y1 - y0) / 4;
  return pts.every((p) => Math.abs(dist(p, c) - r) <= TOLERANCE * 1.3) ? { c, r } : null;
}

const snap = (v) => {
  const s = Math.round(v * 2) / 2;
  return Math.abs(v - s) < SNAP ? s : v;
};
const snapPoint = (p) => [snap(p[0]), snap(p[1])];

/** Rotate the loop so it starts at its most definite corner or line end. */
function rotateToStart(pts) {
  const n = pts.length;
  let start = 0;
  let score = -1;
  for (let i = 0; i < n; i += 1) {
    const before = pts[(i - 1 + n) % n];
    const after = pts[(i + 1) % n];
    const turn = Math.abs(turnAt(before, pts[i], after));
    const edges = Math.min(1, Math.max(dist(before, pts[i]), dist(pts[i], after)));
    const s = turn > CORNER_ANGLE ? 2 + turn : edges;
    if (s > score + 1e-9) {
      score = s;
      start = i;
    }
  }
  return [...pts.slice(start), ...pts.slice(0, start)];
}

/**
 * An arc segment with what the packer needs: its middle, taken from the fitted
 * centre because near a half circle the radius alone barely pins it down, and
 * its two halves.
 */
function arcSegment(from, { r, center, large, positive, end }) {
  const middleOf = (a, b) => {
    const l = dist(a, b);
    const side = positive ? 1 : -1;
    return [center[0] + ((b[1] - a[1]) / l) * side * r, center[1] - ((b[0] - a[0]) / l) * side * r];
  };
  const middle = middleOf(from, end);
  const half = (a, b) => ({
    type: 'arc',
    r,
    large: false,
    positive,
    half: true,
    end: b,
    middle: middleOf(a, b),
  });
  return {
    type: 'arc',
    r,
    large,
    positive,
    end: snapPoint(end),
    middle,
    split: () => [half(from, middle), { ...half(middle, end), end: snapPoint(end) }],
  };
}

/**
 * Where a line runs smoothly into an arc, polygon cleanup may have dropped the
 * vertex at the exact point of contact and left the next one along. That point
 * is the foot of the perpendicular from the arc's centre onto the line.
 */
function touchPoint(before, after, joints, k, count) {
  const [line, arc] = before.type === 'line' ? [before, after] : [after, before];
  if (line.type !== 'line' || arc.type !== 'arc') return null;
  const here = joints[k];
  const other = line === before ? joints[(k - 1 + count) % count] : joints[(k + 1) % count];
  const l = dist(here, other);
  if (l < 0.05) return null;
  const u = [(here[0] - other[0]) / l, (here[1] - other[1]) / l];
  const along = (arc.center[0] - other[0]) * u[0] + (arc.center[1] - other[1]) * u[1];
  const foot = [other[0] + u[0] * along, other[1] + u[1] * along];
  if (along <= 0.01 || Math.abs(dist(foot, arc.center) - arc.r) > 0.004) return null;
  return dist(foot, here) < 0.15 * Math.min(1, arc.r) + 0.02 ? foot : null;
}

/** One closed contour as `{ start, segments }`. */
function traceContour(raw) {
  let pts = dedupe(raw);
  if (pts.length < 3) return null;

  const circle = fitCircle(pts);
  if (circle) {
    const quarter = (v) =>
      Math.abs(v - Math.round(v * 4) / 4) < 0.005 ? Math.round(v * 4) / 4 : v;
    const [cx, cy] = circle.c.map(quarter);
    const r = quarter(circle.r);
    const positive = turnAt(pts[0], pts[1], pts[2]) > 0;
    const side = positive ? 1 : -1;
    const half = (x, y) => ({
      type: 'arc',
      r,
      large: true,
      positive,
      half: true,
      end: [x, cy],
      middle: [cx, y],
    });
    return {
      start: [cx - r, cy],
      segments: [half(cx + r, cy - side * r), half(cx - r, cy + side * r)],
    };
  }

  pts = rotateToStart(pts);
  const n = pts.length;
  pts.push(pts[0]);

  // Lines and arcs over every vertex.
  const chain = shortestChain(n + 1, function* segments(i) {
    let misses = 0;
    let lines = true;
    for (let j = i + 1; j <= n; j += 1) {
      const line = lines ? fitLine(pts, i, j) : null;
      if (!line) lines = false;
      if (line) yield [j, line];
      const arc = fitArc(pts, i, j);
      if (arc) yield [j, arc];
      misses = line || arc ? 0 : misses + 1;
      if (misses > 6) break;
    }
  });

  // Free curves: replace runs of arcs by one cubic where that is shorter.
  const at = [0, ...chain.map((s) => s.to)];
  const smooth = (k) =>
    k > 0 &&
    k < at.length - 1 &&
    Math.abs(turnAt(pts[at[k] - 1], pts[at[k]], pts[at[k] + 1])) < CORNER_ANGLE;
  const merged = shortestChain(at.length, function* spans(i) {
    yield [i + 1, chain[i]];
    if (chain[i].type === 'line' && dist(pts[at[i]], pts[at[i + 1]]) > 0.4) return;
    for (let j = i + 2; j < at.length; j += 1) {
      if (!smooth(j - 1)) break;
      if (chain[j - 1].type === 'line' && dist(pts[at[j - 1]], pts[at[j]]) > 0.4) break;
      const cubic = fitCubic(pts, at[i], at[j]);
      if (cubic) yield [j, cubic];
    }
  });

  // The joints between them, put back where line and arc really touch.
  const joints = merged.map((seg) => pts[at[seg.from]]);
  const count = merged.length;
  for (let k = 0; k < count && count > 1; k += 1) {
    const before = merged[(k - 1 + count) % count];
    const after = merged[k];
    const touch = touchPoint(before, after, joints, k, count);
    if (touch) joints[k] = touch;
  }
  const segments = merged.map((s, k) => {
    const from = joints[k];
    const end = joints[(k + 1) % count];
    if (s.type === 'line') return { type: 'line', end: snapPoint(end) };
    if (s.type === 'cubic') return { type: 'cubic', c: s.c.map(snapPoint), end: snapPoint(end) };
    return arcSegment(from, { ...s, end });
  });
  return { start: snapPoint(joints[0]), segments };
}

/** Region (Clipper contours) -> single `d` string using the even-odd rule. */
export function regionToPathData(region) {
  return packContours((region ?? []).map((c) => traceContour(fromClipper(c))).filter(Boolean));
}
