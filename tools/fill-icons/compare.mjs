#!/usr/bin/env node
// Build `proposal/review.html`: every changed icon, current beside proposed.
// Click a card to keep the current drawing; the page collects those names.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dir = join(root, 'proposal/concepts');
const inner = (f) =>
  readFileSync(join(root, f), 'utf8')
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
const TITLES = {
  arrows: 'Arrows',
  'books-notes': 'Books and notes',
  'circles-badges': 'Circles and badges',
  'dev-devices': 'Code and devices',
  files: 'Files',
  folders: 'Folders and calendars',
  food: 'Food',
  'home-misc': 'Home and objects',
  lab: 'Lucide Lab',
  layout: 'Layout',
  'lines-text': 'Text and charts',
  'media-draw': 'Media and tools',
  messages: 'Messages',
  people: 'People',
  'security-map': 'Security and places',
  squares: 'Squares',
  time: 'Time and weather',
  'transport-nature': 'Transport and nature',
};
const groups = {};
let same = 0;
for (const f of readdirSync(dir).sort()) {
  const batch = f.replace('.json', '');
  const key = batch.replace(/-\d$/, '');
  const set = key === 'lab' ? 'lab' : 'icons';
  for (const [n, e] of Object.entries(JSON.parse(readFileSync(join(dir, f), 'utf8')))) {
    if (e.verdict === 'keep') {
      same += 1;
      continue;
    }
    (groups[key] ??= []).push({
      n,
      s: set,
      v: e.verdict,
      c: e.concept,
      w: e.change ?? '',
      a: inner(`${set}/${n}.svg`),
      b: inner(`proposal/${set}/${n}.svg`),
    });
  }
}
const data = Object.entries(groups).map(([k, items]) => ({
  t: TITLES[k] ?? k,
  items: items.sort((x, y) => x.n.localeCompare(y.n)),
}));
const total = data.reduce((t, g) => t + g.items.length, 0);
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Filled Lucide redraw</title>
<style>
:root{--bg:#fafafa;--card:#fff;--ink:#18181b;--dim:#71717a;--line:#e4e4e7;--old:#a1a1aa;--no:#dc2626;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#131316;--card:#1c1c20;--ink:#f4f4f5;--dim:#a1a1aa;--line:#2e2e34;--old:#71717a;--no:#f87171;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,sans-serif}
header{position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:1px solid var(--line);padding:12px 16px;display:flex;gap:10px 16px;align-items:center;flex-wrap:wrap}
h1{font-size:16px;margin:0}header p{margin:0;color:var(--dim);flex:1 1 280px}
input,button,select{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 10px}
button{cursor:pointer}main{padding:0 16px 48px}h2{font-size:15px;margin:28px 0 10px}h2 span{color:var(--dim);font-weight:400}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(196px,1fr));gap:8px}
.c{all:unset;box-sizing:border-box;cursor:pointer;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;display:block}
.c:focus-visible{outline:2px solid var(--ink)}.r{display:flex;align-items:center;gap:12px}
.c svg{display:block;fill:currentColor;fill-rule:evenodd}.o{color:var(--old)}.s{display:grid;gap:8px;margin-left:auto}
.n{margin-top:10px;font-weight:550;overflow-wrap:anywhere}.k{color:var(--dim);font-size:12px}
.c[aria-pressed=true]{border-color:var(--no)}.c[aria-pressed=true] .new{opacity:.18}.c[aria-pressed=true] .o{color:var(--ink)}
.c[aria-pressed=true] .n::after{content:" · keeping current";color:var(--no);font-weight:400}
</style></head><body>
<header><h1>Filled Lucide redraw</h1><p>Grey is the current icon, dark is the redraw. Click a card to keep the current one. ${total} changed; the other ${same.toLocaleString('en')} look the same as today.</p>
<input id="q" type="search" placeholder="Find an icon" aria-label="Find an icon"><select id="f" aria-label="Group"><option value="">All groups</option></select><button id="copy">Copy rejected names</button></header>
<main id="m"></main>
<script>
const D=${JSON.stringify(data).replaceAll('</', '<\\/')};
const K='filled-lucide-redraw';let no=new Set();try{no=new Set(JSON.parse(localStorage.getItem(K)||'[]'))}catch{}
const m=document.getElementById('m'),q=document.getElementById('q'),f=document.getElementById('f'),b=document.getElementById('copy');
const svg=(d,s,c)=>'<svg class="'+c+'" width="'+s+'" height="'+s+'" viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>';
const esc=s=>s.replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
for(const g of D)f.add(new Option(g.t,g.t));
const label=()=>{b.textContent=no.size?'Copy '+no.size+' rejected name'+(no.size>1?'s':''):'Nothing rejected yet';b.disabled=!no.size};
function draw(){const t=q.value.trim().toLowerCase();m.innerHTML=D.filter(g=>!f.value||g.t===f.value).map(g=>{const l=g.items.filter(i=>!t||i.n.includes(t));return l.length?'<h2>'+g.t+' <span>'+l.length+'</span></h2><div class="g">'+l.map(i=>{const id=(i.s==='lab'?'lab/':'')+i.n;return '<button class="c" data-id="'+id+'" aria-pressed="'+no.has(id)+'" title="'+esc(i.w)+'"><div class="r">'+svg(i.a,56,'o')+svg(i.b,56,'new')+'<div class="s new">'+svg(i.b,24,'')+svg(i.b,16,'')+'</div></div><div class="n">'+i.n+'</div><div class="k">'+esc(i.c)+'</div></button>'}).join('')+'</div>':''}).join('')||'<h2>No icon matches</h2>';label()}
m.onclick=e=>{const c=e.target.closest('.c');if(!c)return;const id=c.dataset.id;no.has(id)?no.delete(id):no.add(id);c.setAttribute('aria-pressed',no.has(id));try{localStorage.setItem(K,JSON.stringify([...no]))}catch{}label()};
b.onclick=async()=>{const t=[...no].sort().join(', ');try{await navigator.clipboard.writeText(t);b.textContent='Copied'}catch{prompt('Rejected names',t)}setTimeout(label,1200)};
q.oninput=draw;f.onchange=draw;draw();
</script></body></html>`;
writeFileSync(join(root, 'proposal/review.html'), html);
console.log(
  `proposal/review.html: ${total} changed, ${same} unchanged, ${(html.length / 1e6).toFixed(1)} MB`,
);
