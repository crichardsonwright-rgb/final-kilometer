// The Final Kilometer: game engine (pure logic, no DOM).
// Card values: numbers 2..9. 'F' = fatigue card (value 2), 'A' = peloton attack, 'M' = powerhouse card (5).

export const ROULEUR_DECK = [3, 4, 5, 6, 7];
export const SPRINTER_DECK = [2, 3, 4, 5, 9];
export const START_ZONE = 5; // squares 0..4 are the start grid; racing starts at square 5

export const TERRAIN = {
  flat: { label: 'Flat', lanes: 2 },
  up: { label: 'Climb', lanes: 2 },
  down: { label: 'Descent', lanes: 2 },
  cobble: { label: 'Cobbles', lanes: 1 },
  supply: { label: 'Feed zone', lanes: 3 },
  bend: { label: 'Sharp bend', lanes: 2 },
};

export const WEATHER = {
  tail: { label: 'Tailwind', short: 'Draw 5 cards when starting here' },
  head: { label: 'Headwind', short: 'Draw 3 cards when starting here' },
  cross: { label: 'Crosswind', short: 'No slipstream here' },
  wet: { label: 'Wet road', short: 'Blocked riders crash here' },
};

export const REFRESH_ENERGY = 24;

export const RUNOFF = 9;

// ---------- Piece-based courses ----------
// The box holds a fixed set of double-sided pieces. Side A is flat road; side B has climbs, descents,
// cobbles, a feed zone or sharp bends on the same shape. Curves can be laid turning left or right,
// so the shape of the stage comes from the order of the pieces. Each piece can be used once.
// Shapes: straight (6 squares), gentle curve (2 squares, 45°), tight curve (2 squares, 90°).
export const SHAPES = {
  S: { n: 6, deg: 0, label: 'Straight' },
  G: { n: 2, deg: 45, label: 'Gentle curve' },
  T: { n: 2, deg: 90, label: 'Tight curve' },
  O: { n: 8, deg: 90, label: 'Roundabout' },
  Z: { n: 6, deg: 180, label: 'Sharp corners' },
  start: { n: 2, deg: 0, label: 'Start' },
  finish: { n: 1, deg: 0, label: 'Finish' },
};
// Roundabout: 3 two-lane squares (the last is the fork), then the split: inner lane 3 squares, outer lane 5.
export const RA_TER = 'eefooooo';
// Terrain letters: - flat, u climb, d descent, c cobbles (1 lane), k cobbles wide enough for 2 lanes,
// s feed zone, h sharp bend (flat, crash risk).
export const TER = { '-': 'flat', u: 'up', d: 'down', c: 'cobble', k: 'cobble', s: 'supply', h: 'flat', e: 'flat', f: 'flat', o: 'flat', w: 'flat', n: 'flat' };
const TERC = { flat: '-', up: 'u', down: 'd', cobble: 'c', supply: 's' };
export const BOX = [
  ['S', 'uuuuuu'], ['S', 'uuuuuu'], ['S', '--uuuu'], ['S', 'uuuu--'], ['S', 'uuuddd'], ['S', 'dddddd'],
  ['S', 'dddddd'], ['S', 'dddd--'], ['S', 'cccccc'], ['S', 'cccccc'], ['S', 'ssssss'], ['S', '----uu'],
  ['G', 'uu'], ['G', 'uu'], ['G', 'uu'], ['G', 'uu'], ['G', 'dd'], ['G', 'dd'], ['G', 'dd'], ['G', 'dd'],
  ['T', 'hh'], ['T', 'hh'], ['T', 'hh'], ['T', 'uu'], ['T', 'uu'], ['T', 'uu'], ['T', 'dd'], ['T', 'dd'],
  ['O', RA_TER], ['O', RA_TER],
].map(([s, b], i) => ({ id: i + 1, s, b }));
export const SIDE_NAMES = { u: 'climb', d: 'descent', c: 'cobbles', s: 'feed zone', h: 'sharp bend' };

export function boxDescribe(p) {
  if (p.s === 'O') return 'turns right';
  const kinds = [...new Set(p.b.replace(/-/g, ''))].map((c) => SIDE_NAMES[c]);
  return kinds.join(' + ') || 'flat';
}

// Terrain string and shape of any tile.
export function tileInfo(t) {
  if (t.k === 'finish') return null;
  if (t.tc) { const d = TILESET[t.tc]; return { s: d.s, ter: d.ter, label: d.code.replaceAll('*', ''), dark: d.dark, tc: true }; }
  if (t.pc) {
    const p = BOX[t.pc - 1];
    if (p.s === 'O') return { s: 'O', ter: RA_TER, label: `${t.pc}${t.side}` };
    return { s: p.s, ter: t.side === 'B' ? p.b : '-'.repeat(SHAPES[p.s].n), label: `${t.pc}${t.side}` };
  }
  return { s: t.s, ter: t.ter, label: '' };
}
export const boxTile = (pc, side = 'A', turn) => {
  if (BOX[pc - 1].s === 'O') return { pc, side, turn: side === 'A' ? 'L' : 'R' }; // side A turns left, side B right
  return { pc, side, ...(SHAPES[BOX[pc - 1].s].deg ? { turn: turn || 'R' } : {}) };
};
// Sets a curve's direction (a roundabout's side follows its direction).
export function setTurn(t, turn) { if (t.tc) return t; t.turn = turn; if (t.pc && BOX[t.pc - 1].s === 'O') t.side = turn === 'L' ? 'A' : 'B'; return t; }

// ---------- Tile codes: pieces that mirror the tiles in Chris's own box ----------
// Each tile has a white-box side (lower-case letter or plain number) and a black-box side (upper-case
// letter, or a number written with * such as 9*). Only shape, squares, terrain and lanes are copied.
// Shapes: S straight, G 45° curve, T 90° curve, O roundabout, Z sharp corners (two square 90° corners
// making a U-turn), start/finish. Curves turn the way the tile does when ridden from its tab end.
// Terrain per square: - flat, u climb, d descent, c cobbles (1 lane), k cobbles (2 lanes), s supply zone (3 lanes, min speed 4),
// w wide road (3 lanes), n wet single-lane square of a sharp-corners tile (crash if blocked). '?' in note = side not photographed yet.
export const TILESET = (() => {
  const T = {};
  const add = (code, s, ter, turn, extra = {}) => { T[code] = { code, s, ter, ...(turn ? { turn } : {}), ...extra }; };
  // Base game: start, finish, straights, sharp (90°) and soft (45°) turns.
  add('a', 'start', '--'); add('A', 'start', '--');
  add('b', 'S', '------'); add('B', 'S', 'dddd--');
  add('c', 'S', '------'); add('C', 'S', '---uuu');
  add('d', 'S', '------'); add('D', 'S', 'uuuuud');
  add('e', 'T', '--', 'L'); add('E', 'T', 'uu', 'R');
  add('f', 'S', '------'); add('F', 'S', 'ddd---');
  add('g', 'T', '--', 'L'); add('G', 'T', 'uu', 'R');
  add('h', 'G', '--', 'L'); add('H', 'G', 'dd', 'R');
  add('i', 'T', '--', 'L'); add('I', 'T', '--', 'R');
  add('j', 'T', '--', 'R'); add('J', 'T', '--', 'L');
  add('k', 'G', '--', 'R'); add('K', 'G', 'uu', 'L');
  add('l', 'S', '------'); add('L', 'S', 'uuuddd');
  add('m', 'S', '------'); add('M', 'S', '--uuuu');
  add('n', 'S', '------'); add('N', 'S', 'uuuuuu');
  add('o', 'T', '--', 'R'); add('O', 'T', 'uu', 'L');
  add('p', 'T', '--', 'R'); add('P', 'T', 'dd', 'L');
  add('q', 'G', '--', 'L'); add('Q', 'G', 'uu', 'R');
  add('r', 'G', '--', 'R'); add('R', 'G', 'uu', 'L');
  add('s', 'G', '--', 'R'); add('S', 'G', '--', 'L');
  add('t', 'G', '--', 'L'); add('T', 'G', '--', 'R');
  add('u', 'finish', '-', null, { fin: 'flat' }); add('U', 'finish', 'uu', null, { fin: 'up' });
  // Grand Tour: wide finish, roundabouts, sharp corners.
  add('v', 'finish', '-', null, { fin: 'flat', wide: true }); add('V', 'finish', 'uu', null, { fin: 'up', wide: true });
  add('x', 'O', RA_TER, 'L'); add('X', 'O', RA_TER, 'R');
  add('y', 'O', RA_TER, 'L'); add('Y', 'O', RA_TER, 'R');
  add('z', 'Z', '--nnn-', 'L'); add('Z', 'Z', '--nnn-', 'R');
  // Peloton: 3-lane start, breakaway, supply zones, cobbles, bonus tile.
  add('1', 'start', 'ww', null, { gridLanes: 3 }); add('1*', 'start', 'w', null, { gridLanes: 3, grid: 5 });
  add('2', 'S', 'wwww--'); add('2*', 'S', '------');
  // Cobbled squares are 1 lane (c) where the road narrows and 2 lanes (k) where it widens, as printed on each tile.
  add('3', 'S', 'sssss-'); add('3*', 'S', '--cckc');
  add('4', 'S', 'sssss-'); add('4*', 'S', 'ckcc--');
  add('5', 'S', 'ckckcc'); add('5*', 'S', 'cc----');
  add('6', 'S', 'cckccc'); add('6*', 'S', 'ccckc-');
  add('7', 'S', '--cckc'); add('7*', 'S', 'ckc---');
  add('8', 'S', '---ckc'); add('8*', 'S', 'cckcc-');
  add('9', 'S', 'ss-'); add('9*', 'S', 'ww-');
  for (const t of Object.values(T)) { t.dark = /^[A-Z]$|\*$/.test(t.code); t.tile = t.code.replaceAll('*', '').toLowerCase(); }
  return T;
})();
// Shape geometry for tile codes: turn per unit of road for each square (sign added by the turn).
export const NARROW = 0.62; // drawn width of a single-lane wet square
export function tileShapeLabel(info) {
  return { S: 'Straight', G: 'Soft turn (45°)', T: 'Sharp turn (90°)', O: 'Roundabout', Z: 'Sharp corners', start: 'Start', finish: 'Finish' }[info.s] || info.s;
}
// Reads a list of tile codes such as "a b E k 9* u" (spaces optional).
// Black-box numbers can be written 9*, [9] or #9. Returns course tiles (a finish is added after u/U/v/V).
export function parseTileCodes(text) {
  const src = String(text).replace(/[▶►>]/g, ' ').trim();
  const out = [];
  const re = /\s*(?:\[(\d)\]|#(\d)|(\d)(\*)?|([A-Za-z]))\s*[.,;]?/y;
  let m;
  re.lastIndex = 0;
  while (re.lastIndex < src.length && (m = re.exec(src))) {
    const code = m[1] || m[2] ? `${m[1] || m[2]}*` : m[3] ? m[3] + (m[4] || '') : m[5];
    if (!Object.hasOwn(TILESET, code)) throw new Error(`Unknown tile code “${code}”.`);
    out.push(TILESET[code].code); // the stored code comes from the tile table, never from the typed text
  }
  if (re.lastIndex < src.length && src.slice(re.lastIndex).trim()) throw new Error(`Could not read “${src.slice(re.lastIndex).trim().slice(0, 6)}”.`);
  if (!out.length) throw new Error('Type the tile codes from the card.');
  const seen = new Set();
  for (const c of out) { const k = TILESET[c].tile; if (seen.has(k)) throw new Error(`Tile ${c} is used twice, but each tile is in the box once.`); seen.add(k); }
  const fi = out.findIndex((c) => TILESET[c].s === 'finish');
  if (fi < 0) throw new Error('The course needs a finish tile (u, U, v or V) at the end.');
  if (fi !== out.length - 1) throw new Error('The finish tile must come last.');
  const si = out.findIndex((c) => TILESET[c].s === 'start');
  if (si > 0) throw new Error('The start tile must come first.');
  const tiles = out.map((c) => ({ tc: c, ...(TILESET[c].turn ? { turn: TILESET[c].turn } : {}) }));
  const f = TILESET[out[fi]];
  tiles.push({ k: 'finish', t: [f.fin], n: 6 - f.ter.length, ...(f.wide ? { lanes: 3 } : {}) });
  return tiles;
}
// Sprint and mountain points for a tile-code course, following the Grand Tour placement rules:
// Major (5/3/1) after the longest Ascent of 5+ squares (ties: nearest the finish; on an Ascent finish U/V,
// just after the line), else as a sprint just after the line. Minor (2/1) just after the line if the Major
// pile isn't there, else after the longest remaining Ascent, else as a sprint on the first square of a
// 6-square tile about halfway.
export function gtPoints(tiles, squares, finish) {
  const ft = tiles.filter((t) => t.tc).at(-1);
  const fdef = ft && TILESET[ft.tc];
  const upFinish = fdef?.fin === 'up';
  const runs = [];
  for (let i = START_ZONE; i < finish; i++) {
    if (squares[i].t !== 'up' || (i > START_ZONE && squares[i - 1].t === 'up')) continue;
    let j = i; while (j + 1 < finish && squares[j + 1].t === 'up') j++;
    const atFin = j === finish - 1 && upFinish;
    runs.push({ end: j, len: j - i + 1 + (atFin ? 6 - fdef.ter.length : 0), after: atFin ? finish : j + 1 });
  }
  if (upFinish && !runs.some((r) => r.after === finish)) runs.push({ end: finish - 1, len: 6 - fdef.ter.length, after: finish });
  const longest = (list) => list.reduce((b, r) => (!b || r.len > b.len || (r.len === b.len && r.end > b.end) ? r : b), null);
  const pts = [];
  const big = longest(runs.filter((r) => r.len >= 5));
  if (big) pts.push({ pos: big.after, side: 'mountain', size: 'major' });
  else pts.push({ pos: finish, side: 'sprint', size: 'major' });
  if (pts[0].pos !== finish) pts.push({ pos: finish, side: upFinish ? 'mountain' : 'sprint', size: 'minor' });
  else {
    const rest = longest(runs.filter((r) => r !== big && r.after !== finish));
    if (rest) pts.push({ pos: rest.after, side: 'mountain', size: 'minor' });
    else {
      let at = START_ZONE + (tiles[0]?.tc && TILESET[tiles[0].tc].s === 'start' ? TILESET[tiles[0].tc].ter.length : 0);
      const mid = (START_ZONE + finish) / 2, starts = [];
      tiles.forEach((t, k) => { if (t.k === 'finish' || (k === 0 && t.tc && TILESET[t.tc].s === 'start')) return; const n = tileInfo(t).ter.length; if (t.tc && n === 6) starts.push(at); at += n; });
      const best = starts.reduce((b, x) => (b == null || Math.abs(x - mid) < Math.abs(b - mid) ? x : b), null);
      pts.push({ pos: best ?? Math.round(mid), side: 'sprint', size: 'minor' });
    }
  }
  return pts;
}
export const tileCodesOf = (tiles) => tiles.filter((t) => t.tc).map((t) => t.tc).join(' ');

// ----- Geometry: every square is one unit of road; curves bend evenly along their squares. -----
function step(p, a, u) {
  // a: turn per unit of road; u: distance along the road
  if (!a) return { x: p.x + Math.cos(p.h) * u, y: p.y + Math.sin(p.h) * u, h: p.h };
  return { x: p.x + (Math.sin(p.h + a * u) - Math.sin(p.h)) / a, y: p.y - (Math.cos(p.h + a * u) - Math.cos(p.h)) / a, h: p.h + a * u };
}
// A square corner: shift the pose (forward, sideways to the right) and turn on the spot before a square.
function jumpPose(p, j) {
  if (!j) return p;
  const c = Math.cos(p.h), s = Math.sin(p.h);
  return { x: p.x + c * j.f - s * j.r, y: p.y + s * j.f + c * j.r, h: p.h + j.dh };
}
// Point on square g at fraction u, offset sideways (positive = right-hand side of travel).
export function pointOn(g, u, off = 0) {
  const q = step(g, g.a, u * (g.len || 1));
  return { x: q.x - Math.sin(q.h) * off, y: q.y + Math.cos(q.h) * off, h: q.h };
}
// ---------- Roundabout layout ----------
// The split area of a roundabout piece, in local units: u = forward from where the lanes split, v = toward the inside
// of the turn. The piece as a whole turns 90° (its centre line is an arc of radius RA_R). The inner lane cuts the
// corner in front of the island; the outer lane swings out and goes the long way round the island, like a real roundabout.
const RA_R = 8 / Math.PI;
function bez(p0, p1, p2, p3, n, out) { for (let i = 1; i <= n; i++) { const t = i / n, m = 1 - t; out.push([m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0], m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1]]); } }
function mkPath(pts) { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, L, len: L[L.length - 1] }; }
export const RA = (() => {
  const R = RA_R, Ri = R - 0.32;
  const C = [2.47, 0.07], ro = 1.12, island = 0.72;
  const inner = [];
  for (let i = 0; i <= 40; i++) { const th = (i / 40) * (Math.PI / 2); inner.push([Ri * Math.sin(th), R - Ri * Math.cos(th)]); }
  const at = (phi) => [C[0] + ro * Math.cos(phi), C[1] + ro * Math.sin(phi)];
  const tan = (phi) => [-Math.sin(phi), Math.cos(phi)];
  const p1 = (215 * Math.PI) / 180, p2 = (400 * Math.PI) / 180;
  const outer = [[0, -0.32]];
  const a = at(p1), ta = tan(p1);
  bez(outer[0], [0.8, -0.32], [a[0] - ta[0] * 0.6, a[1] - ta[1] * 0.6], a, 16, outer);
  for (let i = 1; i <= 50; i++) outer.push(at(p1 + ((p2 - p1) * i) / 50));
  const b = at(p2), tb = tan(p2), end = [R + 0.32, R];
  bez(b, [b[0] + tb[0] * 0.8, b[1] + tb[1] * 0.8], [end[0], end[1] - 0.9], end, 18, outer);
  return { inner: mkPath(inner), outer: mkPath(outer), C, island, ro };
})();
// Local (u, v) -> world, from the pose of the first split square.
export function raWorld(g0, u, v) {
  const sg = g0.a < 0 ? -1 : 1, c = Math.cos(g0.h), s = Math.sin(g0.h);
  return { x: g0.x + u * c - v * sg * s, y: g0.y + u * s + v * sg * c };
}
// Point at fraction t along a roundabout lane path (RA.inner / RA.outer), offset sideways by off. World coords + heading.
export function raPoint(g0, path, t, off = 0) {
  const s = Math.max(0, Math.min(1, t)) * path.len, L = path.L, P = path.pts;
  let i = 1; while (i < L.length - 1 && L[i] < s) i++;
  const f = (s - L[i - 1]) / (L[i] - L[i - 1] || 1);
  const u = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, v = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f;
  const du = P[i][0] - P[i - 1][0], dv = P[i][1] - P[i - 1][1], dl = Math.hypot(du, dv) || 1;
  const w = raWorld(g0, u - (dv / dl) * off, v + (du / dl) * off);
  const w2 = raWorld(g0, u + du, v + dv), w1 = raWorld(g0, u, v);
  return { x: w.x, y: w.y, h: Math.atan2(w2.y - w1.y, w2.x - w1.x) };
}
// Points that the outer lane and island cover outside the piece's centre line (for clash checks and map bounds).
export function raExtras(g0) {
  const pts = [RA.C];
  for (const d of [240, 285, 330, 15, 55]) { const p = (d * Math.PI) / 180; pts.push([RA.C[0] + RA.ro * Math.cos(p), RA.C[1] + RA.ro * Math.sin(p)]); }
  return pts.map(([u, v]) => raWorld(g0, u, v));
}
const turnA = (s, turn) => (SHAPES[s].deg * Math.PI) / 180 / SHAPES[s].n * (turn === 'L' ? -1 : 1);

// Per-square geometry of one tile: turn per unit (a), length and width flags.
function tileSpecs(t, ti) {
  // A finish tile from the tile box only has its own squares beyond the line: the rest of the run-off is hidden.
  if (t.k === 'finish') return Array.from({ length: RUNOFF }, (_, i) => ({ a: 0, ti, ...(t.lanes > 2 ? { wide: true } : {}), ...(t.n != null && i >= t.n ? { len: 0.02, hidden: true } : {}) }));
  const inf = tileInfo(t);
  if (inf.s === 'Z') {
    // Two 2-lane squares, a square corner onto the flat edge of 3 single-lane wet squares, a square corner back, one 2-lane square.
    const k = t.turn === 'L' ? -1 : 1, hw = NARROW / 2;
    return [...inf.ter].map((ch, i) => ({ a: 0, ti, ...(ch === 'n' ? { narrow: true } : {}), ...(i === 0 ? { lside: -k } : {}),
      ...(i === 2 ? { jump: { f: hw, r: -0.5 * k, dh: (k * Math.PI) / 2 } } : i === 5 ? { jump: { f: -0.5, r: hw * k, dh: (k * Math.PI) / 2 } } : {}) }));
  }
  if (inf.s === 'O') {
    // Drawn as 3 straight squares and a 90° arc of length 4 shared by the 5 split squares.
    const a = (Math.PI / 2 / 4) * (t.turn === 'L' ? -1 : 1);
    return [...Array(3).fill(0).map(() => ({ a: 0, ti })), ...Array(5).fill(0).map((_, k) => ({ a, ti, len: 0.8, wide: true, ra: true, ...(k === 0 ? { ra0: true } : {}) }))];
  }
  const a = SHAPES[inf.s].deg ? turnA(inf.s, t.turn) : 0;
  return [...inf.ter].map((ch) => ({ a, ti, wide: ch === 's' || ch === 'w' }));
}
// Per-square specs for a course: start grid, the tiles, then the run-off after the line.
function squareSpecs(tiles) {
  const sp = [];
  const st = tiles[0]?.tc && TILESET[tiles[0].tc].s === 'start';
  for (let i = 0; i < START_ZONE; i++) sp.push({ a: 0, ti: st ? 0 : -1, ...(st && TILESET[tiles[0].tc].gridLanes > 2 ? { wide: true } : {}) });
  tiles.forEach((t, ti) => sp.push(...tileSpecs(t, ti)));
  return sp;
}
function layoutSpecs(sp) {
  let p = { x: 0, y: 0, h: 0 };
  return sp.map((s) => { p = jumpPose(p, s.jump); const g = { x: p.x, y: p.y, h: p.h, a: s.a, ti: s.ti, wide: !!s.wide, ...(s.len ? { len: s.len } : {}), ...(s.ra ? { ra: true } : {}), ...(s.ra0 ? { ra0: true } : {}), ...(s.hidden ? { hidden: true } : {}), ...(s.narrow ? { narrow: true } : {}), ...(s.lside ? { lside: s.lside } : {}) }; p = step(p, s.a, s.len || 1); return g; });
}
export const CLEAR = 1.6; // minimum distance between square centres of different parts of the road
const tooClose = (c1, w1, c2, w2) => { const lim = CLEAR + (w1 || w2 ? 0.25 : 0); const dx = c1.x - c2.x, dy = c1.y - c2.y; return dx * dx + dy * dy < lim * lim; };
// Index of the first square that runs into an earlier part of the road, or -1.
export function findClash(geom) {
  const c = geom.map((g) => pointOn(g, 0.5));
  const ex = []; // roundabout islands and outer lanes: {x, y, ti, i}
  geom.forEach((g, i) => { if (g.ra0) for (const p of raExtras(g)) ex.push({ ...p, ti: g.ti, i }); });
  for (let i = 3; i < c.length; i++) {
    if (geom[i].hidden) continue;
    for (let j = 0; j < i - 2; j++) if (tooClose(c[i], geom[i].wide, c[j], geom[j].wide)) return i;
    for (const e of ex) if (e.ti !== geom[i].ti && Math.abs(e.i - i) > 4 && tooClose(c[i], true, e, true)) return Math.max(i, e.i);
  }
  return -1;
}
export function courseGeom(tiles) { return layoutSpecs(squareSpecs(tiles)); }

// Fallback for old saved games that only know their squares: a simple serpentine.
function serpentineGeom(n) {
  const sp = [];
  let k = 0, dir = 'R';
  while (sp.length < n) {
    for (let i = 0; i < 8 && sp.length < n; i++) sp.push({ a: 0, ti: k });
    k++;
    for (let i = 0; i < 4 && sp.length < n; i++) sp.push({ a: turnA('T', dir), ti: k + Math.floor(i / 2) });
    k += 2; dir = dir === 'R' ? 'L' : 'R';
  }
  return layoutSpecs(sp);
}
export function attachGeom(track, def) {
  if (track.geom && track.geom.length === track.squares.length) return track;
  let geom = def?.tiles ? courseGeom(def.tiles) : null;
  if (!geom || geom.length !== track.squares.length) geom = serpentineGeom(track.squares.length);
  track.geom = geom.map((g) => ({ x: +g.x.toFixed(4), y: +g.y.toFixed(4), h: +g.h.toFixed(5), a: +g.a.toFixed(5), ti: g.ti, wide: g.wide || undefined, len: g.len, ra: g.ra, ra0: g.ra0, hidden: g.hidden, narrow: g.narrow, lside: g.lside }));
  if (def?.tiles) {
    track.pieces = def.tiles.map((t) => (t.k === 'finish' ? '' : tileInfo(t).label));
    if (def.tiles.some((t) => t.tc)) track.piecesDark = def.tiles.map((t) => !!(t.tc && TILESET[t.tc].dark));
  }
  return track;
}

// Chooses left/right for every curve so the road never runs into itself and stays compact.
// keep: try each curve's current direction first. Returns new tiles or null.
export function autoTurns(tiles, rng = Math.random, { keep = false, maxW = 16, maxH = 11, budget = 25000, wander = 0.3 } = {}) {
  const t2 = tiles.map((t) => ({ ...t }));
  const placed = []; // {x,y,w}
  const extras = []; // roundabout islands {x,y,ti}
  let pose = { x: 0, y: 0, h: 0 };
  for (let i = 0; i < START_ZONE; i++) { placed.push({ ...pointOn({ ...pose, a: 0 }, 0.5), w: false }); pose = step(pose, 0, 1); }
  let nodes = 0;
  const fits = (bb) => { const w = bb.x1 - bb.x0 + 1.4, h = bb.y1 - bb.y0 + 1.4; return (w <= maxW && h <= maxH) || (w <= maxH && h <= maxW); };
  const rec = (ti, pose, bb) => {
    if (ti === t2.length) return true;
    if (++nodes > budget) return false;
    const t = t2[ti];
    const inf = t.k === 'finish' ? { s: 'S', ter: '-'.repeat(RUNOFF) } : tileInfo(t);
    const curve = !!SHAPES[inf.s].deg && !t.tc;
    let opts = [null];
    if (t.tc && !keep && SIDE_SWAP[t.tc]) {
      // A tile whose other side has the same road (only the turn differs) can be flipped over.
      const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
      const score = (code) => { let e = pose; for (const sp of tileSpecs(tcTile(code), ti)) e = step(jumpPose(e, sp.jump), sp.a, sp.len || 1); const f = step(e, 0, 3); return Math.hypot(f.x - cx, f.y - cy); };
      opts = [t.tc, SIDE_SWAP[t.tc]].sort((a, b) => score(a) - score(b));
      if (rng() < wander) opts.reverse();
    } else if (curve && keep && t.turn) opts = [t.turn, t.turn === 'L' ? 'R' : 'L'];
    else if (curve) {
      // Prefer the turn that keeps the road near the middle of what is already laid, with some chance.
      const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
      const score = (o) => { let e = pose; for (const sp of tileSpecs(setTurn({ ...t }, o), ti)) e = step(jumpPose(e, sp.jump), sp.a, sp.len || 1); const f = step(e, 0, 3); return Math.hypot(f.x - cx, f.y - cy); };
      opts = score('L') < score('R') ? ['L', 'R'] : ['R', 'L'];
      if (rng() < wander) opts.reverse();
    }
    for (const o of opts) {
      if (curve) setTurn(t, o);
      if (t.tc && o) Object.assign(t, tcTile(o));
      let p = pose; const b = { ...bb }; let ok = true; const start = placed.length, xstart = extras.length;
      for (const sp of tileSpecs(t, ti)) {
        if (sp.hidden) continue;
        p = jumpPose(p, sp.jump);
        const g = { ...p, a: sp.a, len: sp.len };
        const c = pointOn(g, 0.5);
        const wide = !!sp.wide;
        for (let j = 0; j < placed.length - 2; j++) if (tooClose(c, wide, placed[j], placed[j].w)) { ok = false; break; }
        if (ok) for (const e of extras) if (e.ti !== ti && tooClose(c, true, e, true)) { ok = false; break; }
        if (!ok) break;
        if (sp.ra0) {
          // the island and the outer lane of a roundabout stick out beyond the centre line
          const ex = raExtras(g);
          for (const e of ex) { for (let j = 0; j < placed.length - 4; j++) if (tooClose(e, true, placed[j], true)) { ok = false; break; } if (!ok) break; }
          if (!ok) break;
          for (const e of ex) { extras.push({ x: e.x, y: e.y, ti }); b.x0 = Math.min(b.x0, e.x); b.x1 = Math.max(b.x1, e.x); b.y0 = Math.min(b.y0, e.y); b.y1 = Math.max(b.y1, e.y); }
        }
        placed.push({ x: c.x, y: c.y, w: wide });
        b.x0 = Math.min(b.x0, c.x); b.x1 = Math.max(b.x1, c.x); b.y0 = Math.min(b.y0, c.y); b.y1 = Math.max(b.y1, c.y);
        if (!fits(b)) { ok = false; break; }
        p = step(p, sp.a, sp.len || 1);
      }
      if (ok && rec(ti + 1, p, b)) return true;
      placed.length = start; extras.length = xstart;
      if (nodes > budget) return false;
    }
    return false;
  };
  const bb = { x0: 0, x1: START_ZONE, y0: 0, y1: 0 };
  return rec(0, pose, bb) ? t2 : null;
}

// Seeded random numbers (so built-in courses always look the same).
export function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Checks a course against the stage design guidance. Returns { length, sections, warnings, clashTile }.
export function checkCourse(tiles, extended = false) {
  const warnings = [];
  const fin = tiles.findIndex((t) => t.k === 'finish');
  const body = tiles.slice(0, fin < 0 ? tiles.length : fin);
  const sq = body.flatMap((t) => [...tileInfo(t).ter].map((c) => TER[c]));
  let sections = 0;
  for (let i = 0; i < sq.length; i++) {
    const hard = sq[i] === 'up' || sq[i] === 'cobble';
    if (hard && (i === 0 || sq[i - 1] !== sq[i])) sections++;
  }
  if (fin >= 0 && tiles[fin].t[0] === 'up' && sq[sq.length - 1] !== 'up') sections++;
  const straights = body.filter((t) => tileInfo(t).s === 'S').length;
  const hasFeed = body.some((t) => tileInfo(t).ter.includes('s'));
  if (fin < 0) warnings.push('Add a finish.');
  if (sq.length < 40) warnings.push('Very short course: races will be over in a few rounds.');
  if (sq.length > (extended ? 120 : 100)) warnings.push('Very long course: riders will run out of good cards.');
  const tcMode = body.some((t) => t.tc);
  if (!extended && hasFeed && !tcMode) warnings.push('Feed zones are meant for extended stages. Switch on “Extended stage” or flip that piece to side A.');
  if (extended && !hasFeed) warnings.push('Extended stages need the feed zone piece for the refresh point.');
  if (sections > 3) warnings.push(`${sections} climb and cobble sections. The guidance suggests 2 or 3.`);
  if (!tcMode && body.length && tileInfo(body[body.length - 1]).ter.includes('s')) warnings.push('A feed zone right before the finish is not recommended.');
  const want = extended ? 11 : 7;
  if (!tcMode && straights > 0 && Math.abs(straights - want) > 2) warnings.push(`${straights} straights. ${extended ? 'Extended stages use about 11' : 'Most stages use about 7'} between the start and finish.`);
  const seen = {};
  for (const t of body) if (t.pc || t.tc) { const k = t.pc || 'tile ' + TILESET[t.tc].tile; seen[k] = (seen[k] || 0) + 1; }
  const dup = Object.keys(seen).filter((k) => seen[k] > 1);
  if (dup.length) warnings.push(`Piece ${dup.join(', ')} is used more than once, but the box only has one of each.`);
  const geom = courseGeom(fin < 0 ? tiles : tiles.slice(0, fin + 1));
  const ci = findClash(geom);
  const clashTile = ci >= 0 ? geom[ci].ti : -1;
  if (ci >= 0) warnings.push(clashTile === fin ? 'The run-off after the finish runs into the road. Flip a curve near the end.' : `The road runs into itself at piece ${clashTile + 1}. Flip a curve before it (↺/↻) or use “Untangle”.`);
  return { length: sq.length, sections, warnings, clashTile };
}

// A course tile from a tile code.
export function tcTile(code) { const d = TILESET[code]; return { tc: code, ...(d.turn ? { turn: d.turn } : {}) }; }
// The other side of a tile, when it has the same road (only the turn is mirrored): flipping it keeps the profile.
export const SIDE_SWAP = (() => {
  const out = {};
  for (const d of Object.values(TILESET)) {
    const o = Object.values(TILESET).find((x) => x.tile === d.tile && x.code !== d.code);
    if (o && o.s === d.s && o.ter === d.ter && o.turn && o.turn !== d.turn) out[d.code] = o.code;
  }
  return out;
})();
// Both sides of a tile, white first.
export function tileSides(code) {
  const k = TILESET[code].tile;
  return Object.values(TILESET).filter((d) => d.tile === k).sort((a, b) => a.dark - b.dark).map((d) => d.code);
}

// Random course from the real tile box (each tile once, white or black side), laid out like the stage cards:
// a start, about 7 straights (more on extended stages) and the 12 curves, plus Grand Tour roundabouts and sharp
// corners, and a finish (v/V for Grand Tour stages, u/U for single races).
// style: 'flat' | 'hilly' | 'mountain' | 'cobbled'. summit: uphill finish (V/U).
export function generateTileCourse({ style = 'hilly', summit = false, extended = false, gt = true } = {}, rng = Math.random) {
  let best = null;
  for (let attempt = 0; attempt < 120 && !(best && attempt >= 15); attempt++) {
    const tiles = planTiles({ style, summit, extended, gt }, rng);
    const lim = attempt < 70 ? { maxW: extended ? 30 : 26, maxH: extended ? 21 : 19 } : { maxW: 44, maxH: 30 };
    const laid = autoTurns(tiles, rng, { ...lim, budget: 15000 });
    if (!laid) continue;
    const geom = courseGeom(laid);
    const xs = geom.map((q) => q.x), ys = geom.map((q) => q.y);
    const area = (Math.max(...xs) - Math.min(...xs) + 2) * (Math.max(...ys) - Math.min(...ys) + 2);
    if (!best || area < best.area) best = { laid, area };
  }
  if (!best) throw new Error('Could not lay out a course');
  const names = { flat: ['Coast Road', 'Canal Run', 'Harbour Loop', 'Valley Floor'], hilly: ['Rolling Ridge', 'Vineyard Hills', 'Two Chapels', 'Orchard Climb'], mountain: ['High Col', 'Eagle Pass', 'Glacier Road', 'Cloud Summit'], cobbled: ['Old Town Stones', 'Mining Lanes', 'Farm Tracks', 'Mill Road'] }[style];
  const tiles = best.laid.map((t) => (t.tc ? tcTile(t.tc) : { ...t }));
  return { id: `gen-${Date.now().toString(36)}${Math.floor(rng() * 1e4)}`, name: names[Math.floor(rng() * names.length)] + (extended ? ' (extended)' : ''), blurb: 'Randomly generated course.', tiles, extended };
}

function planTiles({ style, summit, extended, gt }, rng) {
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const T = TILESET;
  const ends = (c, ch) => T[c].ter.endsWith(ch);
  // Base tiles: 7 straights and 12 curves, all used (as on the stage cards).
  const straights = shuffle(['b', 'c', 'd', 'f', 'l', 'm', 'n'], rng);
  const curves = ['e', 'g', 'i', 'j', 'o', 'p', 'h', 'k', 'q', 'r', 's', 't'];
  const side = {}; // tile letter -> chosen code
  const blocks = []; // groups of codes kept together in this order
  const free = new Set([...straights, ...curves]);
  const take = (codes) => { for (const c of codes) { free.delete(T[c].tile); side[T[c].tile] = c; } return codes; };
  const avail = (pred) => Object.values(T).filter((d) => free.has(d.tile) && pred(d)).map((d) => d.code);
  // Climbs: an uphill tile or two, often followed by a descent.
  const upTiles = (d) => d.dark && d.ter.includes('u') && !d.ter.includes('d') && d.s !== 'finish' && d.s !== 'start';
  // Each climb is one unbroken run: a tile that ends climbing, tiles that climb all the way, then maybe a descent.
  const climbs = Math.max(0, { flat: 0, hilly: ri(1, 2), mountain: ri(2, 3), cobbled: ri(0, 1) }[style] - (summit && style !== 'mountain' ? 1 : 0));
  for (let k = 0; k < climbs; k++) {
    const len = style === 'mountain' ? ri(2, 4) : ri(1, 2);
    const block = [];
    let a = avail((d) => upTiles(d) && ends(d.code, 'u'));
    if (a.length) block.push(...take([pick(a)]));
    for (let j = 1; j < len; j++) { a = avail((d) => d.dark && /^u+$/.test(d.ter) && d.s !== 'finish'); if (a.length) block.push(...take([pick(a)])); }
    if (rng() < (style === 'mountain' ? 0.5 : 0.3)) { a = avail((d) => d.dark && /^u+d+$/.test(d.ter)); if (a.length) block.push(...take([pick(a)])); }
    else if (rng() < 0.7) { a = avail((d) => d.dark && /^d+-*$/.test(d.ter)); if (a.length) block.push(...take([pick(a)])); }
    if (block.length) blocks.push(block);
  }
  // Summit finish: the last tiles before the line climb.
  let tail = [];
  if (summit) {
    const len = style === 'mountain' ? ri(2, 3) : ri(1, 2);
    let a = avail((d) => upTiles(d) && ends(d.code, 'u'));
    if (a.length) tail.push(...take([pick(a)]));
    for (let j = 1; j < len; j++) { a = avail((d) => d.dark && /^u+$/.test(d.ter) && d.s !== 'finish'); if (a.length) tail.push(...take([pick(a)])); }
  }
  // Everything else: white side, or a black side with the same flat road (it only turns the other way).
  for (const k of [...free]) { const w = k; take([SIDE_SWAP[w] && rng() < 0.5 ? SIDE_SWAP[w] : w]); }
  // Cobbled stages swap two or three flat straights for cobbled ones.
  const cobbles = style === 'cobbled' ? shuffle(['5', '6', '7', '8', ...(extended ? [] : ['3*', '4*'])], rng).slice(0, summit ? 2 : ri(2, 3)) : [];
  if (cobbles.length) { let left = cobbles.length; for (const k of straights) if (left && side[k] === k && !blocks.flat().includes(k)) { side[k] = null; left--; } }
  const singles = [...straights, ...curves].filter((k) => !blocks.flat().some((c) => T[c].tile === k) && !tail.some((c) => T[c].tile === k)).map((k) => side[k]).filter(Boolean);
  // Grand Tour pieces: roundabouts and sharp corners.
  if (gt) {
    const nO = style === 'mountain' ? ri(0, 1) : ri(0, 2);
    for (const r of shuffle(['x', 'y'], rng).slice(0, nO)) singles.push(rng() < 0.5 ? r : r.toUpperCase());
    if (rng() < 0.4) singles.push(rng() < 0.5 ? 'z' : 'Z');
  }
  // Cobbles and the feed zone come from the extra (numbered) tiles.
  const extra = [];
  extra.push(...cobbles);
  const usedNum = new Set(extra.map((c) => T[c].tile));
  if (extended) {
    const feed = pick(['3', '4']);
    usedNum.add(T[feed].tile);
    const more = shuffle(['2', '2*', '9*', ...(style === 'cobbled' ? ['6*', '8*'] : [])].filter((c) => !usedNum.has(T[c].tile)), rng);
    const fill = [];
    for (const c of more) if (fill.length < 3 && !fill.some((x) => T[x].tile === T[c].tile)) fill.push(c);
    extra.push(...fill);
    // feed zone around the middle
    singles.push({ feed });
  }
  // Mix blocks and singles; the start is followed by a straight.
  const units = shuffle([...blocks.map((b) => ({ b })), ...singles.map((c) => (typeof c === 'string' ? { b: [c] } : { b: [c.feed], feed: true })), ...extra.map((c) => ({ b: [c] }))], rng);
  const firstS = units.findIndex((u) => !u.feed && u.b.length === 1 && T[u.b[0]].s === 'S' && T[u.b[0]].ter === '------');
  if (firstS > 0) units.unshift(...units.splice(firstS, 1));
  const fi = units.findIndex((u) => u.feed);
  if (fi >= 0) { const [u] = units.splice(fi, 1); units.splice(Math.round(units.length / 2) + ri(-2, 2), 0, u); }
  const body = units.flatMap((u) => u.b);
  const start = pick(['a', 'A']);
  const finish = gt ? (summit ? 'V' : 'v') : summit ? 'U' : 'u';
  return parseTileCodes([start, ...body, ...tail, finish].join(' '));
}

// Random course from the box, following the stage design guidance: about 7 straights (11 on extended
// stages) and 12 curves between start and finish, 2-3 climb or cobble sections.
// style: 'flat' | 'hilly' | 'mountain' | 'cobbled'. summit: finish at the top of a climb.
export function generateCourse({ style = 'hilly', summit = false, extended = false, sharp = true, roundabouts = null } = {}, rng = Math.random) {
  // Lay out several candidates and keep the most compact one.
  let best = null;
  for (let attempt = 0; attempt < 80 && !(best && attempt >= 12); attempt++) {
    const tiles = planPieces({ style, summit, extended, sharp, roundabouts }, rng);
    const lim = attempt < 50 ? { maxW: extended ? 30 : 26, maxH: extended ? 21 : 19 } : { maxW: 44, maxH: 30 };
    const laid = autoTurns(tiles, rng, lim);
    if (!laid) continue;
    const geom = courseGeom(laid);
    const xs = geom.map((g) => g.x), ys = geom.map((g) => g.y);
    const area = (Math.max(...xs) - Math.min(...xs) + 2) * (Math.max(...ys) - Math.min(...ys) + 2);
    if (!best || area < best.area) best = { laid, area };
  }
  if (best) {
    const names = { flat: ['Coast Road', 'Canal Run', 'Harbour Loop', 'Valley Floor'], hilly: ['Rolling Ridge', 'Vineyard Hills', 'Two Chapels', 'Orchard Climb'], mountain: ['High Col', 'Eagle Pass', 'Glacier Road', 'Cloud Summit'], cobbled: ['Old Town Stones', 'Mining Lanes', 'Farm Tracks', 'Mill Road'] }[style];
    return { id: `gen-${Date.now().toString(36)}${Math.floor(rng() * 1e4)}`, name: names[Math.floor(rng() * names.length)] + (extended ? ' (extended)' : ''), blurb: 'Randomly generated course.', tiles: best.laid, extended };
  }
  throw new Error('Could not lay out a course');
}

function planPieces({ style, summit, extended, sharp, roundabouts }, rng) {
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const nT = ri(4, 7);
  const shapes = shuffle([...Array(extended ? 11 : 7).fill('S'), ...Array(12 - nT).fill('G'), ...Array(nT).fill('T')], rng);
  // Roundabouts replace a straight now and then (fewer on mountain stages).
  const r = rng();
  const nO = roundabouts ?? (style === 'mountain' ? (r < 0.3 ? 1 : 0) : r < 0.2 ? 0 : r < 0.75 ? 1 : 2);
  for (let k = 0; k < nO; k++) {
    const idx = shapes.map((x, i) => (x === 'S' && i > 0 && i < shapes.length - 1 ? i : -1)).filter((i) => i >= 0);
    if (idx.length) shapes[idx[ri(0, idx.length - 1)]] = 'O';
  }
  const pools = { S: [], G: [], T: [], O: [] };
  for (const p of shuffle(BOX, rng)) pools[p.s].push(p);
  const slot = shapes.map(() => null);
  const take = (i, pred) => {
    const pool = pools[shapes[i]];
    const k = pool.findIndex((p) => pred(p.b));
    if (k < 0) return false;
    slot[i] = { pc: pool[k].id, side: 'B' };
    pool.splice(k, 1);
    return true;
  };
  const allU = (b) => /^u+$/.test(b), anyU = (b) => b.includes('u') && !b.includes('d') && !/[cs h]/.test(b);
  const allD = (b) => /^d+$/.test(b), anyD = (b) => b.includes('d') && !b.includes('u');
  const n = shapes.length;
  if (extended) {
    const mids = shapes.map((s, i) => (s === 'S' && i > n / 3 && i < (2 * n) / 3 ? i : -1)).filter((i) => i >= 0);
    const at = mids.length ? mids[ri(0, mids.length - 1)] : shapes.indexOf('S');
    take(at, (b) => b.includes('s'));
  }
  if (style === 'cobbled') for (let k = 0; k < 2; k++) {
    const free = shapes.map((s, i) => (s === 'S' && !slot[i] && i >= 2 && !slot[i - 1] ? i : -1)).filter((i) => i >= 0);
    if (free.length) take(free[ri(0, free.length - 1)], (b) => b.includes('c'));
  }
  if (summit) {
    const len = style === 'mountain' ? ri(3, 4) : ri(2, 3);
    for (let i = n - 1, k = 0; i >= 0 && k < len; i--, k++) if (!slot[i]) take(i, allU) || take(i, anyU);
  }
  const climbs = { flat: 0, hilly: ri(2, 3), mountain: ri(2, 3), cobbled: ri(0, 1) }[style] - (summit ? 1 : 0);
  for (let made = 0, tries = 0; made < climbs && tries < 100; tries++) {
    const up = style === 'mountain' ? ri(2, 4) : ri(1, 2);
    const down = ri(1, 2);
    const at = ri(2, Math.max(2, n - up - down - 2));
    let ok = true;
    for (let i = at - 1; i <= at + up + down; i++) if (i >= 0 && i < n && slot[i]) ok = false;
    if (!ok) continue;
    for (let i = at; i < at + up; i++) take(i, allU) || take(i, anyU);
    for (let i = at + up; i < at + up + down; i++) take(i, allD) || take(i, anyD);
    made++;
  }
  if (sharp) {
    const ts = shapes.map((s, i) => (s === 'T' && !slot[i] && i > 1 ? i : -1)).filter((i) => i >= 0);
    for (let k = ri(1, 2); k > 0 && ts.length; k--) take(ts.splice(ri(0, ts.length - 1), 1)[0], (b) => b === 'hh');
  }
  const tiles = shapes.map((s, i) => {
    if (!slot[i]) { const p = pools[s].shift(); slot[i] = { pc: p.id, side: 'A' }; }
    return boxTile(slot[i].pc, slot[i].side);
  });
  tiles.push({ k: 'finish', t: [summit ? 'up' : 'flat'] });
  return tiles;
}

// A marker's points: its own values (e.g. double points on the big climb) or the pile's usual 5/3/1 or 2/1.
export const DEFAULT_PTS = { major: [5, 3, 1], minor: [2, 1] };
export const validPts = (v) => Array.isArray(v) && v.length >= 1 && v.length <= 5 && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 50);
export const pilePoints = (p) => (validPts(p.pts) ? p.pts.slice() : DEFAULT_PTS[p.size === 'major' ? 'major' : 'minor'].slice());
const ptCode = (p) => `${p.pos}${p.side === 'sprint' ? 's' : 'm'}${p.size === 'major' ? 'M' : 'm'}${validPts(p.pts) ? `[${p.pts.join('-')}]` : ''}`;
// Share codes. FK2:name:tiles[:points]; tiles like 7B, 15AL, ~S------ (custom), F- / Fu (finish).
export function courseToCode(def) {
  const name0 = encodeURIComponent(def.name).replace(/[.:]/g, (c) => '%' + c.charCodeAt(0).toString(16));
  const pts0 = [...(def.points || []).map(ptCode), ...(def.refreshAt >= 0 ? [`${def.refreshAt}R`] : []), ...(def.noPoints && !def.points?.length ? ['none'] : [])].join(',');
  const flags = (def.extended ? 'x' : '') + (def.tt === 'ttt' ? 't' : def.tt === 'itt' ? 'i' : '');
  if (def.tiles.every((t) => t.tc || t.k === 'finish')) return `FK3${flags}:${name0}:${def.tiles.filter((t) => t.tc).map((t) => t.tc).join('.')}${pts0 ? ':' + pts0 : ''}`;
  const tl = def.tiles.map((t) => (t.k === 'finish' ? 'F' + (t.t[0] === 'up' ? 'u' : '-') : t.pc ? `${t.pc}${t.side}${t.turn || ''}` : `~${t.s}${t.ter}${t.turn || ''}`)).join('.');
  const pts = (def.points || []).map(ptCode).join(',');
  const name = encodeURIComponent(def.name).replace(/[.:]/g, (c) => '%' + c.charCodeAt(0).toString(16));
  return `FK2${def.extended ? 'x' : ''}:${name}:${tl}${pts ? ':' + pts : ''}`;
}
export function courseFromCode(code) {
  code = String(code).trim();
  if (/^FK1/.test(code)) return migrateCourse(courseFromCodeV1(code));
  const m3 = code.match(/^FK3([xti]{0,2}):([^:]*):([^:]+)(?::([^:]*))?$/);
  if (m3) {
    const tt = m3[1].includes('t') ? { tt: 'ttt' } : m3[1].includes('i') ? { tt: 'itt' } : {};
    return { id: `c-${Date.now().toString(36)}`, name: decodeURIComponent(m3[2]).slice(0, 30) || 'Shared course', blurb: 'Course from tile codes.', tiles: parseTileCodes(m3[3].replace(/\./g, ' ')), extended: m3[1].includes('x'), ...tt, ...parsePoints(m3[4]) };
  }
  if (!/^FK/.test(code) && /^[\s\w*#\[\]▶►>.,;]+$/.test(code)) return { id: `c-${Date.now().toString(36)}`, name: 'Tile-code course', blurb: 'Course from tile codes.', tiles: parseTileCodes(code), extended: false };
  const m = code.match(/^FK2(x?):([^:]*):([^:]+)(?::([^:]*))?$/);
  if (!m) throw new Error('That is not a course code.');
  const tiles = m[3].split('.').map((p) => {
    let k;
    if ((k = p.match(/^F([-u])$/))) return { k: 'finish', t: [k[1] === 'u' ? 'up' : 'flat'] };
    if ((k = p.match(/^(\d+)([AB])([LR]?)$/))) {
      const pc = +k[1];
      if (pc < 1 || pc > BOX.length) throw new Error('Unknown piece in course code.');
      return boxTile(pc, k[2], k[3]);
    }
    if ((k = p.match(/^~([SGT])([-udcsh]+)([LR]?)$/))) {
      if (k[2].length !== SHAPES[k[1]].n) throw new Error('Course code is damaged.');
      return { s: k[1], ter: k[2], ...(SHAPES[k[1]].deg ? { turn: k[3] || 'R' } : {}) };
    }
    throw new Error('Course code is damaged.');
  });
  if (!tiles.some((t) => t.k === 'finish')) throw new Error('Course code has no finish.');
  return { id: `c-${Date.now().toString(36)}`, name: decodeURIComponent(m[2]).slice(0, 30) || 'Shared course', blurb: 'Custom course.', tiles, extended: m[1] === 'x', ...parsePoints(m[4]) };
}
// Points part: 23sM (sprint, major pile on square 23), 40mm (mountain, minor), 40mM[10-6-2] (own values), 31R (refresh token), none (no points).
function parsePoints(str) {
  const out = {}, points = [];
  for (const x of (str || '').split(',').filter(Boolean)) {
    let k;
    if (x === 'none') { out.noPoints = true; continue; }
    if ((k = x.match(/^(\d+)R$/))) { out.refreshAt = +k[1]; continue; }
    k = x.match(/^(\d+)([sm])([Mm])(?:\[(\d{1,2}(?:-\d{1,2}){0,4})\])?$/);
    if (!k) throw new Error('Course code is damaged.');
    const pts = k[4] ? k[4].split('-').map(Number) : null;
    points.push({ pos: +k[1], side: k[2] === 's' ? 'sprint' : 'mountain', size: k[3] === 'M' ? 'major' : 'minor', ...(validPts(pts) ? { pts } : {}) });
  }
  if (points.length) out.points = points;
  return out;
}

// Version 1 codes and saved courses (free-painted tiles) are converted to custom pieces.
function courseFromCodeV1(code) {
  const m = String(code).trim().match(/^FK1(x?):([^:]*):(.+)$/);
  if (!m) throw new Error('That is not a course code.');
  const KC = { s: 'straight', b: 'bend', x: 'sharp', c: 'cobble', f: 'feed', F: 'finish' };
  const N = { straight: 6, bend: 2, sharp: 2, cobble: 6, feed: 6 };
  const TC = { '-': 'flat', u: 'up', d: 'down' };
  const tiles = m[3].split('.').map((p) => {
    const k = KC[p[0]];
    if (!k) throw new Error('Unknown tile in course code.');
    if (k === 'finish') return { k, t: [TC[p[1]] || 'flat'] };
    if (k === 'cobble') return { k, t: Array(6).fill('cobble') };
    if (k === 'feed') return { k, t: Array(6).fill('supply') };
    const t = [...p.slice(1)].map((c) => TC[c]);
    if (t.length !== N[k] || t.some((x) => !x)) throw new Error('Course code is damaged.');
    return { k, t };
  });
  if (!tiles.some((t) => t.k === 'finish')) throw new Error('Course code has no finish.');
  return { id: `c-${Date.now().toString(36)}`, name: decodeURIComponent(m[2]).slice(0, 30) || 'Shared course', blurb: 'Custom course.', tiles, extended: m[1] === 'x' };
}
export function migrateCourse(def) {
  if (!def?.tiles || !def.tiles.some((t) => t.k && t.k !== 'finish')) return def;
  const tiles = def.tiles.map((t) => {
    if (t.k === 'finish') return t;
    const s = t.k === 'bend' ? 'G' : t.k === 'sharp' ? 'T' : 'S';
    const ter = t.t.map((x) => (t.k === 'sharp' && x === 'flat' ? 'h' : TERC[x] || '-')).join('');
    return { s, ter, ...(s !== 'S' ? { turn: 'R' } : {}) };
  });
  const laid = autoTurns(tiles, seeded(7), { maxW: 18, maxH: 13 }) || autoTurns(tiles, seeded(7), { maxW: 40, maxH: 30, budget: 60000 }) || tiles;
  return { ...def, tiles: laid };
}

export function buildTrack(def, weatherOn, rng = Math.random) {
  def = migrateCourse(def);
  const squares = [];
  const st0 = def.tiles?.[0]?.tc ? TILESET[def.tiles[0].tc] : null;
  for (let i = 0; i < START_ZONE; i++) squares.push({ t: 'flat', lanes: st0?.gridLanes || 2 });
  let finish = -1;
  for (const tile of def.tiles || []) {
    if (tile.k === 'finish') {
      finish = squares.length;
      for (let i = 0; i < RUNOFF; i++) squares.push({ t: tile.t[0], lanes: tile.lanes || 2 });
      break;
    }
    let k = 0;
    for (const c of tileInfo(tile).ter) {
      const q = { t: TER[c], lanes: c === 'w' ? 3 : c === 'n' ? 1 : c === 'k' ? 2 : TERRAIN[TER[c]].lanes };
      if (c === 'h') q.hazard = true;
      if (c === 'n') { q.hazard = true; q.narrow = true; }
      if (c === 'f') q.fork = true;
      if (c === 'o') { q.split = true; q.k = k++; }
      squares.push(q);
    }
  }
  for (const s of def.segs || []) {
    if (s === 'FINISH') { finish = squares.length; continue; }
    const [t, n] = s;
    for (let i = 0; i < n; i++) squares.push({ t, lanes: TERRAIN[t].lanes });
  }
  for (const sq of squares) if (sq.t === 'bend') { sq.hazard = true; sq.t = 'flat'; }
  if (weatherOn) {
    // 6-square blocks between start and finish; skip the first and last block.
    const blocks = [];
    for (let b = START_ZONE + 6; b + 6 <= finish - 6; b += 6) blocks.push(b);
    const tokens = shuffle(['tail', 'head', 'head', 'cross', 'wet', 'fair', 'fair', 'fair', 'fair', 'fair', 'fair', 'fair', 'fair'], rng);
    blocks.forEach((b, i) => {
      const w = tokens[i % tokens.length];
      if (w === 'fair') return;
      for (let k = b; k < b + 6; k++) {
        squares[k].w = w;
        if (w === 'wet') squares[k].hazard = true;
      }
    });
  }
  let refresh = -1;
  if (def.extended && def.refreshAt >= START_ZONE && def.refreshAt < finish) refresh = def.refreshAt;
  else if (def.extended) {
    const firstFeed = squares.findIndex((q) => q.t === 'supply');
    if (firstFeed >= 0) { refresh = firstFeed; while (squares[refresh + 1]?.t === 'supply') refresh++; }
    else refresh = Math.round((START_ZONE + finish) / 2);
  }
  const track = { id: def.id, name: def.name, squares, finish, refresh, ...(def.tt ? { tt: def.tt } : {}) };
  const tcCourse = (def.tiles || []).some((t) => t.tc);
  const pts = (def.tt || def.noPoints ? [] : def.points?.length ? def.points : tcCourse && finish > 0 ? gtPoints(def.tiles, squares, finish) : []).filter((p) => p.pos >= START_ZONE && p.pos <= finish);
  if (pts.length) track.points = pts;
  return attachGeom(track, def);
}

// Built-in courses, laid out from the box of pieces.
export const TRACKS = [
  { id: 'riverside', name: 'Riverside Flats', blurb: 'Fast and flat with a twisty middle. Best for a first race.', extended: false, tiles: courseFromCode('FK2:x:7A.25AL.8A.18AL.13AL.1A.19AL.16AL.21AL.3A.23BR.15AR.20AR.10A.17AR.12A.22AL.2A.24AL.F-').tiles },
  { id: 'twinhills', name: 'Twin Hills', blurb: 'Two climbs, each followed by a quick descent.', extended: false, tiles: courseFromCode('FK2:x:18AR.20AR.14AR.6A.25BR.1B.27BR.28BL.17AR.13AR.2B.19BR.10A.23BR.7A.4A.16AR.11A.15AR.F-').tiles },
  { id: 'summit', name: 'Summit Finish', blurb: 'Sprinters beware: the line sits at the top of a long climb.', extended: false, tiles: courseFromCode('FK2:x:11A.23AL.17AL.13AR.5A.16BR.26BL.1B.15BR.28BL.18BL.6A.3B.25BL.20BR.9A.14BL.24BL.2B.Fu').tiles },
  { id: 'cobbles', name: 'Cobbled Classic', blurb: 'Narrow cobbled sectors split the pack. No slipstream on the stones.', extended: false, tiles: courseFromCode('FK2:x:8A.26AR.20AR.6A.15AR.25AL.10B.23BR.17AR.19AL.18AR.13BL.1B.28BR.11A.9B.22BR.3A.16AR.F-').tiles },
  { id: 'alpine', name: 'Alpine Pass', blurb: 'Long climbs and fast descents with sharp bends on the way down.', extended: false, tiles: courseFromCode('FK2:x:12A.4A.23BR.8A.28AR.15BL.25BR.24BR.19BL.20BL.14AL.3A.26BL.2B.21AL.6B.7B.13AL.16AL.F-').tiles },
  { id: 'longroad', name: 'The Long Road (extended)', blurb: 'An extended stage with a feed zone where riders refresh their legs.', extended: true, tiles: courseFromCode('FK2:x:8A.5A.18AR.1B.27BL.20BL.3A.12A.21BL.17AL.23AR.11B.13AL.4A.15BL.2B.7B.16AL.25BL.6B.22AL.10A.28AR.F-').tiles },
];

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const cardValue = (c) => (c === 'F' ? 2 : c === 'M' ? 5 : typeof c === 'string' ? parseInt(c.match(/\d+$/)?.[0] ?? '0', 10) : c);
// Specialist cards are strings: power letters + value, e.g. 'BX7' (breakaway + relentless, value 7).
export const cardPowers = (c) => (typeof c === 'string' && /^[A-Z]+\d+$/.test(c) ? c.replace(/\d+$/, '').split('') : []);
export const cardPower = (c) => cardPowers(c)[0] || null;
export const hasPower = (c, p) => cardPowers(c).includes(p);
export const POWERS = {
  U: { short: '▲', label: 'Strong ascent: on climbs, capped at this card\'s value instead of 5' },
  D: { short: '▼7', label: 'Strong descent: on descents, counts as at least 7 (not in feed zones)' },
  R: { short: 'recover', label: 'Recovery: throw away one recycled fatigue card from this rider\'s deck' },
  X: { short: 'no tire', label: 'Relentless: this rider gets no fatigue card this round' },
  B: { short: 'break', label: 'Breakaway: nobody in this rider\'s square gives slipstream this round' },
  H: { short: 'chase', label: 'Chase: after moving, jump into a free lane in the square ahead, or close a one-square gap' },
  N: { short: 'nimble', label: 'Nimble: always ends the move in the right-hand lane, pushing others left (or onto the verge)' },
  C: { short: '▲6', label: 'Climbs: capped at 6 instead of 5' },
  K: { short: '▲7', label: 'Climbs: capped at 7 instead of 5' },
};

// Specialist riders: deck changes chosen per rider for the whole race or tour.
// In games with up to 3 players each specialist can be taken once; with 4 or more, twice.
export const ARCHETYPES = {
  R: [
    { id: 'std', name: 'Standard', blurb: 'The standard deck: three each of 3, 4, 5, 6, 7.', remove: [], add: [] },
    { id: 'breakaway', name: 'Breakaway artist', blurb: 'A 5, two 6s and a 7 that are relentless (no fatigue) and break away (no slipstream for those behind). Loses a 3.', remove: [3, 5, 6, 6, 7], add: ['BX5', 'BX6', 'BX6', 'BX7'] },
    { id: 'chaser', name: 'Chaser', blurb: 'One each of 3 to 7 become chase cards that jump onto the wheel in front.', remove: [3, 4, 5, 6, 7], add: ['H3', 'H4', 'H5', 'H6', 'H7'] },
    { id: 'climber', name: 'Climber', blurb: 'Three 6s climb at full value (cap 6), three 3s become strong descents (at least 7).', remove: [3, 3, 3, 6, 6, 6], add: ['D3', 'D3', 'D3', 'U6', 'U6', 'U6'] },
    { id: 'domestique', name: 'Domestique', blurb: 'Three 4s become recovery cards that throw away a recycled fatigue card.', remove: [4, 4, 4], add: ['R4', 'R4', 'R4'] },
    { id: 'super', name: 'Super rouleur', blurb: 'Two 5s and two 6s become nimble: always finish in the right-hand lane.', remove: [5, 5, 6, 6], add: ['N5', 'N5', 'N6', 'N6'] },
    { id: 'puncher', name: 'Puncher', blurb: 'A 4 and a 6 are swapped for one relentless 8.', remove: [4, 6], add: ['X8'] },
  ],
  S: [
    { id: 'std', name: 'Standard', blurb: 'The standard deck: three each of 2, 3, 4, 5, 9.', remove: [], add: [] },
    { id: 'descender', name: 'Descender', blurb: 'Three 3s become strong descents (at least 7) with recovery.', remove: [3, 3, 3], add: ['DR3', 'DR3', 'DR3'] },
    { id: 'allround', name: 'All-rounder', blurb: 'Three 4s are swapped for a 3 and two 6s.', remove: [4, 4, 4], add: [3, 6, 6] },
    { id: 'mountain', name: 'Mountain sprinter', blurb: 'A 2, 3, 5 and 9 are swapped for a 4 and two 7s that climb at full value (cap 7).', remove: [2, 3, 5, 9], add: [4, 'U7', 'U7'] },
    { id: 'opportunist', name: 'Opportunist', blurb: 'A 2 and a 9 are swapped for two 7s that break away and chase.', remove: [2, 9], add: ['BH7', 'BH7'] },
    { id: 'rocket', name: 'Super sprinter', blurb: 'A 5 and two 9s are swapped for a 4, a 10 and an 11.', remove: [5, 9, 9], add: [4, 10, 11] },
    { id: 'cobbles', name: 'Cobbles sprinter', blurb: 'A 4 and two 9s are swapped for a nimble 5 and two nimble 9s.', remove: [4, 9, 9], add: ['N5', 'N9', 'N9'] },
  ],
};
// Pack check for a human rider: every energy card the rider owns this stage (played ones included,
// since they only leave the pack when played) against those still to come in deck, recycled pile and hand.
export function packCount(r) {
  const live = [...r.deck, ...r.recycle, ...(r.hand || [])];
  const left = {};
  for (const c of live) if (c !== 'F') left[c] = (left[c] || 0) + 1;
  const start = {};
  for (const c of [...live, ...(r.used || [])]) if (c !== 'F') start[c] = (start[c] || 0) + 1;
  const rows = Object.keys(start).map((k) => {
    const card = /^\d+$/.test(k) ? +k : k;
    return { card, start: start[k], left: left[k] || 0 };
  }).sort((a, b) => cardValue(a.card) - cardValue(b.card) || cardPowers(a.card).length - cardPowers(b.card).length || String(a.card).localeCompare(String(b.card)));
  return { rows, tired: live.filter((c) => c === 'F').length, startTired: r.startTired || 0 };
}
export const archetypeCopies = (players) => (players >= 4 ? 2 : 1);

export function buildDeck(type, archetypeId = 'std') {
  const base = type === 'R' ? triple(ROULEUR_DECK) : triple(SPRINTER_DECK);
  const a = ARCHETYPES[type].find((x) => x.id === archetypeId) || ARCHETYPES[type][0];
  const deck = base.slice();
  for (const v of a.remove) { const i = deck.indexOf(v); if (i >= 0) deck.splice(i, 1); }
  return deck.concat(a.add);
}

export const COLORS = [
  { id: 'red', hex: '#a3261c', name: 'Red' },
  { id: 'blue', hex: '#1f5f99', name: 'Blue' },
  { id: 'green', hex: '#3f7d4a', name: 'Green' },
  { id: 'black', hex: '#2b2b2b', name: 'Black' },
  { id: 'pink', hex: '#b84a7a', name: 'Pink' },
  { id: 'gold', hex: '#d8a03a', name: 'Gold' },
];

// ---------- Game creation ----------
// opts: { players:[{name,color}], peloton:bool, powerhouse:bool, trackId, weather:bool, startFatigue:int }
export function newGame(opts, rng = Math.random) {
  const def = opts.course || TRACKS.find((t) => t.id === opts.trackId) || TRACKS[0];
  const track = buildTrack(def, !!opts.weather, rng);
  const teams = [];
  const riders = {};
  const used = new Set(opts.players.map((p) => p.color));
  const spare = COLORS.filter((c) => !used.has(c.id));
  const mkRider = (team, type, deck, arch) => {
    const id = `${team.id}-${type}`;
    riders[id] = { id, team: team.id, type, pos: -1, lane: -1, deck, recycle: [], hand: null, played: null, crashed: false };
    // Human riders remember their specialist and the tired cards they started with, for the pack check.
    if (arch !== undefined) Object.assign(riders[id], { arch: arch || 'std', startTired: deck.filter((c) => c === 'F').length });
    team.riders.push(id);
  };
  opts.players.forEach((p, i) => {
    const team = { id: `p${i}`, name: p.name || `Player ${i + 1}`, color: p.color, kind: 'human', riders: [] };
    teams.push(team);
    const fat = Array(opts.startFatigue || 0).fill('F');
    const carry = opts.carry || {};
    mkRider(team, 'R', shuffle(carry[`${team.id}-R`] || [...buildDeck('R', p.arch?.R), ...fat.slice(0, Math.ceil(fat.length / 2))], rng), p.arch?.R || 'std');
    mkRider(team, 'S', shuffle(carry[`${team.id}-S`] || [...buildDeck('S', p.arch?.S), ...fat.slice(Math.ceil(fat.length / 2))], rng), p.arch?.S || 'std');
  });
  if (opts.peloton) {
    const c = spare.shift();
    const team = { id: 'peloton', name: 'Peloton (bot)', color: c.id, kind: 'peloton', riders: [], deck: shuffle([...triple(ROULEUR_DECK), 'A', 'A'], rng), discard: [] };
    teams.push(team);
    mkRider(team, 'R', []);
    mkRider(team, 'S', []);
  }
  if (opts.powerhouse) {
    const c = spare.shift();
    const team = { id: 'power', name: 'Powerhouse (bot)', color: c.id, kind: 'muscle', riders: [] };
    teams.push(team);
    mkRider(team, 'R', shuffle(triple(ROULEUR_DECK), rng));
    mkRider(team, 'S', shuffle([...triple(SPRINTER_DECK), 'M'], rng));
    for (const id of team.riders) riders[id].discard = [];
  }
  const g = { v: 1, opts, track, teams, riders, round: 0, phase: 'place', log: [], placeQueue: [], energyIdx: 0, events: [], result: null };
  if (opts.tourMode) { g.tourMode = true; g.finishOrder = []; g.tokens = tourTokens(track); g.jerseys = opts.jerseys || {}; }
  if (track.tt) {
    // Time trial: everyone starts on the front square of the grid, and the stage runs until all are home.
    g.tt = track.tt; g.timed = true; g.finishOrder ||= []; g.tokens = null;
    g.checks = ttChecks(track); g.splits = []; g.splitSeen = {};
    for (const r of Object.values(riders)) place(ttView(g, r), r.id, START_ZONE - 1);
    startRound(g);
    return g;
  }
  // Bots line up first, as far forward as possible.
  for (const t of teams.filter((t) => t.kind !== 'human')) {
    const order = t.kind === 'muscle' ? [`${t.id}-S`, `${t.id}-R`] : t.riders;
    for (const id of order) {
      const p = frontmostFreeStart(g);
      place(g, id, p);
    }
  }
  // Humans alternate placing one rider at a time; random first player.
  const humans = teams.filter((t) => t.kind === 'human');
  const first = Math.floor(rng() * humans.length);
  const ordered = opts.placeOrder ? opts.placeOrder.map((id) => humans.find((h) => h.id === id)).filter(Boolean) : humans.slice(first).concat(humans.slice(0, first));
  for (let k = 0; k < 2; k++) for (const t of ordered) g.placeQueue.push(t.id);
  return g;
}

function triple(arr) { return [...arr, ...arr, ...arr]; }

export const team = (g, id) => g.teams.find((t) => t.id === id);
export const ridersAt = (g, pos) => Object.values(g.riders).filter((r) => r.pos === pos);

export function freeLane(g, pos, ignoreId) {
  const sq = g.track.squares[pos];
  if (!sq) return -1;
  const taken = new Set(Object.values(g.riders).filter((r) => r.pos === pos && r.id !== ignoreId).map((r) => r.lane));
  for (let l = 0; l < sq.lanes; l++) if (!taken.has(l)) return l;
  return -1;
}

function frontmostFreeStart(g) {
  for (let p = START_ZONE - 1; p >= 0; p--) if (freeLane(g, p) >= 0) return p;
  return -1;
}

export function validStartSquares(g) {
  const out = [];
  for (let p = 0; p < START_ZONE; p++) if (freeLane(g, p) >= 0) out.push(p);
  return out;
}

export function place(g, riderId, pos) {
  const r = g.riders[riderId];
  const lane = freeLane(g, pos, riderId);
  if (lane < 0) throw new Error('Square full');
  r.pos = pos;
  r.lane = lane;
}

// Human placement step. Returns true when all are placed.
export function placeHuman(g, riderId, pos) {
  const teamId = g.placeQueue[0];
  const r = g.riders[riderId];
  if (r.team !== teamId || r.pos >= 0) throw new Error('Not your rider');
  if (pos >= START_ZONE) throw new Error('Start grid only');
  place(g, riderId, pos);
  g.placeQueue.shift();
  if (g.placeQueue.length === 0) startRound(g);
  return g.placeQueue.length === 0;
}

// ---------- Rounds ----------
export function humanTeams(g) { return g.teams.filter((t) => t.kind === 'human'); }
export const onTrack = (g) => Object.values(g.riders).filter((r) => !r.done);
export const activeRiders = (g, t) => t.riders.map((id) => g.riders[id]).filter((r) => !r.done);
function skipFinishedTeams(g) {
  const hs = humanTeams(g);
  while (g.energyIdx < hs.length && activeRiders(g, hs[g.energyIdx]).length === 0) g.energyIdx += 1;
  if (g.energyIdx >= hs.length) g.phase = 'reveal';
}

export function startRound(g) {
  g.round += 1;
  g.phase = 'energy';
  g.energyIdx = 0;
  for (const r of Object.values(g.riders)) { r.hand = null; r.played = null; }
  skipFinishedTeams(g);
}

export function drawCount(g, r) {
  const w = g.track.squares[r.pos]?.w;
  return w === 'tail' ? 5 : w === 'head' ? 3 : 4;
}

export function drawHand(g, riderId, rng = Math.random) {
  const r = g.riders[riderId];
  if (r.hand || r.played != null) return r.hand;
  const n = drawCount(g, r);
  const hand = [];
  for (let i = 0; i < n; i++) {
    if (r.deck.length === 0) {
      if (r.recycle.length === 0) break;
      r.deck = shuffle(r.recycle, rng);
      r.recycle = [];
    }
    hand.push(r.deck.pop());
  }
  if (hand.length === 0) hand.push('F'); // nothing left: take a fatigue card
  r.hand = hand;
  return hand;
}

export function chooseCard(g, riderId, idx) {
  const r = g.riders[riderId];
  if (!r.hand) throw new Error('No hand');
  const card = r.hand[idx];
  r.played = card;
  if (card !== 'F') (r.used ||= []).push(card);
  r.recycle.push(...r.hand.filter((_, i) => i !== idx));
  r.hand = null;
  return card;
}

// Call when the current human has picked cards for both riders.
export function finishEnergy(g) {
  const t = humanTeams(g)[g.energyIdx];
  if (activeRiders(g, t).some((r) => r.played == null)) throw new Error('Pick both cards');
  if (g.tt) g.ttLast = ttRideTeam(g, t);
  g.energyIdx += 1;
  skipFinishedTeams(g);
}

function botDraw(r, rng) {
  if (r.deck.length === 0) { r.deck = shuffle(r.discard, rng); r.discard = []; }
  return r.deck.pop();
}

// Resolve movement + end phase. Returns a list of events for animation.
export function resolveRound(g, rng = Math.random) {
  const ev = [];
  // Bots flip cards.
  for (const t of g.teams) {
    if (t.kind === 'peloton') {
      if (t.deck.length === 0) { t.deck = shuffle(t.discard, rng); t.discard = []; }
      const c = t.deck.pop();
      t.discard.push(c);
      const [a, b] = t.riders.map((id) => g.riders[id]);
      if (a.done || b.done) { const v = c === 'A' ? 5 : c; if (!a.done) a.played = v; if (!b.done) b.played = v; continue; }
      if (c === 'A') {
        const front = isAhead(a, b) ? a : b;
        const back = front === a ? b : a;
        front.played = 2; back.played = 9;
        ev.push({ type: 'note', text: `${t.name} attacks! Front rider moves 2, back rider moves 9.` });
      } else { a.played = c; b.played = c; }
    } else if (t.kind === 'muscle') {
      for (const id of t.riders) {
        const r = g.riders[id];
        if (r.done) continue;
        const c = botDraw(r, rng);
        r.discard.push(c);
        r.played = c;
      }
    }
  }
  ev.push({ type: 'reveal', cards: Object.fromEntries(onTrack(g).map((r) => [r.id, r.played])) });
  const before = Object.fromEntries(onTrack(g).map((r) => [r.id, r.pos]));
  // Movement: frontmost first, right lane (lane 0) first.
  const order = onTrack(g).filter((r) => !r.ttMoved).sort((a, b) => b.pos - a.pos || a.lane - b.lane);
  for (const r of order) {
    const res = moveRider(ttView(g, r), r, cardValue(r.played), r.played);
    ev.push({ type: 'move', rider: r.id, ...res });
    if (hasPower(r.played, 'R')) {
      let i = r.recycle.indexOf('F');
      if (i >= 0) r.recycle.splice(i, 1);
      else if ((i = r.deck.indexOf('F')) >= 0) r.deck.splice(i, 1);
      if (i >= 0) ev.push({ type: 'note', text: 'recover', rider: r.id });
    }
  }
  // Played cards leave the game (nothing to do: human played cards are simply dropped).
  // Slipstream.
  if (g.tt) for (const s of ttSlipstream(g, order)) ev.push({ type: 'slip', ...s });
  else {
    const noGive = onTrack(g).filter((r) => hasPower(r.played, 'B')).flatMap((b) => ridersAt(g, b.pos).map((x) => x.id));
    for (const s of slipstream(g, noGive)) ev.push({ type: 'slip', ...s });
  }
  // Tokens (tour stages): riders reaching a sprint or mountain point.
  if (g.tokens) {
    for (const pile of g.tokens) {
      if (!pile.left.length) continue;
      const got = ranking({ riders: Object.fromEntries(onTrack(g).map((r) => [r.id, r])) }).filter((r) => before[r.id] < pile.pos && r.pos >= pile.pos);
      for (const r of got) {
        if (!pile.left.length) break;
        const v = pile.left.shift();
        (r.tok ||= []).push({ side: pile.side, v });
        ev.push({ type: 'token', rider: r.id, side: pile.side, v });
      }
    }
  }
  // Tour stages: finish times for riders crossing the line, 1-minute tokens for the rest.
  let crossedNow = [];
  if (g.tourMode || g.timed) {
    crossedNow = onTrack(g).filter((r) => r.pos >= g.track.finish);
    if (crossedNow.length || g.finishing) {
      g.finishing = true;
      const ranked = ranking({ riders: Object.fromEntries(crossedNow.map((r) => [r.id, r])) });
      // Seconds for each box past the line, from the timing board: flat v has 5 boxes (0:40 down to 0:00),
      // uphill V/U has 4 (0:30 down to 0:00). Beyond the last box is 0:00.
      const table = g.track.squares[g.track.finish].t === 'up' ? [30, 20, 10, 0] : [40, 30, 20, 10, 0];
      // Groups: no empty box to the rider ahead. In a time trial each team (TTT) or rider (ITT) is out on
      // the course alone, so groups never mix teams and riders from different teams can share a box.
      const packSecs = new Map(), lastPos = new Map();
      ranked.forEach((r) => {
        const k = g.tt ? ttGroup(g, r) : '';
        if (!lastPos.has(k) || lastPos.get(k) - r.pos > 1) packSecs.set(k, table[Math.min(r.pos - g.track.finish, table.length - 1)]);
        lastPos.set(k, r.pos);
        r.stageTime = (r.minutes || 0) * 60 + packSecs.get(k);
        g.finishOrder.push(r.id);
        ev.push({ type: 'crossed', rider: r.id, time: r.stageTime, place: g.finishOrder.length });
      });
      for (const r of onTrack(g)) if (!crossedNow.includes(r)) r.minutes = (r.minutes || 0) + 1;
    }
  }
  // Fatigue for humans' riders with open road in front (not those past the line).
  const fatigued = [];
  const top = g.tt === 'itt' ? ittTopCards(g) : null;
  for (const r of onTrack(g)) {
    if (team(g, r.team).kind !== 'human') continue;
    if (r.pos >= g.track.finish) continue;
    if (hasPower(r.played, 'X')) continue;
    if (top ? cardValue(r.played) === top[r.type] : openRoadAhead(ttView(g, r), r)) { r.recycle.push('F'); fatigued.push(r.id); }
  }
  if (fatigued.length) ev.push({ type: 'fatigue', riders: fatigued, ...(top ? { itt: true } : {}) });
  if (g.tt) {
    // Time checks: when the first rider reaches a check, everyone's gap is taken at the end of the round.
    const k = g.splits.length;
    if (k < g.checks.length && onTrack(g).some((r) => r.pos >= g.checks[k])) {
      g.splits.push({ k: k + 1, at: g.checks[k], round: g.round, pos: Object.fromEntries(Object.values(g.riders).map((r) => [r.id, r.done ? r.finishPos + 100 : r.pos])) });
      ev.push({ type: 'split', k: k + 1 });
    }
  }
  for (const r of Object.values(g.riders)) { r.played = null; r.ttMoved = false; }
  // Single races: riders over the line are placed in order (furthest past the line first within a round)
  // and leave the road; the race goes on until everyone is home.
  if (!g.tourMode && !g.timed) {
    crossedNow = ranking({ riders: Object.fromEntries(onTrack(g).filter((r) => r.pos >= g.track.finish).map((r) => [r.id, r])) });
    g.finishOrder ||= [];
    const first = !g.finishOrder.length;
    for (const r of crossedNow) {
      g.finishOrder.push(r.id);
      ev.push({ type: 'crossed', rider: r.id, place: g.finishOrder.length, past: r.pos - g.track.finish + 1 });
    }
    if (first && crossedNow.length) ev.push({ type: 'finish', winner: crossedNow[0].id });
  }
  for (const r of crossedNow) { r.done = true; r.finishPos = r.pos; r.finRound = g.round; r.pos = -100; r.lane = -1; }
  // Finish check: over once every rider is across the line.
  if (crossedNow.length && !onTrack(g).length) {
    g.phase = 'over';
    g.result = g.tt ? ttResult(g) : g.finishOrder.slice();
    ev.push({ type: 'stageEnd', winner: g.result[0] });
  } else {
    startRound(g);
    const rf = g.track.refresh;
    if (rf >= 0 && !g.refreshDone && Object.values(g.riders).some((r) => r.pos >= rf)) {
      g.refreshDone = true;
      const taker = ranking(g).find((r) => r.pos >= rf);
      g.refreshTaker = taker.id;
      ev.push({ type: 'refresh', rider: taker.id });
      if (humanTeams(g).length) { g.phase = 'refresh'; g.refreshIdx = 0; }
    }
  }
  g.events = ev;
  g.log.push({ round: g.round - (g.phase === 'over' ? 0 : 1), ev });
  return ev;
}

// True when no human rider is still racing (bots are left to ride to the line).
export function humansHome(g) {
  return humanTeams(g).length > 0 && humanTeams(g).every((t) => activeRiders(g, t).length === 0);
}

// Once every human rider is home, ride the bots' remaining rounds straight to the end of the race.
export function simulateRest(g, rng = Math.random) {
  const ev = [];
  for (let n = 0; n < 500 && g.phase !== 'over'; n++) {
    while (g.phase === 'refresh') applyRefresh(g, {}, rng);
    if (g.phase === 'energy') skipFinishedTeams(g);
    if (g.phase !== 'reveal') break;
    ev.push(...resolveRound(g, rng));
  }
  if (g.phase !== 'over') {
    // Safety net: a bot that can never reach the line is placed by how far it got.
    for (const r of ranking(g).filter((x) => !x.done)) { g.finishOrder.push(r.id); r.done = true; r.finishPos = r.pos; r.finRound = g.round; r.stageTime ??= ((r.minutes || 0) + 1) * 60; r.pos = -100; r.lane = -1; }
    g.phase = 'over';
    g.result = g.tt ? ttResult(g) : g.finishOrder.slice();
  }
  return ev;
}

function isAhead(a, b) { return a.pos > b.pos || (a.pos === b.pos && a.lane < b.lane); }

export function ranking(g) {
  return Object.values(g.riders).sort((a, b) => b.pos - a.pos || a.lane - b.lane);
}

// ---------- Cells: a square, or one lane of a roundabout's split section ----------
// On a roundabout the road splits after its fork square: lane 0 is the inner lane (3 squares),
// lane 1 the outer lane (5 squares). Square indexes on the split count the distance to the exit,
// so the inner lane only uses the last 3 indexes.
const isSplit = (g, p) => !!g.track.squares[p]?.split;
export const cellOf = (g, r) => ({ p: r.pos, l: isSplit(g, r.pos) ? r.lane : null });
const cellRiders = (g, c) => Object.values(g.riders).filter((r) => !r.done && r.pos === c.p && (c.l == null || r.lane === c.l));
const cellFree = (g, c, ignoreId) => {
  if (c.l == null) return freeLane(g, c.p, ignoreId);
  return Object.values(g.riders).some((r) => !r.done && r.id !== ignoreId && r.pos === c.p && r.lane === c.l) ? -1 : c.l;
};
const cellCap = (g, c) => (c.l == null ? g.track.squares[c.p].lanes : 1);
export function nextCells(g, c) {
  const sq = g.track.squares;
  if (c.p + 1 >= sq.length) return [];
  if (sq[c.p].fork) return [{ p: c.p + 3, l: 0 }, { p: c.p + 1, l: 1 }];
  if (sq[c.p].split) return [{ p: c.p + 1, l: sq[c.p + 1]?.split ? c.l : null }];
  return [{ p: c.p + 1, l: null }];
}
function prevCells(g, c) {
  const sq = g.track.squares;
  if (c.p <= 0) return [];
  if (c.l != null) {
    const q = sq[c.p];
    if ((c.l === 1 && q.k === 0) || (c.l === 0 && q.k === 2)) return [{ p: c.p - (c.l === 1 ? 1 : 3), l: null }];
    return [{ p: c.p - 1, l: c.l }];
  }
  if (sq[c.p - 1]?.split) return [{ p: c.p - 1, l: 0 }, { p: c.p - 1, l: 1 }];
  return [{ p: c.p - 1, l: null }];
}
// Cells a rider passes through moving n squares; at a fork, branch 0 = inner, 1 = outer.
function pathFrom(g, start, n, branch = 0) {
  const path = [];
  let c = start;
  for (let k = 0; k < n; k++) {
    const nx = nextCells(g, c);
    if (!nx.length) break;
    c = nx.length > 1 ? nx[branch] : nx[0];
    path.push(c);
  }
  return path;
}

const cellBlocked = (g, c) => {
  const rs = cellRiders(g, c);
  return rs.length > 0 && rs.length >= cellCap(g, c) && rs.every((r) => r.crashed);
};

// Effective movement for a card from a position (ignoring other riders).
// House rules, set per phone from Settings (the host's phone decides in two-phone play).
// wetBump: a blocked rider bumped back off a wet square crashes even if they stop on a dry one.
export const HOUSE = { wetBump: false };

export function effectiveMove(g, pos, value, crashed = false, card = null, lane = null, branch = 0) {
  const sq = g.track.squares;
  let v = value;
  const notes = [];
  const dmin = hasPower(card, 'D') ? 7 : 5;
  if (sq[pos].t === 'down' && v < dmin) { v = dmin; notes.push(`descent: min ${dmin}`); }
  if (sq[pos].t === 'supply' && v < 4) { v = 4; notes.push('feed zone: min 4'); }
  if (crashed) { v = Math.max(0, v - 2); notes.push('back on the bike: -2'); }
  const start = { p: pos, l: sq[pos].split ? lane : null };
  const onClimb = sq[pos].t === 'up';
  // Squares of flat road before the foot of the climb (only counts when starting off the climb).
  const foot = onClimb ? 0 : pathFrom(g, start, v, branch).findIndex((c) => sq[c.p].t === 'up');
  const climb = onClimb || foot >= 0;
  const cap = hasPower(card, 'U') ? Math.max(5, value) : hasPower(card, 'C') ? 6 : hasPower(card, 'K') ? 7 : 5;
  if (climb && v > cap) {
    // Riding up to a climb: you may always use the climb limit, or ride on to the last square before
    // the climb if that is further (e.g. climb 8 squares away, play a 9: stop on square 8).
    if (foot > cap) { v = foot; notes.push('climb ahead: up to the foot'); } else { v = cap; notes.push(`climb: max ${cap}`); }
  }
  return { v, notes };
}

// Where a card would take a rider on an empty road (for previews).
export function previewMove(g, r, card) {
  const { v, notes } = effectiveMove(g, r.pos, cardValue(card), r.crashed, card, r.lane, 0);
  const path = pathFrom(g, cellOf(g, r), v, 0);
  const end = path.length ? path[path.length - 1] : cellOf(g, r);
  return { v, notes, pos: end.p, lane: end.l };
}

function planMove(g, r, value, card, branch) {
  const start = cellOf(g, r);
  const { v, notes } = effectiveMove(g, r.pos, value, r.crashed, card, r.lane, branch);
  let path = pathFrom(g, start, v, branch);
  const want = path.length;
  const full = path.slice();
  // Squares fully blocked by crashed riders cannot be passed.
  const bi = path.findIndex((c) => cellBlocked(g, c));
  if (bi >= 0) path = path.slice(0, bi);
  let i = path.length - 1;
  while (i >= 0 && cellFree(g, path[i], r.id) < 0) i--;
  return { v, notes, path, i, want, full };
}

// Squares ridden from one cell to another (on a roundabout's inner lane the square numbers jump by 2,
// because they count the distance to the exit).
export function stepsBetween(g, a, b) {
  let front = [a];
  for (let k = 0; k <= 40 && front.length; k++) {
    if (front.some((c) => c.p === b.p && (b.l == null || c.l == null || c.l === b.l))) return k;
    front = front.flatMap((c) => nextCells(g, c));
  }
  return Math.max(0, b.p - a.p);
}

export function moveRider(g, r, value, card = null) {
  const res = moveRiderRaw(g, r, value, card);
  res.dist = res.to === res.from ? 0 : stepsBetween(g, { p: res.from, l: isSplit(g, res.from) ? res.fromLane : null }, cellOf(g, r));
  return res;
}

function moveRiderRaw(g, r, value, card = null) {
  const sq = g.track.squares;
  const from = r.pos;
  const fromLane = r.lane;
  const start = cellOf(g, r);
  // At a roundabout fork: take the lane that lets you move furthest; the inner lane if it's a tie.
  let plan = planMove(g, r, value, card, 0);
  if (start.l == null) {
    const outer = planMove(g, r, value, card, 1);
    if (outer.i > plan.i) plan = outer;
  }
  const { v, notes, path } = plan;
  // Square-by-square trail for the animation: where the rider touches down on each square it passes.
  const steps = plan.full.map((c) => {
    const free = cellFree(g, c, r.id);
    return { p: c.p, lane: c.l != null ? c.l : free >= 0 ? free : -1, full: free < 0 || cellBlocked(g, c) };
  });
  const trail = { steps, stop: plan.i };
  r.crashed = false;
  if (hasPower(card, 'N') && path.length) {
    const end = path[path.length - 1];
    if (end.l == null) {
      // Nimble: always the right-hand lane; others shift left, or onto the verge if the square is full.
      const target = end.p;
      const here = Object.values(g.riders).filter((x) => x.pos === target && x.id !== r.id && !x.done);
      const free = freeLane(g, target, r.id);
      r.pos = target;
      if (free >= 0) {
        for (const x of here) if (x.lane >= 0 && x.lane < free) x.lane += 1;
        r.lane = 0;
      } else r.lane = Math.min(0, ...here.map((x) => x.lane)) - 1;
      notes.push(r.lane < 0 ? 'nimble: onto the verge' : 'nimble: right-hand lane');
      return { from, fromLane, to: r.pos, lane: r.lane, card: value, eff: v, notes, blocked: false, crash: false, trail };
    }
    if (end.l === 0 && cellFree(g, end, r.id) >= 0) {
      r.pos = end.p; r.lane = 0; notes.push('nimble: inner lane');
      return { from, fromLane, to: r.pos, lane: r.lane, card: value, eff: v, notes, blocked: false, crash: false, trail };
    }
  }
  const dest = plan.i >= 0 ? path[plan.i] : null;
  if (dest) { r.pos = dest.p; r.lane = cellFree(g, dest, r.id); }
  else if (start.l == null && freeLane(g, r.pos, r.id) >= 0 && r.lane < 0) r.lane = freeLane(g, r.pos, r.id);
  const blocked = plan.i + 1 < plan.want;
  let crash = false;
  // Wet squares (sharp-corner squares, wet weather): a blocked rider crashes if they stop on one, or if
  // they were bumped back off one, having tried to land there (house rule HOUSE.wetBump; the rulebook only
  // counts the square they stop on). Squares beyond a road fully blocked by crashed riders don't count.
  if (blocked && (sq[r.pos].hazard || (HOUSE.wetBump && path.slice(plan.i + 1).some((c) => sq[c.p].hazard)))) { r.crashed = true; crash = true; }
  if (hasPower(card, 'H') && !crash) {
    const here = cellOf(g, r);
    const ahead = nextCells(g, here);
    const into = ahead.find((c) => cellRiders(g, c).length && cellFree(g, c, r.id) >= 0);
    if (into) { r.pos = into.p; r.lane = cellFree(g, into, r.id); notes.push('chase: onto the wheel'); }
    else {
      const gap = ahead.find((c) => !cellRiders(g, c).length && cellFree(g, c, r.id) >= 0 && nextCells(g, c).some((n) => cellRiders(g, n).length));
      if (gap) { r.pos = gap.p; r.lane = cellFree(g, gap, r.id); notes.push('chase: closed the gap'); }
    }
  }
  return { from, fromLane, to: r.pos, lane: r.lane, card: value, eff: v, notes, blocked, crash, trail };
}

// A rider gets a fatigue card when there is nobody directly in front (on either lane at a fork).
export const openRoadAhead = (g, r) => nextCells(g, cellOf(g, r)).every((c) => cellRiders(g, c).length === 0);

const noSlip = (g, c) => {
  const sq = g.track.squares[c.p];
  if (!sq) return true;
  if (sq.t === 'up' || sq.t === 'cobble' || sq.w === 'cross') return true;
  return cellRiders(g, c).some((r) => r.crashed);
};

// Groups with exactly one empty square in front move up, rearmost first.
// On roundabouts (Grand Tour rules p.10-11) the split lanes are separate: they never give slipstream to each
// other. Riders on the fork square (the last 2-lane square) get slipstream from both lanes: the frontmost
// rider there goes first, the inner lane first, and the others follow into whichever lane still has room.
// When fork riders belong to a pack on each lane, the inner lane's pack is resolved first. Packs level with
// each other on the two split lanes are checked together, so both can slip into the 2-lane exit square.
// noGive: riders whose square gives no slipstream this round (breakaway).
export function slipstream(g, noGive = []) {
  const ng = new Set(noGive);
  const sq = g.track.squares;
  const gives = (c) => !cellRiders(g, c).some((r) => ng.has(r.id));
  const occ = (c) => cellRiders(g, c).length > 0;
  const same = (a, b) => a.p === b.p && a.l === b.l;
  const key = (c) => `${c.p}:${c.l}`;
  const moves = [];
  const live = Object.values(g.riders).filter((r) => !r.done);
  if (!live.length) return moves;
  const openOf = (c) => (!occ(c) || noSlip(g, c) ? [] : nextCells(g, c).filter((n) => !occ(n) && !noSlip(g, n) && nextCells(g, n).some((x) => occ(x) && !noSlip(g, x) && gives(x))));
  // The group behind a cell, as far back as riders are touching.
  const groupOf = (c) => {
    const group = [c];
    const seen = new Set([key(c)]);
    for (let i = 0; i < group.length; i++) {
      if (!gives(group[i])) continue;
      for (const pv of prevCells(g, group[i])) if (!seen.has(key(pv)) && occ(pv) && !noSlip(g, pv)) { seen.add(key(pv)); group.push(pv); }
    }
    return { group, seen };
  };
  const run = (c, open) => {
    if (!open.length) return;
    let { group, seen } = groupOf(c);
    // An outer-lane pack that reaches back to the fork: let the inner lane's pack go first.
    const fork = group.find((x) => x.l == null && sq[x.p].fork);
    if (c.l === 1 && fork) {
      let f = { p: fork.p + 3, l: 0 };
      if (occ(f) && !noSlip(g, f)) {
        for (let n = nextCells(g, f)[0]; n && occ(n) && !noSlip(g, n) && n.l === 0; n = nextCells(g, n)[0]) f = n;
        run(f, openOf(f));
        ({ group, seen } = groupOf(c));
      }
    }
    group.sort((a, b) => b.p - a.p || (a.l ?? 0) - (b.l ?? 0));
    for (const x of group) {
      const targets = same(x, c) ? open : nextCells(g, x).filter((n) => seen.has(key(n)));
      for (const r of cellRiders(g, x).sort((a, b) => a.lane - b.lane)) {
        const t = targets.find((n) => cellFree(g, n, r.id) >= 0);
        if (!t) { if (x.l == null) r.lane = freeLane(g, x.p, r.id); continue; }
        moves.push({ rider: r.id, from: x.p, to: t.p });
        r.lane = cellFree(g, t, r.id);
        r.pos = t.p;
      }
    }
  };
  const min = Math.min(...live.map((r) => r.pos));
  const max = Math.max(...live.map((r) => r.pos));
  for (let p = min; p <= max; p++) {
    const cells = isSplit(g, p) ? [{ p, l: 0 }, { p, l: 1 }] : [{ p, l: null }];
    // Check level cells on both split lanes before either moves.
    const opens = cells.map(openOf);
    cells.forEach((c, i) => run(c, i ? opens[i].filter((n) => cellFree(g, n) >= 0) : opens[i]));
  }
  return moves;
}

export function describeCard(c) {
  if (c === 'F') return 'Fatigue (2)';
  if (c === 'A') return 'Attack!';
  if (c === 'M') return 'Power (5)';
  return String(c);
}

// ---------- Extended stages: refresh ----------
export function refreshLimit(g, riderId) {
  return REFRESH_ENERGY + (g.refreshTaker === riderId ? 1 : 0);
}

// picks: { riderId: [indexes into r.used] } for the current human team.
export function applyRefresh(g, picks, rng = Math.random) {
  const t = humanTeams(g)[g.refreshIdx];
  for (const id of t.riders) {
    const r = g.riders[id];
    const idx = new Set(picks[id] || []);
    const back = (r.used || []).filter((_, i) => idx.has(i));
    const total = back.reduce((a, c) => a + cardValue(c), 0);
    if (total > refreshLimit(g, id)) throw new Error('Too much energy');
    r.used = (r.used || []).filter((_, i) => !idx.has(i));
    r.deck = shuffle([...r.deck, ...r.recycle, ...back], rng);
    r.recycle = [];
  }
  g.refreshIdx += 1;
  if (g.refreshIdx >= humanTeams(g).length) g.phase = 'energy';
}

// Best pick under the limit (used for suggestions): maximise total energy.
export function bestRefresh(used, limit) {
  const vals = used.map(cardValue);
  if (vals.length > 22) return bestRefreshGreedy(vals, limit);
  const best = { total: 0, idx: [] };
  const walk = (i, total, idx) => {
    if (total > limit) return;
    if (total > best.total || (total === best.total && idx.length < best.idx.length)) { best.total = total; best.idx = idx.slice(); }
    if (i >= vals.length) return;
    idx.push(i); walk(i + 1, total + vals[i], idx); idx.pop();
    walk(i + 1, total, idx);
  };
  walk(0, 0, []);
  return best.idx;
}

function bestRefreshGreedy(vals, limit) {
  const order = vals.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
  const idx = []; let t = 0;
  for (const [v, i] of order) if (t + v <= limit) { idx.push(i); t += v; }
  return idx;
}

// ---------- Time trials (Grand Tour rules, Special Stages) ----------
// Team time trial: each team rides as if alone on the road (slipstream and blocking only between teammates).
// Individual time trial: every rider is alone, even from their teammate; the highest Rouleur card and the
// highest Sprinter card each round take an exhaustion card.
export const ttGroup = (g, r) => (g.tt === 'ttt' ? r.team : g.tt === 'itt' ? r.id : null);
function ttView(g, r) {
  if (!g.tt) return g;
  const k = ttGroup(g, r);
  return { ...g, riders: Object.fromEntries(Object.entries(g.riders).filter(([, x]) => ttGroup(g, x) === k)) };
}
function ttSlipstream(g, riders) {
  const out = [], seen = new Set();
  for (const r of riders) {
    const k = ttGroup(g, r);
    if (seen.has(k)) continue;
    seen.add(k);
    const v = ttView(g, r);
    const noGive = Object.values(v.riders).filter((x) => !x.done && hasPower(x.played, 'B')).flatMap((b) => ridersAt(v, b.pos).map((x) => x.id));
    out.push(...slipstream(v, noGive));
  }
  return out;
}
// A human team rides as soon as it has chosen its cards; the others never see it.
function ttRideTeam(g, t) {
  const rs = activeRiders(g, t).sort((a, b) => b.pos - a.pos || a.lane - b.lane);
  const before = Object.fromEntries(rs.map((r) => [r.id, { pos: r.pos, lane: r.lane, crashed: r.crashed }]));
  const ev = [{ type: 'reveal', cards: Object.fromEntries(rs.map((r) => [r.id, r.played])) }];
  for (const r of rs) {
    const res = moveRider(ttView(g, r), r, cardValue(r.played), r.played);
    ev.push({ type: 'move', rider: r.id, ...res });
    if (hasPower(r.played, 'R')) {
      let i = r.recycle.indexOf('F');
      if (i >= 0) r.recycle.splice(i, 1);
      else if ((i = r.deck.indexOf('F')) >= 0) r.deck.splice(i, 1);
      if (i >= 0) ev.push({ type: 'note', text: 'recover', rider: r.id });
    }
    r.ttMoved = true;
  }
  for (const s of ttSlipstream(g, rs)) ev.push({ type: 'slip', ...s });
  return { team: t.id, round: g.round, before, ev };
}
function ittTopCards(g) {
  const top = {};
  for (const r of onTrack(g)) if (r.played != null) top[r.type] = Math.max(top[r.type] ?? 0, cardValue(r.played));
  return top;
}
// Final order: by time; in a team time trial both riders take their slower rider's time.
function ttResult(g) {
  const ids = g.finishOrder.slice();
  if (g.tt === 'ttt') for (const t of g.teams) {
    const rs = t.riders.map((id) => g.riders[id]);
    const worst = Math.max(...rs.map((r) => r.stageTime ?? 0));
    for (const r of rs) r.stageTime = worst;
  }
  return ids.sort((a, b) => g.riders[a].stageTime - g.riders[b].stageTime || ids.indexOf(a) - ids.indexOf(b));
}
// Three time checks: the tops of the biggest climbs, else spread evenly along the course.
export function ttChecks(track) {
  const sq = track.squares, fin = track.finish, picks = [];
  const tops = [];
  for (let i = START_ZONE; i < fin; i++) {
    if (sq[i].t !== 'up' || sq[i - 1]?.t === 'up') continue;
    let j = i; while (j + 1 < fin && sq[j + 1].t === 'up') j++;
    if (j + 1 < fin - 6) tops.push({ at: j + 1, len: j - i + 1 });
  }
  tops.sort((a, b) => b.len - a.len || a.at - b.at);
  for (const t of tops) if (picks.length < 3 && picks.every((p) => Math.abs(p - t.at) >= 10)) picks.push(t.at);
  for (const f of [0.5, 0.25, 0.75, 0.375, 0.625]) {
    if (picks.length >= 3) break;
    const at = Math.round(START_ZONE + (fin - START_ZONE) * f);
    if (picks.every((p) => Math.abs(p - at) >= 10)) picks.push(at);
  }
  return picks.sort((a, b) => a - b);
}
// Gaps at a time check, in squares (positive = ahead of you).
export function splitTable(g, split, teamId) {
  const mine = g.teams.find((t) => t.id === teamId)?.riders || [];
  const ref = g.tt === 'ttt' ? Math.min(...mine.map((id) => split.pos[id])) : null;
  const rows = [];
  if (g.tt === 'ttt') {
    for (const t of g.teams) if (t.id !== teamId) rows.push({ team: t.id, gap: Math.min(...t.riders.map((id) => split.pos[id])) - ref });
  } else {
    for (const r of Object.values(g.riders)) if (r.team !== teamId) rows.push({ rider: r.id, team: r.team, gaps: mine.map((id) => split.pos[r.id] - split.pos[id]) });
  }
  return rows;
}

// ---------- Tours (multi-stage races) ----------
// Sprint and mountain points: major pile (5/3/1) and minor pile (2/1), placed from the course profile.
export function tourTokens(track) {
  if (track.points?.length) return track.points.map((p) => ({ pos: p.pos, side: p.side, size: p.size, left: pilePoints(p) }));
  const sq = track.squares;
  let best = null;
  for (let i = START_ZONE; i < sq.length; i++) {
    if (sq[i].t !== 'up' || sq[i - 1].t === 'up') continue;
    let j = i; while (j + 1 < sq.length && sq[j + 1].t === 'up') j++;
    const len = Math.min(j, track.finish - 1) - i + 1;
    if (len > 0 && (!best || len >= best.len)) best = { start: i, end: j, len };
  }
  const mid = Math.round((START_ZONE + track.finish) / 2);
  const piles = [];
  if (best && best.len >= 5) {
    piles.push({ pos: best.end + 1 >= track.finish ? track.finish : best.end + 1, side: 'mountain', size: 'major', left: [5, 3, 1] });
    piles.push({ pos: Math.abs(mid - best.start) < 8 ? Math.round(START_ZONE + (track.finish - START_ZONE) / 4) : mid, side: 'sprint', size: 'minor', left: [2, 1] });
  } else {
    piles.push({ pos: track.finish, side: 'sprint', size: 'major', left: [5, 3, 1] });
    if (best && best.len >= 3) piles.push({ pos: best.end + 1, side: 'mountain', size: 'minor', left: [2, 1] });
    else piles.push({ pos: mid, side: 'sprint', size: 'minor', left: [2, 1] });
  }
  return piles;
}

// Tour points (customisable in the Grand Tour settings): stage podium, rest-day leaders, and the end-of-tour
// bonuses for overall time, team time, sprints and mountains.
export const TOUR_SCORING = { podium: [3, 2, 1], rest: 1, gc: [3, 2, 1], team: [1], sprint: [2, 1], mountain: [2, 1] };
export function cleanScoring(sc) {
  const out = {};
  for (const [k, def] of Object.entries(TOUR_SCORING)) {
    const v = sc?.[k];
    if (k === 'rest') out[k] = Number.isInteger(v) && v >= 0 && v <= 20 ? v : def;
    else out[k] = Array.isArray(v) && v.length <= 6 && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 20) ? v.slice() : def.slice();
  }
  return out;
}
const tourScoring = (tour) => cleanScoring(tour.opts.scoring);
// Rest days: none under 7 stages, optional at 7, one compulsory day past halfway on longer tours.
export const restDayAfter = (n) => Math.ceil(n / 2) - 1; // stage index (0-based) the rest day follows
// What a stage offers: length, points on the flags, extended / time trial.
export function stageStats(def) {
  const tr = buildTrack(def, false);
  const piles = def.tt ? [] : tourTokens(tr);
  const sum = (side) => piles.filter((p) => p.side === side).reduce((a, p) => a + p.left.reduce((x, y) => x + y, 0), 0);
  return { squares: tr.finish - START_ZONE, sprint: sum('sprint'), mountain: sum('mountain'), summit: tr.squares[tr.finish]?.t === 'up', extended: !!def.extended, tt: def.tt || null };
}

// opts: { players:[{name,color,arch}], peloton, powerhouse, weather, stages:[courseDef], restAfter:[stageIndex], scoring }
export function newTour(opts) {
  return { v: 1, opts, idx: 0, carry: null, history: [], lastOrder: [], teams: {}, riders: {}, jerseys: {}, done: false, bonus: null };
}

// The teams a tour line-up makes, with the ids, names and colours newGame gives them.
export function tourTeams(opts) {
  const out = opts.players.map((p, i) => ({ id: `p${i}`, name: p.name || `Player ${i + 1}`, color: p.color, kind: 'human' }));
  const used = new Set(opts.players.map((p) => p.color));
  const spare = COLORS.filter((c) => !used.has(c.id));
  if (opts.peloton) out.push({ id: 'peloton', name: 'Peloton (bot)', color: spare.shift().id, kind: 'peloton' });
  if (opts.powerhouse) out.push({ id: 'power', name: 'Powerhouse (bot)', color: spare.shift().id, kind: 'muscle' });
  return out;
}

// Pick up a tour played on the table. opts as newTour, with stages = the stages still to ride.
// state: { played: stages already ridden, teams: { tid: tour points }, riders: { riderId: { time, sprint, mountain } },
//          fatigue: { riderId: tired cards in that deck } }
export function resumeTour(opts, state, rng = Math.random) {
  const played = Math.max(1, Math.floor(state.played) || 1);
  const done = Array.from({ length: played }, (_, k) => ({ played: true, name: `Stage ${k + 1}` }));
  const tour = newTour({ ...opts, stages: [...done, ...opts.stages], startFatigue: 0 });
  tour.idx = played;
  tour.resumed = played;
  const num = (v, max) => (Number.isFinite(+v) ? Math.max(0, Math.min(max, Math.floor(+v))) : 0);
  const carry = {};
  for (const t of tourTeams(opts)) {
    tour.teams[t.id] = { name: t.name, color: t.color, kind: t.kind, podium: 0, rest: 0, bonus: 0, prior: num(state.teams?.[t.id], 999) };
    const p = t.kind === 'human' ? opts.players[+t.id.slice(1)] : null;
    for (const type of ['R', 'S']) {
      const id = `${t.id}-${type}`;
      const x = state.riders?.[id] || {};
      tour.riders[id] = { team: t.id, type, time: num(x.time, 99 * 3600), sprint: num(x.sprint, 999), mountain: num(x.mountain, 999), stages: [], prior: num(x.time, 99 * 3600) };
      if (p) carry[id] = shuffle([...buildDeck(type, p.arch?.[type]), ...Array(num(state.fatigue?.[id], 60)).fill('F')], rng);
    }
  }
  tour.carry = carry;
  tour.lastOrder = classification(tour, 'time');
  tour.jerseys = computeJerseys(tour);
  return tour;
}

export function startStage(tour, rng = Math.random) {
  const def = tour.opts.stages[tour.idx];
  let placeOrder = null;
  if (tour.idx > 0) {
    const hs = tour.opts.players.map((_, i) => `p${i}`);
    const bestTime = (tid) => Math.min(...['R', 'S'].map((t) => tour.riders[`${tid}-${t}`]?.time ?? 1e9));
    const tp = (tid) => (tour.teams[tid] ? teamTP(tour.teams[tid]) : 0);
    placeOrder = hs.sort((a, b) => tp(a) - tp(b) || bestTime(b) - bestTime(a));
  }
  const g = newGame({ ...tour.opts, course: def, tourMode: true, carry: tour.carry, placeOrder, jerseys: tour.jerseys, startFatigue: tour.idx ? 0 : tour.opts.startFatigue }, rng);
  if (tour.opts.startOrder === 'gc' && tour.idx > 0 && !g.tt) gcGrid(tour, g);
  return g;
}

// Start order "reverse overall time": the game places every rider. The rider furthest behind takes the front
// square's right-hand lane, and so on back down the grid, so the yellow jersey starts at the back on the left.
function gcGrid(tour, g) {
  const gc = classification(tour, 'time').filter((id) => g.riders[id]);
  const rest = Object.keys(g.riders).filter((id) => !gc.includes(id));
  for (const r of Object.values(g.riders)) { r.pos = -1; r.lane = -1; }
  for (const id of [...rest, ...gc.reverse()]) {
    const p = frontmostFreeStart(g);
    if (p >= 0) place(g, id, p);
  }
  g.gcGrid = true;
  g.placeQueue = [];
  startRound(g);
}

const tieOrder = (tour, id) => { const i = tour.lastOrder.indexOf(id); return i < 0 ? 999 : i; };
export function classification(tour, key) {
  const ids = Object.keys(tour.riders);
  if (key === 'time') return ids.sort((a, b) => tour.riders[a].time - tour.riders[b].time || tieOrder(tour, a) - tieOrder(tour, b));
  return ids.filter((id) => tour.riders[id][key] > 0).sort((a, b) => tour.riders[b][key] - tour.riders[a][key] || tieOrder(tour, a) - tieOrder(tour, b));
}

function computeJerseys(tour) {
  const j = {};
  const taken = new Set();
  for (const [key, jersey] of [['time', 'yellow'], ['sprint', 'green'], ['mountain', 'polka']]) {
    const who = classification(tour, key).find((id) => !taken.has(id));
    if (who) { j[who] = jersey; taken.add(who); }
  }
  return j;
}

const teamOf = (riderId) => riderId.replace(/-[RS]$/, '');

// Record a finished stage and prepare decks for the next one. Returns a summary for the results screen.
export function finishStage(tour, g, rng = Math.random) {
  const order = g.result;
  const sc = tourScoring(tour);
  const rows = order.map((id, i) => {
    const r = g.riders[id];
    const sprint = (r.tok || []).filter((t) => t.side === 'sprint').reduce((a, t) => a + t.v, 0);
    const mountain = (r.tok || []).filter((t) => t.side === 'mountain').reduce((a, t) => a + t.v, 0);
    return { id, team: r.team, type: r.type, place: i + 1, time: r.stageTime, podium: sc.podium[i] || 0, sprint, mountain };
  });
  if (g.tt === 'ttt') {
    // Team time trial: each team can take at most one podium token.
    const seen = new Set(); let k = 0;
    for (const row of rows) { row.podium = 0; if (!seen.has(row.team)) { seen.add(row.team); row.podium = sc.podium[k] || 0; k++; } }
  }
  for (const t of g.teams) tour.teams[t.id] ||= { name: t.name, color: t.color, kind: t.kind, podium: 0, rest: 0, bonus: 0 };
  for (const row of rows) {
    const tr = (tour.riders[row.id] ||= { team: row.team, type: row.type, time: 0, sprint: 0, mountain: 0, stages: [] });
    tr.time += row.time; tr.sprint += row.sprint; tr.mountain += row.mountain; tr.stages.push(row.time);
    tour.teams[row.team].podium += row.podium;
  }
  tour.lastOrder = order.slice();
  // Decks for next stage (human riders): played cards come back, half the fatigue cards (rounded down) go.
  const carry = {};
  const shed = (cards) => { const f = cards.filter((c) => c === 'F').length; let drop = Math.floor(f / 2); return cards.filter((c) => (c === 'F' && drop-- > 0 ? false : true)); };
  for (const r of Object.values(g.riders)) {
    if (team(g, r.team).kind !== 'human') continue;
    carry[r.id] = shed([...r.deck, ...r.recycle, ...(r.hand || []), ...(r.used || [])]);
  }
  const summary = { stage: tour.idx + 1, name: g.track.name, rows, rest: null };
  tour.jerseys = computeJerseys(tour);
  if ((tour.opts.restAfter || []).includes(tour.idx) && tour.idx < tour.opts.stages.length - 1) {
    const leaders = ['time', 'sprint', 'mountain'].map((k) => classification(tour, k)[0]).filter(Boolean);
    for (const id of leaders) tour.teams[teamOf(id)].rest += sc.rest;
    for (const id of Object.keys(carry)) if (!leaders.includes(id)) carry[id] = shed(carry[id]);
    summary.rest = { leaders };
  }
  for (const id of Object.keys(carry)) carry[id] = shuffle(carry[id], rng);
  tour.carry = carry;
  tour.history.push(summary);
  tour.idx += 1;
  if (tour.idx >= tour.opts.stages.length) finishTour(tour);
  return summary;
}

export function finishTour(tour) {
  const b = [];
  const sc = tourScoring(tour);
  const award = (ids, pts, why) => ids.slice(0, pts.length).forEach((id, i) => { if (!pts[i]) return; tour.teams[teamOf(id)].bonus += pts[i]; b.push({ team: teamOf(id), rider: id, tp: pts[i], why }); });
  award(classification(tour, 'time'), sc.gc, 'General classification');
  const teamTimes = Object.keys(tour.teams).map((t) => ({ t, time: ['R', 'S'].reduce((a, x) => a + (tour.riders[`${t}-${x}`]?.time ?? 0), 0), tie: Math.min(tieOrder(tour, `${t}-R`), tieOrder(tour, `${t}-S`)) })).sort((a, c) => a.time - c.time || a.tie - c.tie);
  teamTimes.slice(0, sc.team.length).forEach((x, i) => { if (!sc.team[i]) return; tour.teams[x.t].bonus += sc.team[i]; b.push({ team: x.t, tp: sc.team[i], why: 'Team classification' }); });
  award(classification(tour, 'sprint'), sc.sprint, 'Sprint classification');
  award(classification(tour, 'mountain'), sc.mountain, 'Mountain classification');
  tour.bonus = b;
  tour.done = true;
}

export const teamTP = (tm) => (tm.prior || 0) + tm.podium + tm.rest + tm.bonus;
export function tourRanking(tour) {
  return Object.keys(tour.teams).sort((a, b) => teamTP(tour.teams[b]) - teamTP(tour.teams[a]) || Math.min(tieOrder(tour, `${a}-R`), tieOrder(tour, `${a}-S`)) - Math.min(tieOrder(tour, `${b}-R`), tieOrder(tour, `${b}-S`)));
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Tour presets: a varied set of generated stages.
export function makeTourStages(n, { extended = true } = {}, rng = Math.random) {
  const plans = {
    3: [['flat'], ['hilly'], ['mountain', true]],
    5: [['flat'], ['hilly'], ['cobbled'], ['mountain', true], ['hilly']],
    7: [['flat'], ['hilly'], ['cobbled'], ['flat', false, true], ['mountain'], ['mountain', true], ['hilly']],
  }[n] || [];
  return plans.map(([style, summit, ext], i) => {
    const c = generateCourse({ style, summit: !!summit, extended: !!ext && extended }, rng);
    return { ...c, id: `${c.id}-${i}`, name: `${c.name}` };
  });
}
