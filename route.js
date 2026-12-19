// Poster-style drawings: looping route map, elevation strip, little riders, cards.
// Pure functions returning SVG/HTML strings, shared by the app and the mock-ups.
import { RA, raPoint, raWorld, raExtras } from './engine.js';

export const PAL = {
  paper: '#efe3c8', paper2: '#e6d6b4', ink: '#22303f', red: '#a3261c', sun: '#e9a43a',
  hill1: '#6f8f8a', hill2: '#41665f', tree: '#5f8a5a', tree2: '#7ea36f',
  road: '#2c3b4c', flat: '#3a4c60', up: '#a83a2c', down: '#3f7fa6', cobble: '#7a5c45', supply: '#c9962f',
  lane: '#efe3c8',
};

// Crosswind sign: three curled gust lines on a white disc with a dark ring, so it reads
// on any terrain colour beside the road. (x,y) = centre; r = disc radius.
export const WIND_GUSTS = 'M-6.5 -3.2 H2.2 A2.6 2.6 0 1 0 -0.4 -5.8 M-7.5 0.6 H5 A2.8 2.8 0 1 1 2.2 3.4 M-6 4.3 H-0.6';
export function windIcon(x, y, r = 10) {
  const k = r / 10;
  return `<g pointer-events="none" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k.toFixed(3)})"><circle r="10" fill="#fff" stroke="${PAL.ink}" stroke-width="1.6"/><path d="${WIND_GUSTS}" fill="none" stroke="${PAL.down}" stroke-width="2.1" stroke-linecap="round"/></g>`;
}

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

// ---------- Rider badges ----------
// A wheel in the team colour with R (Rouleur) or S (Sprinter) in it. Teams use a brighter tone than the muted squares,
// with an ink tyre and a white edge so they read on dark road and light squares alike. On a square of its own colour
// (red on a climb, blue on a descent, gold on a feed zone) the tone shifts further.
const BADGE_POP = { '#a3261c': '#ec3a26', '#1f5f99': '#3d93ea', '#3f7d4a': '#52c45e', '#2b2b2b': '#1b1b1b', '#b84a7a': '#f26aa9', '#d8a03a': '#ffd23f' };
const BADGE_CLASH = { '#a3261c': '#ff2a1a', '#1f5f99': '#8fd0ff', '#d8a03a': '#fff27a' };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function badgeTone(team, under = null) {
  const pop = BADGE_POP[team] || team;
  if (under && BADGE_CLASH[team]) { const a = rgb(pop), b = rgb(under); if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 110) return BADGE_CLASH[team]; }
  return pop;
}
export const BADGE_R = 13.5; // outer radius (white edge included) at scale 1
const JERSEY_RING = { yellow: '#f2c230', green: '#3f9b4a', polka: '#fff' };
// (x,y) = centre. r = outer radius in SVG units.
export function riderBadge(x, y, team, { r = BADGE_R, letter = '', under = null, crashed = false, focus = false, jersey = null } = {}) {
  const k = r / BADGE_R;
  let sp = '';
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; sp += `M0 0 L${(Math.cos(a) * 9).toFixed(1)} ${(Math.sin(a) * 9).toFixed(1)} `; }
  const ring = jersey ? JERSEY_RING[jersey] : PAL.ink;
  const fill = badgeTone(team, under);
  return `<g pointer-events="none" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k.toFixed(3)})${crashed ? ' rotate(90)' : ''}">
    <circle r="11" fill="${fill}" stroke="${focus ? PAL.sun : '#fff'}" stroke-width="5"/>
    <circle r="11" fill="${fill}" stroke="${ring}" stroke-width="${jersey ? 3.2 : 2.6}"/>
    ${jersey === 'polka' ? `<circle r="11" fill="none" stroke="#c62828" stroke-width="3.2" stroke-dasharray="2 3.2"/><circle r="12.6" fill="none" stroke="${PAL.ink}" stroke-width=".8"/>` : jersey ? `<circle r="12.6" fill="none" stroke="${PAL.ink}" stroke-width=".8"/>` : ''}
    <path d="${sp}" stroke="${PAL.ink}" stroke-width=".7" opacity=".35"/>
    ${letter ? ['stroke="#fff" stroke-width="5"', `stroke="${PAL.ink}" stroke-width="2.6"`, 'fill="#fff"'].map((st, i) => `<text y="5.6" font-size="15.5" font-weight="800" text-anchor="middle" font-family="'Josefin Sans',sans-serif" stroke-linejoin="round" ${i < 2 ? 'fill="none" ' : ''}${st}>${letter}</text>`).join('') : ''}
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
// Single-lane cobbles are drawn narrow like the tiles; two-lane cobbles are full width.
const sqWidth = (q) => (q.split ? 1.9 : q.narrow || (q.t === 'cobble' && q.lanes === 1) ? 0.62 : q.lanes >= 3 ? 1.45 : 1);
// Roundabout split lanes: the inner lane cuts the corner in front of the island, the outer lane goes round it.
const RA_W = 0.56;
function raCell(track, p, lane) {
  const q = track.squares[p];
  const g0 = track.geom[p - q.k];
  if (lane === 0) return { g0, p, path: RA.inner, t0: (q.k - 2) / 3, t1: (q.k - 1) / 3, off: 0 };
  return { g0, p, path: RA.outer, t0: q.k / 5, t1: (q.k + 1) / 5, off: 0 };
}
const cellAt = (cell, t, off = 0) => raPoint(cell.g0, cell.path, t, off);

// ---------- Tilted board ----------
// The race board is tipped back like a model on a table: north-south distances shrink by K and every square is lifted
// by its height, so climbs ramp up and descents drop away. Safeguards so no road gets hidden: the tallest climb is
// drawn at most CAP steps high (smaller climbs scaled to match), road is always drawn above the hillsides, and the
// course is turned to the angle that hides the least road (see bestRotation).
export const TILT = { K: 0.72, H: 0.21, CAP: 8, S0: 0.29, S1: 0.37 };
// Height of the road at each square boundary (index i = start of square i), lowest point 0, capped.
export function tiltHeights(squares) {
  const z = [0];
  squares.forEach((q, i) => z.push(z[i] + (q.t === 'up' ? 1 : q.t === 'down' ? -1 : 0)));
  const lo = Math.min(...z), hi = Math.max(...z) - lo;
  const k = hi > TILT.CAP ? TILT.CAP / hi : 1;
  return z.map((v) => (v - lo) * k);
}
const tiltProj = (rot, tilt) => {
  const th = (rot * Math.PI) / 4, ct = Math.cos(th), st = Math.sin(th);
  return (p, z = 0) => { const x = p.x * ct - p.y * st, y = p.x * st + p.y * ct; return tilt ? { x, y: y * TILT.K - z * TILT.H } : { x, y }; };
};
// How many squares sit under another part of the road, as drawn at this rotation.
function roadOverlap(track, rot) {
  const P = tiltProj(rot, true), z = tiltHeights(track.squares), geom = track.geom;
  const quads = geom.map((g, i) => [onSq(g, 0, -0.5), onSq(g, 1, -0.5), onSq(g, 1, 0.5), onSq(g, 0, 0.5)].map((q, k) => P(q, z[i + (k === 1 || k === 2 ? 1 : 0)])));
  const inside = (pt, poly) => { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const A = poly[a], B = poly[b]; if ((A.y > pt.y) !== (B.y > pt.y) && pt.x < ((B.x - A.x) * (pt.y - A.y)) / (B.y - A.y) + A.x) c = !c; } return c; };
  let n = 0;
  geom.forEach((g, i) => { if (g.hidden) return; const c = P(onSq(g, 0.5), (z[i] + z[i + 1]) / 2); if (quads.some((q, j) => Math.abs(i - j) > 2 && !geom[j].hidden && inside(c, q))) n++; });
  return n;
}
// Picks a rotation (multiple of 45°) so the whole course fills a viewport of the given height/width ratio.
// With tilt: among the rotations that fill at least 85% as well as the best, the one that hides the least road.
export function bestRotation(track, aspect = 1.3, tilt = false) {
  const pts = track.geom.map((g) => onSq(g, 0.5));
  const z = tilt ? tiltHeights(track.squares) : null;
  const fit = [];
  for (let k = 0; k < 8; k++) {
    const P = tiltProj(k, tilt);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    pts.forEach((p, i) => { const q = P(p, z ? (z[i] + z[i + 1]) / 2 : 0); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); });
    fit.push(Math.min(1 / (x1 - x0 + 3), aspect / (y1 - y0 + 3)) * (k % 2 ? 1 : 1.04));
  }
  const top = Math.max(...fit);
  if (!tilt) return fit.indexOf(top);
  let best = 0, bestO = Infinity;
  for (let k = 0; k < 8; k++) {
    if (fit[k] < top * 0.85) continue;
    const o = roadOverlap(track, k);
    if (o < bestO || (o === bestO && fit[k] > fit[best])) { best = k; bestO = o; }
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
  const tilt = !!opts.tilt;
  const Z = tilt ? tiltHeights(sq) : null;
  const zAt = (p, u = 0.5) => (tilt && p >= 0 && p < sq.length ? Z[p] + (Z[p + 1] - Z[p]) * u : 0);
  const gIdx = new Map(geom.map((g, i) => [g, i]));
  const R = tiltProj(rot, tilt);
  const mids = geom.map((g, i) => R(onSq(g, 0.5), zAt(i)));
  geom.forEach((g, i) => { if (g.ra0) for (const e of raExtras(g)) mids.push(R(e, zAt(i))); });
  // hillsides under raised road: their feet also count towards the map's size
  const hillSq = [];
  if (tilt) geom.forEach((g, p) => {
    if (g.hidden || sq[p].split || Math.max(Z[p], Z[p + 1]) < 0.01) return;
    hillSq.push(p);
    const w = sqWidth(sq[p]) / 2;
    for (const side of [-1, 1]) for (const u of [0, 1]) mids.push(R(onSq(g, u, side * (w + TILT.S0 + Z[p + u] * TILT.S1)), 0));
  });
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of mids) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const pad = 1.5;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const VW = (x1 - x0) * U, VH = (y1 - y0) * U;
  const T = (p, z = 0) => { const r = R(p, z); return { x: (r.x - x0) * U, y: (r.y - y0) * U }; };
  const f = (n) => n.toFixed(1);
  const pt = (g, u, off) => T(onSq(g, u, off), zAt(gIdx.get(g) ?? -1, u));
  const poly = (g, w, n = g.a ? 5 : 1) => {
    const L = [], Rt = [];
    for (let i = 0; i <= n; i++) { const u = i / n; L.push(pt(g, u, -w / 2)); Rt.push(pt(g, u, w / 2)); }
    return [...L, ...Rt.reverse()].map((p) => `${f(p.x)},${f(p.y)}`).join(' ');
  };
  const cellPoly = (cell, w, t0 = cell.t0, t1 = cell.t1, off = cell.off) => {
    const L = [], Rt = [];
    for (let i = 0; i <= 6; i++) { const t = t0 + ((t1 - t0) * i) / 6; L.push(T(cellAt(cell, t, off - w / 2), zAt(cell.p))); Rt.push(T(cellAt(cell, t, off + w / 2), zAt(cell.p))); }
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
  if (tilt) {
    const wm = geom.map((g) => onSq(g, 0.5));
    const clear = (q, p, d) => wm.every((m, j) => Math.abs(j - p) <= 3 || geom[j].hidden || (m.x - q.x) ** 2 + (m.y - q.y) ** 2 > d * d);
    const ptsOf = (arr) => arr.map((q) => `${f(q.x)},${f(q.y)}`).join(' ');
    // field strips along flat road at ground level
    const FIELDS = ['#e3c766', '#a9bd6c', '#ecd998', '#8fae64'];
    geom.forEach((g, p) => {
      const q = sq[p];
      if (g.hidden || q.split || p < 5 || Z[p] > 0.01 || Z[p + 1] > 0.01 || (q.t !== 'flat' && q.t !== 'supply')) return;
      const w = sqWidth(q) / 2;
      for (const side of [-1, 1]) {
        if (!clear(onSq(g, 0.5, side * (w + 0.9)), p, 1.25)) continue;
        const c = FIELDS[(Math.floor(p / 2) + (side > 0 ? 1 : 0)) % 4];
        s += `<polygon points="${ptsOf([0, 1, 1, 0].map((u, k) => T(onSq(g, u, side * (w + (k < 2 ? 0.35 : 1.3))), 0)))}" fill="${c}" stroke="${PAL.paper}" stroke-width="1.2"/>`;
        if (c === FIELDS[0] && rand() < 0.5) { const b = T(onSq(g, 0.5, side * (w + 0.85)), 0); s += `<circle cx="${f(b.x)}" cy="${f(b.y)}" r="${f(U * 0.11)}" fill="${PAL.sun}" stroke="${PAL.ink}" stroke-width=".8"/>`; }
      }
    });
    // hillsides: bands of green, lighter towards the top, drawn back to front; the road always goes on top
    const FR = ['#4a6f5d', '#5f8470', '#789a80', '#94b096', '#b0c8b0'], BK = ['#86a58a', '#98b79c', '#aac5ac', '#bdd3bd', '#d0e0cc'];
    const hills = hillSq.map((p) => {
      const g = geom[p], w = sqWidth(sq[p]) / 2, za = Z[p], zb = Z[p + 1], top = Math.max(za, zb);
      const step = Math.max(1.6, top / 4.5);
      const faces = [-1, 1].map((side) => {
        const na = onSq(g, 0, side * w), nb = onSq(g, 1, side * w);
        const fa = onSq(g, 0, side * (w + TILT.S0 + za * TILT.S1)), fb = onSq(g, 1, side * (w + TILT.S0 + zb * TILT.S1));
        const at = (n, ft, z, h) => (z <= 0 ? T(ft, 0) : T({ x: ft.x + (n.x - ft.x) * Math.min(1, h / z), y: ft.y + (n.y - ft.y) * Math.min(1, h / z) }, Math.min(h, z)));
        const front = T(fa, 0).y + T(fb, 0).y > T(na, za).y + T(nb, zb).y;
        const pal = front ? FR : BK;
        let d = '';
        for (let lo = 0, k = 0; lo < top - 1e-6; lo += step, k++) {
          const hi = Math.min(lo + step, top), c = pal[Math.min(k, 4)];
          d += `<polygon points="${ptsOf([at(na, fa, za, hi), at(nb, fb, zb, hi), at(nb, fb, zb, lo), at(na, fa, za, lo)])}" fill="${c}" stroke="${c}" stroke-width="1"/>`;
        }
        return [front ? 1 : 0, d];
      }).sort((a, b) => a[0] - b[0]);
      return [T(onSq(g, 0.5), 0).y, faces.map((x) => x[1]).join('')];
    }).sort((a, b) => a[0] - b[0]);
    s += hills.map((h) => h[1]).join('');
    // cottages beside cobbled road
    geom.forEach((g, p) => {
      if (g.hidden || sq[p].t !== 'cobble' || p % 3) return;
      for (const side of [-1, 1]) {
        const q = onSq(g, 0.5, side * (sqWidth(sq[p]) / 2 + 0.75));
        if (!clear(q, p, 1.2)) continue;
        const c = T(q, zAt(p) * 0.5), k = U / 26;
        s += `<g transform="translate(${f(c.x)} ${f(c.y)}) scale(${f(k)})"><rect x="-6" y="-6" width="12" height="8" fill="#f4ead3" stroke="${PAL.ink}" stroke-width="1"/><path d="M-8 -6 L0 -13 L8 -6Z" fill="${p % 2 ? PAL.red : PAL.cobble}" stroke="${PAL.ink}" stroke-width="1"/></g>`;
      }
    });
  }
  // road outline, then squares
  geom.forEach((g, p) => {
    if (g.hidden) return;
    if (!sq[p].split) { if (tilt) s += `<polygon points="${poly(g, sqWidth(sq[p]) + 0.2)}" transform="translate(0 ${f(U * 0.12)})" fill="${PAL.ink}"/>`; s += `<polygon points="${poly(g, sqWidth(sq[p]) + 0.2)}" fill="${PAL.ink}" stroke="${PAL.ink}" stroke-width="1"/>`; return; }
    for (const l of sq[p].k >= 2 ? [0, 1] : [1]) s += `<polygon points="${cellPoly(raCell(track, p, l), RA_W + 0.2)}" fill="${PAL.ink}" stroke="${PAL.ink}" stroke-width="1"/>`;
    if (sq[p].k === 0) {
      // grass between the two lanes, and the round island with a fountain
      const g0 = geom[p], N = 24, inner = [], outer = [];
      for (let i = 0; i <= N; i++) { inner.push(T(raPoint(g0, RA.inner, i / N, -0.26), zAt(p))); outer.push(T(raPoint(g0, RA.outer, i / N, 0.26), zAt(p))); }
      s += `<polygon points="${[...inner, ...outer.reverse()].map((q) => `${f(q.x)},${f(q.y)}`).join(' ')}" fill="${PAL.tree2}" stroke="${PAL.hill2}" stroke-width="1.2"/>`;
      const m = T(raWorld(g0, RA.C[0], RA.C[1]), zAt(p));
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
        const a = T(cellAt(c, c.t0, -RA_W / 2), zAt(p)), b = T(cellAt(c, c.t0, RA_W / 2), zAt(p));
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
    if (q.t === 'cobble') for (let k = 0; k < 7; k++) { const c = pt(g, 0.1 + rand() * 0.8, (rand() - 0.5) * 0.8 * sqWidth(q)); s += `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="1.6" fill="${PAL.paper}" opacity=".5"/>`; }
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
      s += `<polygon points="${[a, b, c, d].map((p) => { const t = T(p, zAt(fin, 0)); return `${f(t.x)},${f(t.y)}`; }).join(' ')}" fill="${(k + r) % 2 ? '#fff' : PAL.ink}"/>`;
    }
    const fl = side(fin, 0.05, -0.75);
    s += `<g transform="translate(${f(fl.x)} ${f(fl.y)})"><rect x="-1.2" y="-22" width="2.4" height="22" fill="${PAL.ink}"/><path d="M1 -22 h14 v9 h-14z" fill="${PAL.red}"/></g>`;
  }
  const windAt = [];
  geom.forEach((g, p) => {
    const q = sq[p];
    const w = sqWidth(q);
    if (tilt && q.w === 'wet' && sq[p - 1]?.w !== 'wet') {
      // a rain cloud hanging over the wet stretch
      const c = pt(geom[Math.min(p + 2, geom.length - 1)], 0.5, 0), k = U / 40;
      s += `<g transform="translate(${f(c.x)} ${f(c.y - U * 1.1)}) scale(${f(k)})" opacity=".92" pointer-events="none"><g stroke="${PAL.ink}" stroke-width="1.6"><ellipse cx="-14" cy="2" rx="13" ry="9" fill="#9aa9b6"/><ellipse cx="13" cy="2" rx="14" ry="10" fill="#9aa9b6"/><ellipse cx="0" cy="-6" rx="15" ry="12" fill="#b4c0c9"/></g><rect x="-26" y="2" width="52" height="9" fill="#9aa9b6"/><line x1="-27" y1="11" x2="27" y2="11" stroke="${PAL.ink}" stroke-width="1.6"/><g stroke="#4f7fa6" stroke-width="2" stroke-linecap="round"><line x1="-18" y1="16" x2="-22" y2="25"/><line x1="-8" y1="20" x2="-12" y2="29"/><line x1="2" y1="16" x2="-2" y2="25"/><line x1="12" y1="20" x2="8" y2="29"/><line x1="22" y1="16" x2="18" y2="25"/></g></g>`;
    }
    if (q.w === 'cross') {
      // on the inside of a tight bend the signs bunch up: skip one that would sit on top of another
      const c = side(p, 0.5, -(w / 2 + 0.42));
      if (!windAt.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 15)) { windAt.push(c); s += windIcon(c.x, c.y, 8.5); }
    }
    else if (q.w) { const c = side(p, 0.5, -(w / 2 + 0.35)); s += `<text x="${f(c.x)}" y="${f(c.y + 4)}" font-size="12" text-anchor="middle">${{ tail: '⏩', head: '⏪', cross: '↔', wet: '💧' }[q.w]}</text>`; }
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
    const label = t.left.join('·');
    const wide = Math.max(17, Math.round(label.length * 4.2 + 3));
    s += `<g transform="translate(${f(c.x)} ${f(c.y)})" pointer-events="none"><rect x="-1.2" y="-22" width="2.4" height="22" fill="${PAL.ink}"/>
      <path d="M1 -22 h${wide} l-4 5.5 l4 5.5 h-${wide}z" fill="${t.side === 'sprint' ? '#3f9b4a' : t.side === 'check' ? PAL.sun : '#fff'}" stroke="${PAL.ink}" stroke-width="1"/>
      ${t.side === 'mountain' ? '<circle cx="5" cy="-19" r="1.5" fill="#c62828"/><circle cx="11" cy="-14" r="1.5" fill="#c62828"/><circle cx="16" cy="-19" r="1.5" fill="#c62828"/>' : ''}
      <text x="${(wide / 2).toFixed(1)}" y="-13.6" font-size="8.5" font-weight="800" text-anchor="middle" fill="${t.side === 'sprint' ? '#fff' : PAL.ink}" font-family="'Josefin Sans',sans-serif">${label}</text></g>`;
  }
  // tappable / preview squares
  for (const p of opts.highlight || []) if (geom[p]) s += `<polygon class="sq hl" data-pos="${p}" points="${sqPoly(p, sqWidth(sq[p]) - 0.06)}" fill="rgba(233,164,58,.3)" stroke="${PAL.sun}" stroke-width="3" stroke-dasharray="5 3" style="cursor:pointer"/>`;
  // a full square the rider was aiming for: glowing red
  for (const d of opts.danger || []) if (geom[d.pos]) s += `<polygon class="danger" points="${sqPoly(d.pos, sqWidth(sq[d.pos]) - 0.04, d.lane)}" fill="rgba(198,40,40,.45)" stroke="#e53935" stroke-width="4"/>`;
  const gh = opts.ghost == null ? null : typeof opts.ghost === 'object' ? opts.ghost : { pos: opts.ghost, lane: null };
  if (gh && geom[gh.pos]) s += `<polygon points="${sqPoly(gh.pos, sqWidth(sq[gh.pos]) - 0.06, gh.lane)}" fill="${PAL.paper}" opacity=".45" stroke="#fff" stroke-width="2.5"/>`;
  // riders: a badge sized to sit inside its own lane cell, never across lane lines or square edges
  // (lane 0 = right-hand side of travel; negative lanes are on the verge)
  // P(u, side) = projected point along the cell (u 0..1) at side -1 / 0 / +1. Distance from the centre to the nearest
  // edge: both ends of the square and both lane edges (tangent at the middle, so bends don't shrink the badge).
  const lineDist = (c, a, b) => { const dx = b.x - a.x, dy = b.y - a.y; return Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) / (Math.hypot(dx, dy) || 1); };
  const inR = (P) => {
    const c = P(0.5, 0);
    return Math.min(lineDist(c, P(0, -1), P(0, 1)), lineDist(c, P(1, -1), P(1, 1)), lineDist(c, P(0.45, -1), P(0.55, -1)), lineDist(c, P(0.45, 1), P(0.55, 1)));
  };
  const ordered = riders.filter((r) => r.pos >= 0 && geom[r.pos]).sort((a, b) => (a.focus ? 1 : 0) - (b.focus ? 1 : 0));
  for (const rd of ordered) {
    const q = sq[rd.pos], w = sqWidth(q);
    let P;
    if (q.split) {
      const cell = raCell(track, rd.pos, rd.lane === 0 && q.k >= 2 ? 0 : 1);
      const z = zAt(rd.pos);
      P = (u, side) => T(cellAt(cell, cell.t0 + (cell.t1 - cell.t0) * u, (side * RA_W) / 2), z);
    } else {
      const lw = w / q.lanes, off = w / 2 - ((rd.lane ?? 0) + 0.5) * lw, g = geom[rd.pos];
      P = (u, side) => pt(g, u, off + (side * lw) / 2);
    }
    const c = P(0.5, 0), r = inR(P);
    const under = rd.pos < 5 ? '#55677a' : q.t === 'flat' ? PAL.flat : PAL[q.t];
    s += riderBadge(c.x, c.y, rd.color, { r: Math.max(4, r - 0.8), letter: rd.letter, under, crashed: rd.crashed, focus: rd.focus, jersey: rd.jersey });
  }
  const pxW = Math.round((VW / U) * scale), pxH = Math.round((VH / U) * scale);
  const geo = (p) => { const c = pt(geom[Math.max(0, Math.min(geom.length - 1, p))], 0.5, 0); return { x: (c.x / U) * scale, y: (c.y / U) * scale }; };
  return { svg: `<svg viewBox="0 0 ${f(VW)} ${f(VH)}" width="${pxW}" height="${pxH}" style="display:block">${s}</svg>`, width: pxW, height: pxH, geo, scale };
}

// Poster energy card
export function cardHtml(value, { fatigue = false, selected = false, small = false } = {}) {
  return `<div class="pcard${fatigue ? ' f' : ''}${selected ? ' sel' : ''}${small ? ' sm' : ''}"><span>${value}</span>${fatigue ? '<small>tired</small>' : ''}</div>`;
}
