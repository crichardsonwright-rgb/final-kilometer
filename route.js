// Poster-style drawings: looping route map, elevation strip, little riders, cards.
// Pure functions returning SVG/HTML strings, shared by the app and the mock-ups.
import { RA, raPoint, raWorld, raExtras } from './engine.js';

export const PAL = {
  paper: '#efe3c8', paper2: '#e6d6b4', ink: '#22303f', red: '#a3261c', sun: '#e9a43a',
  hill1: '#6f8f8a', hill2: '#41665f', tree: '#5f8a5a', tree2: '#7ea36f',
  road: '#2c3b4c', flat: '#3a4c60', up: '#a83a2c', down: '#3f7fa6', cobble: '#7a5c45', supply: '#c9962f',
  lane: '#efe3c8',
};

// Little side-view cyclist. (x,y) = bottom-centre of the wheels. dir 1 = riding right, -1 = left.
export function cyclist(x, y, color, { size = 22, dir = 1, letter = '', crashed = false, focus = false, jersey = null } = {}) {
  const s = size / 22;
  const rot = crashed ? ' rotate(80 0 -6)' : '';
  return `<g pointer-events="none" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(s * dir).toFixed(3)} ${s.toFixed(3)})${rot}">
    ${focus ? '<ellipse cx="0" cy="0" rx="15" ry="4" fill="#fff" opacity=".7"/>' : ''}
    <circle cx="-7" cy="-5.5" r="5.5" fill="none" stroke="${PAL.ink}" stroke-width="1.8"/>
    <circle cx="7.5" cy="-5.5" r="5.5" fill="none" stroke="${PAL.ink}" stroke-width="1.8"/>
    <path d="M-7 -5.5 L-1 -12 L7.5 -5.5 M-1 -12 L5 -12.5 L7.5 -5.5 M5 -12.5 L4.5 -15" stroke="${PAL.ink}" stroke-width="1.6" fill="none"/>
    <path d="M-1.5 -12.5 Q1 -22 7 -19" stroke="${color}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M-1 -12 L1 -6" stroke="${PAL.ink}" stroke-width="2" stroke-linecap="round"/>
    <circle cx="8.5" cy="-21.5" r="3.3" fill="${color}" stroke="${PAL.ink}" stroke-width="1.1"/>
    ${jersey ? `<g transform="translate(-9 -22)"><path d="M-4 -3 L-1.5 -4.5 L1.5 -4.5 L4 -3 L4 -0.5 L2.5 -0.5 L2.5 4 L-2.5 4 L-2.5 -0.5 L-4 -0.5Z" fill="${{ yellow: '#f2c230', green: '#3f9b4a', polka: '#fff' }[jersey]}" stroke="${PAL.ink}" stroke-width=".8"/>${jersey === 'polka' ? '<circle cx="-1" cy="0" r=".9" fill="#c62828"/><circle cx="1.2" cy="2.2" r=".9" fill="#c62828"/><circle cx="1" cy="-2.2" r=".8" fill="#c62828"/>' : ''}</g>` : ''}
    ${letter ? `<g transform="scale(${dir} 1)"><text x="${dir * 1}" y="-26" font-size="8.5" font-weight="800" text-anchor="middle" fill="${PAL.ink}" font-family="'Josefin Sans',sans-serif">${letter}</text></g>` : ''}
  </g>`;
}

// Elevation profile: +1 per climb square, -1 per descent square.
export function elevations(squares) {
  const e = [];
  let h = 0;
  squares.forEach((q, i) => { if (q.t === 'up') h += 1; if (i > 0 && squares[i - 1].t === 'down') h -= 1; e.push(h); });
  return e;
}

// Poster elevation strip. riders: [{pos, color}]
export function elevationStrip(track, riders = [], opts = {}) {
  const { width = 360, height = 70, windowFrom = null, windowTo = null } = opts;
  const sq = track.squares;
  const n = sq.length;
  const e = elevations(sq);
  const lo = Math.min(...e), hi = Math.max(...e, lo + 5);
  const base = height - 8;
  const y = (v) => base - ((v - lo) / (hi - lo)) * (height - 30);
  const dx = width / n;
  let pts = `0,${height} `;
  sq.forEach((_, i) => { pts += `${(i * dx).toFixed(1)},${y(e[i]).toFixed(1)} ${((i + 1) * dx).toFixed(1)},${y(e[i]).toFixed(1)} `; });
  pts += `${width},${height}`;
  let s = `<rect width="${width}" height="${height}" fill="${PAL.paper}"/>`;
  s += `<circle cx="${width * 0.86}" cy="18" r="11" fill="${PAL.sun}" opacity=".9"/>`;
  s += `<polygon points="${pts}" fill="${PAL.hill2}"/>`;
  // terrain ribbon along the top edge
  sq.forEach((q, i) => {
    const c = q.t === 'up' ? PAL.up : q.t === 'down' ? PAL.down : q.t === 'cobble' ? PAL.cobble : q.t === 'supply' ? PAL.supply : null;
    if (c) s += `<rect x="${(i * dx).toFixed(1)}" y="${y(e[i]).toFixed(1)}" width="${(dx + 0.4).toFixed(1)}" height="4" fill="${c}"/>`;
  });
  s += `<rect x="0" y="0" width="${(5 * dx).toFixed(1)}" height="${height}" fill="${PAL.paper}" opacity=".55"/>`;
  if (windowFrom != null) s += `<rect x="${(windowFrom * dx).toFixed(1)}" y="1" width="${((windowTo - windowFrom) * dx).toFixed(1)}" height="${height - 2}" fill="none" stroke="${PAL.ink}" stroke-width="1.5" stroke-dasharray="3 2" rx="3"/>`;
  const fx = track.finish * dx;
  s += `<line x1="${fx}" x2="${fx}" y1="8" y2="${height}" stroke="${PAL.ink}" stroke-width="1.5"/><path d="M${fx} 8 h10 v7 h-10z" fill="${PAL.red}"/>`;
  if (track.refresh >= 0) { const rx = (track.refresh + 1) * dx; s += `<line x1="${rx}" x2="${rx}" y1="14" y2="${height}" stroke="${PAL.supply}" stroke-width="2"/><text x="${rx}" y="12" font-size="9" text-anchor="middle" fill="${PAL.ink}" font-family="'Josefin Sans',sans-serif" font-weight="700">+24</text>`; }
  for (const t of opts.tokens || []) if (t.left.length) s += `<rect x="${(t.pos * dx).toFixed(1)}" y="${height - 10}" width="${Math.max(3, dx).toFixed(1)}" height="8" fill="${t.side === 'sprint' ? '#3f9b4a' : '#fff'}" stroke="${PAL.ink}" stroke-width=".8"/>`;
  for (const r of riders) {
    if (r.pos < 0) continue;
    s += cyclist((r.pos + 0.5) * dx, y(e[r.pos]) - 1, r.color, { size: 14 });
  }
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" preserveAspectRatio="none" style="display:block">${s}</svg>`;
}

// ---------- Route map drawn from the real piece geometry ----------
// track.geom: one entry per square {x,y,h,a} in road units (1 unit = 1 square long, road 1 unit wide).
function stepG(g, u) {
  const a = g.a;
  if (!a) return { x: g.x + Math.cos(g.h) * u, y: g.y + Math.sin(g.h) * u, h: g.h };
  return { x: g.x + (Math.sin(g.h + a * u) - Math.sin(g.h)) / a, y: g.y - (Math.cos(g.h + a * u) - Math.cos(g.h)) / a, h: g.h + a * u };
}
function onSq(g, u, off = 0) { const q = stepG(g, u * (g.len || 1)); return { x: q.x - Math.sin(q.h) * off, y: q.y + Math.cos(q.h) * off, h: q.h }; }
const sqWidth = (q) => (q.split ? 1.9 : q.narrow ? 0.62 : q.lanes >= 3 ? 1.45 : 1);
// Roundabout split lanes: the inner lane cuts the corner in front of the island, the outer lane goes round it.
const RA_W = 0.56;
function raCell(track, p, lane) {
  const q = track.squares[p];
  const g0 = track.geom[p - q.k];
  if (lane === 0) return { g0, path: RA.inner, t0: (q.k - 2) / 3, t1: (q.k - 1) / 3, off: 0 };
  return { g0, path: RA.outer, t0: q.k / 5, t1: (q.k + 1) / 5, off: 0 };
}
const cellAt = (cell, t, off = 0) => raPoint(cell.g0, cell.path, t, off);

// Picks a rotation (multiple of 45°) so the whole course fills a viewport of the given height/width ratio.
export function bestRotation(track, aspect = 1.3) {
  const pts = track.geom.map((g) => onSq(g, 0.5));
  let best = 0, bestS = -1;
  for (let k = 0; k < 8; k++) {
    const t = (k * Math.PI) / 4, c = Math.cos(t), s = Math.sin(t);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { const x = p.x * c - p.y * s, y = p.x * s + p.y * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const sc = Math.min(1 / (x1 - x0 + 3), aspect / (y1 - y0 + 3)) * (k % 2 ? 1 : 1.04);
    if (sc > bestS) { bestS = sc; best = k; }
  }
  return best;
}

// opts: width/height (viewport px), scale (px per square; 0 = fit the whole course), rot (0-7),
// highlight [pos], ghost pos, tokens, letters, numbers, labels (piece labels), clash (tile index)
export function routeMap(track, riders = [], opts = {}) {
  const U = 40;
  const sq = track.squares;
  const geom = track.geom;
  const rot = opts.rot ?? 0;
  const th = (rot * Math.PI) / 4, ct = Math.cos(th), st = Math.sin(th);
  const R = (p) => ({ x: p.x * ct - p.y * st, y: p.x * st + p.y * ct });
  const mids = geom.map((g) => R(onSq(g, 0.5)));
  geom.forEach((g) => { if (g.ra0) for (const e of raExtras(g)) mids.push(R(e)); });
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of mids) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const pad = 1.5;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const VW = (x1 - x0) * U, VH = (y1 - y0) * U;
  const T = (p) => { const r = R(p); return { x: (r.x - x0) * U, y: (r.y - y0) * U }; };
  const f = (n) => n.toFixed(1);
  const pt = (g, u, off) => T(onSq(g, u, off));
  const poly = (g, w, n = g.a ? 5 : 1) => {
    const L = [], Rt = [];
    for (let i = 0; i <= n; i++) { const u = i / n; L.push(pt(g, u, -w / 2)); Rt.push(pt(g, u, w / 2)); }
    return [...L, ...Rt.reverse()].map((p) => `${f(p.x)},${f(p.y)}`).join(' ');
  };
  const cellPoly = (cell, w, t0 = cell.t0, t1 = cell.t1, off = cell.off) => {
    const L = [], Rt = [];
    for (let i = 0; i <= 6; i++) { const t = t0 + ((t1 - t0) * i) / 6; L.push(T(cellAt(cell, t, off - w / 2))); Rt.push(T(cellAt(cell, t, off + w / 2))); }
    return [...L, ...Rt.reverse()].map((q) => `${f(q.x)},${f(q.y)}`).join(' ');
  };
  // Polygon for a square, or for one lane of a roundabout split (lane null = the outer lane).
  const sqPoly = (p, w, lane = null) => (sq[p].split ? cellPoly(raCell(track, p, lane === 0 && sq[p].k >= 2 ? 0 : 1), RA_W + (w - sqWidth(sq[p]))) : poly(geom[p], w));
  const line = (g, u, w) => { const a = pt(g, u, -w / 2), b = pt(g, u, w / 2); return `x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}"`; };
  let rnd = opts.seed ?? 7;
  const rand = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };
  const fitScale = Math.min((opts.width || 360) / (VW / U), (opts.height || 480) / (VH / U));
  const scale = opts.scale ? Math.max(opts.scale, fitScale) : fitScale; // px per square
  const small = scale < 22;

  let s = `<rect width="${f(VW)}" height="${f(VH)}" fill="${PAL.paper}"/>`;
  // fields and trees away from the road
  const near = (x, y, d) => mids.some((m) => (m.x - x) ** 2 + (m.y - y) ** 2 < d * d);
  const area = (x1 - x0) * (y1 - y0);
  for (let i = 0; i < area / 9; i++) {
    const x = x0 + rand() * (x1 - x0), y = y0 + rand() * (y1 - y0);
    if (near(x, y, 1.6)) continue;
    const px = (x - x0) * U, py = (y - y0) * U;
    if (rand() < 0.25) s += `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(U * (0.6 + rand() * 0.6))}" ry="${f(U * (0.35 + rand() * 0.3))}" fill="${rand() > 0.5 ? '#dfe2bf' : PAL.paper2}"/>`;
    else s += `<circle cx="${f(px)}" cy="${f(py)}" r="${f(U * (0.12 + rand() * 0.14))}" fill="${rand() > 0.5 ? PAL.tree : PAL.tree2}"/>`;
  }
  // road outline, then squares
  geom.forEach((g, p) => {
    if (g.hidden) return;
    if (!sq[p].split) { s += `<polygon points="${poly(g, sqWidth(sq[p]) + 0.2)}" fill="${PAL.ink}" stroke="${PAL.ink}" stroke-width="1"/>`; return; }
    for (const l of sq[p].k >= 2 ? [0, 1] : [1]) s += `<polygon points="${cellPoly(raCell(track, p, l), RA_W + 0.2)}" fill="${PAL.ink}" stroke="${PAL.ink}" stroke-width="1"/>`;
    if (sq[p].k === 0) {
      // grass between the two lanes, and the round island with a fountain
      const g0 = geom[p], N = 24, inner = [], outer = [];
      for (let i = 0; i <= N; i++) { inner.push(T(raPoint(g0, RA.inner, i / N, -0.26))); outer.push(T(raPoint(g0, RA.outer, i / N, 0.26))); }
      s += `<polygon points="${[...inner, ...outer.reverse()].map((q) => `${f(q.x)},${f(q.y)}`).join(' ')}" fill="${PAL.tree2}" stroke="${PAL.hill2}" stroke-width="1.2"/>`;
      const m = T(raWorld(g0, RA.C[0], RA.C[1]));
      const r = RA.island * U;
      s += `<circle cx="${f(m.x)}" cy="${f(m.y)}" r="${f(r)}" fill="#cdb98f" stroke="${PAL.ink}" stroke-width="1.5"/>`;
      for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; s += `<circle cx="${f(m.x + Math.cos(a) * r * 0.42)}" cy="${f(m.y + Math.sin(a) * r * 0.42)}" r="${f(r * 0.36)}" fill="#8cc3d8"/>`; }
      s += `<circle cx="${f(m.x)}" cy="${f(m.y)}" r="${f(r * 0.42)}" fill="#8cc3d8"/><circle cx="${f(m.x)}" cy="${f(m.y)}" r="${f(r * 0.16)}" fill="#fff" stroke="${PAL.ink}" stroke-width="1"/>`;
      for (let k = 0; k < 7; k++) { const a = (k * 2 * Math.PI) / 7 + 0.3; s += `<circle cx="${f(m.x + Math.cos(a) * r * 0.9)}" cy="${f(m.y + Math.sin(a) * r * 0.9)}" r="${f(r * 0.13)}" fill="${PAL.tree}"/>`; }
    }
  });
  const clashSet = opts.clash != null && opts.clash >= 0 ? opts.clash : null;
  geom.forEach((g, p) => {
    if (g.hidden) return;
    const q = sq[p];
    const fill = p < 5 ? '#55677a' : q.t === 'flat' ? PAL.flat : PAL[q.t];
    if (q.split) {
      for (const l of q.k >= 2 ? [0, 1] : [1]) {
        const c = raCell(track, p, l);
        s += `<polygon points="${cellPoly(c, RA_W)}" fill="${fill}" stroke="${fill}" stroke-width=".8"/>`;
        const a = T(cellAt(c, c.t0, -RA_W / 2)), b = T(cellAt(c, c.t0, RA_W / 2));
        s += `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${PAL.lane}" stroke-width=".9" opacity=".5"/>`;
        if (q.hazard && q.w !== 'wet') s += `<polygon points="${cellPoly(c, RA_W - 0.1)}" fill="none" stroke="${PAL.sun}" stroke-width="3"/>`;
      }
      if (clashSet != null && g.ti === clashSet) s += `<polygon points="${poly(g, 2.1)}" fill="rgba(198,40,40,.35)" stroke="#c62828" stroke-width="3"/>`;
      return;
    }
    s += `<polygon points="${poly(g, sqWidth(q))}" fill="${fill}" stroke="${fill}" stroke-width=".8" ${p > track.finish ? 'opacity=".6"' : ''}/>`;
    if (q.fork) {
      // arrow: take the inner lane if you can
      const inSide = (geom[p + 1]?.a ?? 1) < 0 ? -1 : 1;
      const a = pt(g, 0.25, -inSide * 0.15), b = pt(g, 0.8, inSide * 0.25);
      s += `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${PAL.paper}" stroke-width="2.5" opacity=".8"/><circle cx="${f(b.x)}" cy="${f(b.y)}" r="3.5" fill="${PAL.paper}" opacity=".8"/>`;
    }
    if (q.narrow) {
      // wet single-lane squares of a sharp-corners tile: wavy blue edges and a puddle
      for (const side of [-1, 1]) {
        let d = '';
        for (let i = 0; i <= 12; i++) { const c = pt(g, i / 12, side * (sqWidth(q) / 2 - 0.06 - (i % 2) * 0.07)); d += `${i ? 'L' : 'M'}${f(c.x)} ${f(c.y)}`; }
        s += `<path d="${d}" stroke="#8cc3d8" stroke-width="2.2" fill="none"/>`;
      }
      const m = pt(g, 0.5, 0);
      s += `<ellipse cx="${f(m.x)}" cy="${f(m.y)}" rx="5" ry="3" fill="#8cc3d8" opacity=".75"/>`;
    } else if (q.hazard && q.w !== 'wet') s += `<polygon points="${poly(g, sqWidth(q) - 0.12)}" fill="none" stroke="${PAL.sun}" stroke-width="3"/>`;
    if (clashSet != null && g.ti === clashSet) s += `<polygon points="${poly(g, sqWidth(q) + 0.2)}" fill="rgba(198,40,40,.35)" stroke="#c62828" stroke-width="3"/>`;
    if (q.t === 'cobble') for (let k = 0; k < 7; k++) { const c = pt(g, 0.1 + rand() * 0.8, (rand() - 0.5) * 0.8); s += `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="1.6" fill="${PAL.paper}" opacity=".5"/>`; }
  });
  // lane dividers, square edges and piece joints
  geom.forEach((g, p) => {
    const q = sq[p], w = sqWidth(q);
    if (q.split || g.hidden) return;
    for (let l = 1; l < q.lanes; l++) {
      const off = -w / 2 + (w * l) / q.lanes;
      const n = g.a ? 4 : 1;
      let d = '';
      for (let i = 0; i <= n; i++) { const c = pt(g, i / n, off); d += `${i ? 'L' : 'M'}${f(c.x)} ${f(c.y)}`; }
      s += `<path d="${d}" stroke="${PAL.lane}" stroke-width="1" stroke-dasharray="3 3" opacity=".6" fill="none"/>`;
    }
    const joint = p > 0 && geom[p - 1].ti !== g.ti;
    if (p > 0) s += `<line ${line(g, 0, sq[p - 1].split ? 1 : Math.max(w, sqWidth(sq[p - 1])))} stroke="${joint ? PAL.ink : PAL.lane}" stroke-width="${joint ? 2.4 : 0.9}" opacity="${joint ? 0.9 : 0.45}"/>`;
  });
  // start line, finish line, markers beside the road
  if (geom[5]) s += `<line ${line(geom[5], 0, 1)} stroke="${PAL.paper}" stroke-width="4"/>`;
  const side = (p, u, off) => pt(geom[p], u, off);
  const fin = track.finish;
  if (geom[fin]) {
    const g = geom[fin];
    for (let k = 0; k < 8; k++) for (let r = 0; r < 2; r++) {
      const a = onSq(g, r * 0.12, -0.5 + k / 8), b = onSq(g, r * 0.12, -0.5 + (k + 1) / 8), c = onSq(g, (r + 1) * 0.12, -0.5 + (k + 1) / 8), d = onSq(g, (r + 1) * 0.12, -0.5 + k / 8);
      s += `<polygon points="${[a, b, c, d].map((p) => { const t = T(p); return `${f(t.x)},${f(t.y)}`; }).join(' ')}" fill="${(k + r) % 2 ? '#fff' : PAL.ink}"/>`;
    }
    const fl = side(fin, 0.05, -0.75);
    s += `<g transform="translate(${f(fl.x)} ${f(fl.y)})"><rect x="-1.2" y="-22" width="2.4" height="22" fill="${PAL.ink}"/><path d="M1 -22 h14 v9 h-14z" fill="${PAL.red}"/></g>`;
  }
  geom.forEach((g, p) => {
    const q = sq[p];
    const w = sqWidth(q);
    if (q.w) { const c = side(p, 0.5, -(w / 2 + 0.35)); s += `<text x="${f(c.x)}" y="${f(c.y + 4)}" font-size="12" text-anchor="middle">${{ tail: '⏩', head: '⏪', cross: '↔', wet: '💧' }[q.w]}</text>`; }
    const toGo = fin - p;
    if (opts.numbers !== false && !small && toGo > 0 && toGo % 10 === 0 && p >= 5) { const c = side(p, 0.5, w / 2 + 0.38); s += `<text x="${f(c.x)}" y="${f(c.y + 4)}" font-size="11" text-anchor="middle" fill="${PAL.ink}" font-family="'Josefin Sans',sans-serif" font-weight="800">${toGo}</text>`; }
    if (p === track.refresh) { const c = side(p, 0.5, w / 2 + 0.55); s += `<g transform="translate(${f(c.x)} ${f(c.y)})"><rect x="-15" y="-7.5" width="30" height="15" rx="4" fill="${PAL.supply}" stroke="${PAL.ink}"/><text y="4" font-size="10" text-anchor="middle" fill="${PAL.ink}" font-weight="800" font-family="'Josefin Sans',sans-serif">+24</text></g>`; }
    if (opts.labels && track.pieces && g.ti >= 0 && (p === 0 || geom[p - 1].ti !== g.ti) && track.pieces[g.ti]) {
      const c = side(p, 0.5, (g.lside || (g.a < 0 ? 1 : -1)) * (w / 2 + 0.42));
      if (track.piecesDark) {
        // tile codes: a white box or a black box, like the corner of the tile
        const dk = track.piecesDark[g.ti];
        s += `<g transform="translate(${f(c.x)} ${f(c.y)})"><rect x="-9" y="-9" width="18" height="18" rx="3" fill="${dk ? PAL.ink : '#fff'}" stroke="${PAL.ink}" stroke-width="1.4"/><text y="4.2" font-size="12" text-anchor="middle" font-weight="800" fill="${dk ? '#fff' : PAL.ink}" font-family="'Josefin Sans',sans-serif">${track.pieces[g.ti]}</text></g>`;
      } else s += `<g transform="translate(${f(c.x)} ${f(c.y)})"><circle r="9.5" fill="#fff" stroke="${PAL.ink}" stroke-width="1.2"/><text y="3.6" font-size="${track.pieces[g.ti].length > 2 ? 8 : 9.5}" text-anchor="middle" font-weight="800" fill="${PAL.ink}" font-family="'Josefin Sans',sans-serif">${track.pieces[g.ti]}</text></g>`;
    }
  });
  // sprint / mountain points
  for (const t of opts.tokens || []) {
    if (!t.left.length || !geom[t.pos]) continue;
    const c = side(t.pos, 0.5, -(sqWidth(sq[t.pos]) / 2 + 0.25));
    const wide = t.left.length > 2 ? 24 : 17;
    s += `<g transform="translate(${f(c.x)} ${f(c.y)})" pointer-events="none"><rect x="-1.2" y="-22" width="2.4" height="22" fill="${PAL.ink}"/>
      <path d="M1 -22 h${wide} l-4 5.5 l4 5.5 h-${wide}z" fill="${t.side === 'sprint' ? '#3f9b4a' : t.side === 'check' ? PAL.sun : '#fff'}" stroke="${PAL.ink}" stroke-width="1"/>
      ${t.side === 'mountain' ? '<circle cx="5" cy="-19" r="1.5" fill="#c62828"/><circle cx="11" cy="-14" r="1.5" fill="#c62828"/><circle cx="16" cy="-19" r="1.5" fill="#c62828"/>' : ''}
      <text x="${t.left.length > 2 ? 12 : 8.5}" y="-13.6" font-size="8.5" font-weight="800" text-anchor="middle" fill="${t.side === 'sprint' ? '#fff' : PAL.ink}" font-family="'Josefin Sans',sans-serif">${t.left.join('·')}</text></g>`;
  }
  // tappable / preview squares
  for (const p of opts.highlight || []) if (geom[p]) s += `<polygon class="sq hl" data-pos="${p}" points="${sqPoly(p, sqWidth(sq[p]) - 0.06)}" fill="rgba(233,164,58,.3)" stroke="${PAL.sun}" stroke-width="3" stroke-dasharray="5 3" style="cursor:pointer"/>`;
  // a full square the rider was aiming for: glowing red
  for (const d of opts.danger || []) if (geom[d.pos]) s += `<polygon class="danger" points="${sqPoly(d.pos, sqWidth(sq[d.pos]) - 0.04, d.lane)}" fill="rgba(198,40,40,.45)" stroke="#e53935" stroke-width="4"/>`;
  const gh = opts.ghost == null ? null : typeof opts.ghost === 'object' ? opts.ghost : { pos: opts.ghost, lane: null };
  if (gh && geom[gh.pos]) s += `<polygon points="${sqPoly(gh.pos, sqWidth(sq[gh.pos]) - 0.06, gh.lane)}" fill="${PAL.paper}" opacity=".45" stroke="#fff" stroke-width="2.5"/>`;
  // riders (lane 0 = right-hand side of travel; negative lanes are on the verge)
  const ordered = riders.filter((r) => r.pos >= 0 && geom[r.pos]).sort((a, b) => (a.focus ? 1 : 0) - (b.focus ? 1 : 0));
  for (const rd of ordered) {
    const q = sq[rd.pos], w = sqWidth(q);
    let c, hv;
    if (q.split) {
      const cell = raCell(track, rd.pos, rd.lane === 0 ? 0 : 1);
      const tm = (cell.t0 + cell.t1) / 2;
      c = T(cellAt(cell, tm));
      const a1 = T(cellAt(cell, tm - 0.04)), b1 = T(cellAt(cell, tm + 0.04));
      hv = b1.x - a1.x;
    } else {
      const off = w / 2 - ((rd.lane ?? 0) + 0.5) * (w / q.lanes);
      c = pt(geom[rd.pos], 0.5, off);
      const a1 = T(onSq(geom[rd.pos], 0.3)), b1 = T(onSq(geom[rd.pos], 0.7));
      hv = b1.x - a1.x;
    }
    const size = q.split ? 26 : Math.min(30, (U / q.lanes) * 1.25 + 6);
    s += cyclist(c.x, c.y + size * 0.18, rd.color, { size, dir: hv < -0.05 ? -1 : 1, letter: opts.letters === false || small ? '' : rd.letter, crashed: rd.crashed, focus: rd.focus, jersey: rd.jersey });
  }
  const pxW = Math.round((VW / U) * scale), pxH = Math.round((VH / U) * scale);
  const geo = (p) => { const c = pt(geom[Math.max(0, Math.min(geom.length - 1, p))], 0.5, 0); return { x: (c.x / U) * scale, y: (c.y / U) * scale }; };
  return { svg: `<svg viewBox="0 0 ${f(VW)} ${f(VH)}" width="${pxW}" height="${pxH}" style="display:block">${s}</svg>`, width: pxW, height: pxH, geo, scale };
}

// Poster energy card
export function cardHtml(value, { fatigue = false, selected = false, small = false } = {}) {
  return `<div class="pcard${fatigue ? ' f' : ''}${selected ? ' sel' : ''}${small ? ' sm' : ''}"><span>${value}</span>${fatigue ? '<small>tired</small>' : ''}</div>`;
}
