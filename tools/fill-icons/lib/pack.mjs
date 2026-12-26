// Write segments (absolute lines, arcs and cubics) as compact path data.
//
// Every command is written relative to where the pen really is after rounding,
// so errors never add up, and an arc's radius is chosen against its rounded
// ends: a half circle whose radius is off by a thousandth would otherwise bulge
// by thirty times as much.
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const round = (v) => Math.round(v * 1000) / 1000;

const num = (v) => {
  const s = String(round(v)).replace(/^(-?)0\./, '$1.');
  return s === '-0' ? '0' : s;
};

/** Join numbers with only the separators the grammar needs. */
function numbers(values) {
  let out = '';
  let last = '';
  for (const v of values) {
    const s = num(v);
    out += out && !(s.startsWith('-') || (s.startsWith('.') && last.includes('.'))) ? ` ${s}` : s;
    last = s;
  }
  return out;
}

/** Midpoint of the SVG arc a renderer draws for these parameters. */
function arcMiddle(a, b, r, large, sweep) {
  const h = dist(a, b) / 2;
  const radius = Math.max(r, h);
  const t = Math.sqrt(Math.max(0, radius * radius - h * h));
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = [-(b[1] - a[1]) / (2 * h), (b[0] - a[0]) / (2 * h)];
  // `n` points to the side a positive sweep curves away from.
  const side = sweep ? -1 : 1;
  const bulge = large ? radius + t : radius - t;
  return [m[0] + n[0] * side * bulge, m[1] + n[1] * side * bulge];
}

const RADIUS_ERROR = 0.006;

/** Radius and large-arc flag for an arc between rounded ends, or null to split it. */
function radiusFor(pen, end, seg) {
  const quarter = Math.round(seg.r * 4) / 4;
  const h = dist(pen, end) / 2;
  const tries = [
    quarter,
    Math.round(seg.r * 100) / 100,
    round(seg.r),
    round(seg.r) - 0.001,
    round(seg.r) + 0.001,
  ];
  const halfCircle = Math.abs(h - seg.r) < 0.02;
  if (halfCircle) tries.push(Math.floor(h * 1000) / 1000);
  let best = null;
  for (const r of tries) {
    if (r <= 0) continue;
    for (const large of halfCircle && r > h ? [seg.large, !seg.large] : [seg.large]) {
      const error = dist(arcMiddle(pen, end, r, large, seg.positive), seg.middle);
      if (error <= RADIUS_ERROR * 0.6) return { r, large };
      if (!best || error < best.error) best = { r, large, error };
    }
  }
  return best && best.error <= RADIUS_ERROR ? best : null;
}

/** `contours`: `[{ start, segments }]` with absolute coordinates. */
export function packContours(contours) {
  let d = '';
  let pen = [0, 0];
  let command = '';
  const write = (c, args) => {
    const body = numbers(args);
    if (c === command && c !== 'm') d += (body.startsWith('-') ? '' : ' ') + body;
    else d += c + body;
    command = c;
  };
  for (const { start, segments } of contours) {
    const from = start.map(round);
    d += `M${numbers(from)}`;
    command = 'M';
    pen = from;
    const queue = [...segments];
    while (queue.length) {
      const s = queue.shift();
      const end = s.end.map(round);
      const [dx, dy] = [end[0] - pen[0], end[1] - pen[1]];
      if (Math.abs(dx) < 5e-4 && Math.abs(dy) < 5e-4) continue;
      if (s.type === 'line') {
        // The closing line is what `z` draws anyway.
        if (!queue.length && dist(end, from) < 1e-6) break;
        const flat = Math.abs(dy) < 5e-4 ? 'h' : Math.abs(dx) < 5e-4 ? 'v' : 'l';
        // A run of `h`s or `v`s never occurs; lines may share one `l`.
        write(flat, flat === 'h' ? [dx] : flat === 'v' ? [dy] : [dx, dy]);
      } else if (s.type === 'arc') {
        const fit = radiusFor(pen, end, s);
        if (!fit && !s.half) {
          queue.unshift(...s.split());
          continue;
        }
        const { r, large } = fit ?? { r: round(s.r), large: s.large };
        write('a', [r, r, 0, large ? 1 : 0, s.positive ? 1 : 0, dx, dy]);
      } else {
        write(
          'c',
          s.c
            .slice(1, 3)
            .flatMap((p) => [p[0] - pen[0], p[1] - pen[1]])
            .concat([dx, dy]),
        );
      }
      pen = end;
    }
    d += 'z';
  }
  return d;
}
