#!/usr/bin/env node
// Draw icons into `proposal/<set>/` for review, leaving `icons/`, `lab/` and
// the approved snapshots alone.
//
//   node tools/fill-icons/propose.mjs [--set icons|lab] [--names a,b,c]
//                                     [--sheet FILE.png] [--cols N] [--quiet]
//
// `--sheet` also draws a comparison: per icon the Lucide outline, the current
// filled icon and the proposal, large, plus the proposal at 24, 20 and 16 px.
// Every drawing is checked against the geometry it came from; the largest
// deviation is printed, and slivers or gaps too thin to render are listed.
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

const SVG = (d) => `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="currentColor"
  fill-rule="evenodd"
>
  <path d="${d}" />
</svg>
`;

async function draw(names, set) {
  const geom = await import('./lib/geom.mjs');
  const { regionToPathData } = await import('./lib/fit.mjs');
  const { useLabOverrides } = await import('./lib/overrides.mjs');
  const { makeRenderer } = await import('./lib/render.mjs');
  const { pathToSubpaths } = await import('./lib/parse.mjs');
  await geom.initGeom();
  useLabOverrides(set === 'lab');
  const render = makeRenderer(join(root, 'outline', set));
  const out = [];
  for (const name of names) {
    try {
      const region = render(name);
      const d = regionToPathData(region);
      if (!d) throw new Error('empty result');
      writeFileSync(join(root, 'proposal', set, `${name}.svg`), SVG(d));
      // Does the written path still cover exactly the region it came from?
      const back = pathToSubpaths(d).map((s) => geom.toClipper(s.pts));
      const drawn = geom.evenOdd(back);
      const off = [geom.difference(drawn, region), geom.difference(region, drawn)];
      let deviation = 0;
      for (const w of [0.005, 0.01, 0.02, 0.05]) {
        if (off.some((r) => geom.area(geom.inflate(r, -w / 2)) > 1e-5)) deviation = w;
      }
      // Ink thinner than 0.9 units, and gaps narrower than 0.9, vanish at 16px.
      const thin = (r, t) =>
        geom
          .components(geom.difference(r, geom.inflate(geom.inflate(r, -t / 2), t / 2 + 0.02)))
          .filter((p) => geom.area(p) > 0.12);
      const box = geom.fillRegion([
        {
          closed: true,
          pts: [
            [-2, -2],
            [26, -2],
            [26, 26],
            [-2, 26],
          ],
        },
      ]);
      const notes = [];
      const at = (p) => {
        const b = geom.bounds(p);
        return `${((b.minX + b.maxX) / 2).toFixed(1)},${((b.minY + b.maxY) / 2).toFixed(1)}`;
      };
      const ink = thin(region, 0.9);
      const gap = thin(geom.difference(box, region), 0.9);
      if (ink.length) notes.push(`thin ink at ${ink.map(at).join(' ')}`);
      if (gap.length) notes.push(`narrow gap at ${gap.map(at).join(' ')}`);
      const b = geom.bounds(region);
      if (b.minX < 0.45 || b.minY < 0.45 || b.maxX > 23.55 || b.maxY > 23.55) {
        notes.push(
          `leaves the 1..23 live area (${[b.minX, b.minY, b.maxX, b.maxY].map((v) => v.toFixed(1)).join(',')})`,
        );
      }
      out.push({ name, bytes: d.length, area: geom.area(region), deviation, notes });
    } catch (error) {
      out.push({ name, error: String(error?.message ?? error) });
    }
  }
  return out;
}

async function sheet(file, set, names, cols) {
  const { Resvg } = await import('@resvg/resvg-js');
  const inner = (f) =>
    existsSync(f)
      ? readFileSync(f, 'utf8')
          .replace(/^[\s\S]*?<svg[^>]*>/, '')
          .replace(/<\/svg>\s*$/, '')
      : '';
  const big = 150;
  const cellW = big * 3 + 70;
  const cellH = big + 34;
  const rows = Math.ceil(names.length / cols);
  const ink = '#111827';
  let body = '';
  names.forEach((name, i) => {
    const x = (i % cols) * cellW + 14;
    const y = Math.floor(i / cols) * cellH + 8;
    const s = big / 24;
    const outline = inner(join(root, 'outline', set, `${name}.svg`));
    const now = inner(join(root, set, `${name}.svg`));
    const next = inner(join(root, 'proposal', set, `${name}.svg`));
    const filled = (px, py, k, g) =>
      `<g transform="translate(${px} ${py}) scale(${k})" fill="${ink}" fill-rule="evenodd">${g}</g>`;
    body +=
      `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="#9ca3af" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${outline}</g>` +
      filled(x + big + 6, y, s, now.replaceAll('currentColor', '#64748b')).replace(ink, '#64748b') +
      `<rect x="${x + big * 2 + 10}" y="${y}" width="${big}" height="${big}" fill="#f1f5f9"/>` +
      filled(x + big * 2 + 10, y, s, next) +
      filled(x + big * 3 + 16, y + 4, 1, next) +
      filled(x + big * 3 + 16, y + 40, 20 / 24, next) +
      filled(x + big * 3 + 16, y + 72, 16 / 24, next) +
      `<text x="${x}" y="${y + big + 16}" font-family="Helvetica, Arial, sans-serif" font-size="14" fill="#374151">${name}</text>`;
  });
  const [w, h] = [cols * cellW, rows * cellH + 10];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng());
}

if (!isMainThread) {
  parentPort.postMessage(await draw(workerData.names, workerData.set));
} else {
  const argv = process.argv.slice(2);
  const arg = (flag, fallback) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : fallback);
  const set = arg('--set', 'icons');
  const all = readdirSync(join(root, 'outline', set))
    .filter((f) => f.endsWith('.svg'))
    .map((f) => basename(f, '.svg'))
    .sort();
  const wanted = arg('--names', null)
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const unknown = (wanted ?? []).filter((n) => !all.includes(n));
  if (unknown.length) console.error(`Unknown: ${unknown.join(', ')}`);
  const names = wanted ? wanted.filter((n) => all.includes(n)) : all;
  mkdirSync(join(root, 'proposal', set), { recursive: true });

  const jobs = Math.max(
    1,
    Math.min(Number(arg('--jobs', cpus().length)), Math.ceil(names.length / 12)),
  );
  const shards = Array.from({ length: jobs }, () => []);
  names.forEach((n, i) => shards[i % jobs].push(n));
  const results = (
    jobs === 1
      ? [await draw(names, set)]
      : await Promise.all(
          shards.map(
            (s) =>
              new Promise((ok, fail) => {
                const w = new Worker(fileURLToPath(import.meta.url), {
                  workerData: { names: s, set },
                });
                w.on('message', ok);
                w.on('error', fail);
              }),
          ),
        )
  ).flat();

  const good = results.filter((r) => !r.error);
  console.log(
    `Drew ${good.length}/${names.length} (avg path ${Math.round(good.reduce((t, r) => t + r.bytes, 0) / Math.max(1, good.length))} chars)`,
  );
  if (!argv.includes('--quiet')) {
    for (const r of good) {
      const notes = [...r.notes];
      if (r.deviation >= 0.02) notes.unshift(`path strays ${r.deviation} from the geometry`);
      if (notes.length) console.log(`  ${r.name}: ${notes.join('; ')}`);
    }
  }
  for (const r of results.filter((x) => x.error)) console.error(`  FAILED ${r.name}: ${r.error}`);
  if (arg('--report', null)) writeFileSync(arg('--report'), JSON.stringify(results, null, 1));
  if (arg('--sheet', null)) {
    await sheet(arg('--sheet'), set, names, Number(arg('--cols', names.length > 6 ? 3 : 2)));
    console.log(`Sheet: ${resolve(arg('--sheet'))}`);
  }
  if (results.some((r) => r.error)) process.exit(1);
}
