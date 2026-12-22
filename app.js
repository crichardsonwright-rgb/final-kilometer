import * as E from './engine.js';
import { ART } from './art.js';
import { routeMap, bestRotation, elevationStrip, cyclist, riderBadge, windIcon, PAL } from './route.js';
import * as N from './net.js';

const SAVE_KEY = 'fk_game_v1';
const SETUP_KEY = 'fk_setup_v1';
const app = document.getElementById('app');
const colorHex = (id) => (E.COLORS.find((c) => c.id === id) || E.COLORS[0]).hex;
const RIDER_NAME = { R: 'Rouleur', S: 'Sprinter' };
const RIDER_DESC = { R: 'Steady: cards 3-7', S: 'Explosive: cards 2-5 and 9' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Private card-art pack: extra pictures loaded from a file on this phone, kept out of the public site.
const ARTPACK_KEY = 'fk_artpack_v1';
const ART_KEY_RE = /^[a-z]+-[RS]-[a-z]+$/;
const ART_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
function cleanPack(obj) {
  const imgs = obj && obj.format === 'fk-artpack-1' && obj.images;
  if (!imgs || typeof imgs !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(imgs)) if (ART_KEY_RE.test(k) && typeof v === 'string' && ART_URL_RE.test(v)) out[k] = v;
  return Object.keys(out).length ? out : null;
}
function artPack() { try { return cleanPack({ format: 'fk-artpack-1', images: JSON.parse(localStorage.getItem(ARTPACK_KEY)) }); } catch { return null; } }
const BASE_ART = { ...ART };
function applyArtPack() { for (const k of Object.keys(ART)) if (!(k in BASE_ART)) delete ART[k]; Object.assign(ART, BASE_ART, artPack() || {}); }
applyArtPack();

// Private course pack: stage layouts keyed in from Chris's own cards, loaded from a file, kept out of the public site.
const COURSEPACK_KEY = 'fk_coursepack_v1';
const plainText = (s) => String(s).replace(/[<>&"'`]/g, '');
function cleanCoursePack(obj) {
  const list = obj && obj.format === 'fk-coursepack-1' && Array.isArray(obj.courses) && obj.courses;
  if (!list) return null;
  const out = [];
  for (const c of list) {
    if (!c || typeof c.code !== 'string' || typeof c.name !== 'string') continue;
    // Pack files come from outside the app: keep only the characters a course needs, and no HTML.
    const clean = (x) => (typeof x === 'string' ? x.replace(/[^\w .:*,;#%\[\]+-]/g, '') : null);
    const code = clean(c.code);
    let code56 = clean(c.code56);
    try { E.courseFromCode(code); } catch { continue; }
    try { if (code56) E.courseFromCode(code56); } catch { code56 = null; }
    out.push({ id: 'pk-' + String(c.id || out.length).replace(/[^\w-]/g, ''), name: plainText(c.name).slice(0, 40), group: c.group === 'single' || c.group === 'fan' ? c.group : 'gt', stage: Number.isInteger(c.stage) ? c.stage : null, code, code56, note: typeof c.note === 'string' ? plainText(c.note).slice(0, 80) : '' });
  }
  return out.length ? out : null;
}
function coursePack() { try { return cleanCoursePack({ format: 'fk-coursepack-1', courses: JSON.parse(localStorage.getItem(COURSEPACK_KEY)) }); } catch { return null; } }
// big: 5 or more teams in the race, so use the card's 5-6 player side when it has one.
function packCourses(big = false) { return (coursePack() || []).map((c) => ({ ...E.courseFromCode(big && c.code56 ? c.code56 : c.code), id: c.id, name: c.name, blurb: c.note || 'From your stage cards.', group: c.group, stage: c.stage })); }
const teamCount = (st) => st.players.length + (st.peloton ? 1 : 0) + (st.powerhouse ? 1 : 0);
// Tour stages: the pack's Grand Tour stages plus your own courses marked as stage race stages
// (e.g. a one-day course with jersey points added), which ride after the pack stage with the same number.
const myStages = () => myCourses().filter((c) => c.stageRace).map((c) => ({ ...c, stage: Number.isInteger(c.slot) ? c.slot : null, mine: true }));
const gtStages = (st) => [...packCourses(teamCount(st) >= 5).filter((c) => c.group === 'gt'), ...myStages()].sort((a, b) => (a.stage ?? 99) - (b.stage ?? 99));
const stageLabel = (c) => (c.mine ? c.name : `Stage ${c.stage ?? c.name}`);
const TOUR_LENGTHS = [3, 5, 7, 9, 14, 21];
const tourLen = (st) => TOUR_LENGTHS.find((k) => k === st.tourLen) || 5;
// Pick n stages spread across the Grand Tour: keeps the order of the stage numbers.
function autoPick(list, n) {
  if (n >= list.length) return list.map((c) => c.id);
  const out = [];
  for (let i = 0; i < n; i++) out.push(list[Math.round((i * (list.length - 1)) / Math.max(1, n - 1))].id);
  return [...new Set(out)];
}
// How many stages the picker wants: the tour length, or what is left of a real-life tour.
const pickN = (st) => (st.mode === 'real' ? realState(st).total - realState(st).played : tourLen(st));
// The picked stages in riding order: the order they were tapped in the picker (st.tourPick keeps that order).
const pickedStages = (st, list) => (st.tourPick || []).map((id) => list.find((c) => c.id === id)).filter(Boolean);
// Where a stage rides in the tour (1, 2, ...), or 0 if it isn't picked.
const pickOrder = (st, id) => (st.tourPick || []).indexOf(id) + 1;
function tourPickProblems(st, list) {
  const n = pickN(st);
  const full = st.mode === 'real' ? realState(st).total : n;
  const picked = pickedStages(st, list);
  const out = [];
  if (picked.length !== n) out.push(`Pick ${n} stages (${picked.length} picked).`);
  if (picked.filter((c) => c.tt === 'ttt').length > 1) out.push('Only one team time trial per tour.');
  if (full !== 21 && picked.filter((c) => c.tt === 'itt').length > 1) out.push('Only one individual time trial, unless it is the full 21 stages.');
  return out;
}

let g = null; // current game
let ui = { screen: 'home' };

const TOUR_KEY = 'fk_tour_v1';
let tour = null;
function saveTour() { if (guestNet()) return; try { if (tour) localStorage.setItem(TOUR_KEY, JSON.stringify(tour)); } catch {} }
function loadTour() { try { return JSON.parse(localStorage.getItem(TOUR_KEY)); } catch { return null; } }
function clearTour() { try { localStorage.removeItem(TOUR_KEY); } catch {} }
// On the second phone the race is a copy sent by the host, so it is never saved there.
function save(show = null) {
  if (guestNet()) return;
  try { if (g) localStorage.setItem(SAVE_KEY, JSON.stringify(g)); } catch {}
  if (hostNet()) netPush(show);
}
function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } }
function loadSetup() {
  try { const s = JSON.parse(localStorage.getItem(SETUP_KEY)); if (s) return s; } catch {}
  return { players: [{ name: 'Player 1', color: 'red' }, { name: 'Player 2', color: 'blue' }], peloton: true, powerhouse: false, trackId: 'riverside', weather: false, startFatigue: 0 };
}

const riderLabel = (r) => `${E.team(g, r.team).name}'s ${RIDER_NAME[r.type]}`;
const tokenHtml = (r) => `<span class="dot" style="background:${colorHex(E.team(g, r.team).color)}"></span>`;

// ---------------- Board ----------------
function boardHtml(opts = {}) {
  return `<div class="strip" id="overview" aria-label="Whole course profile"></div>
  <div class="boardhead"><button class="keybtn" id="keyBtn">Map key</button><div class="zoombar">${['Whole', 'Normal', 'Close-up'].map((l, i) => `<button class="${zoom === i ? 'sel' : ''}" data-zoom="${i}">${l}</button>`).join('')}</div></div>
  <div class="boardwrap" ${opts.maxH ? `style="height:${opts.maxH}"` : ''}><div class="board" id="board"></div></div>`;
}

const WIND_SVG = `<svg class="wind" viewBox="-11 -11 22 22" width="20" height="20" aria-label="crosswind">${windIcon(0, 0, 10)}</svg>`;
const WX_ICON = { tail: '⏩', head: '⏪', cross: WIND_SVG, wet: '💧' };
function legendHtml(track) {
  const has = (f) => track.squares.some(f);
  const items = [[PAL.flat, 'Flat road', true],
    [PAL.up, 'Climb: moves capped at 5 (riding up to it, you can still reach the foot)', has((q) => q.t === 'up')],
    [PAL.down, 'Descent: every card counts as at least 5', has((q) => q.t === 'down')],
    [PAL.cobble, 'Cobbles: 1 lane, no slipstream', has((q) => q.t === 'cobble')],
    [PAL.supply, 'Feed zone: 3 lanes, every card at least 4', has((q) => q.t === 'supply')]]
    .filter((x) => x[2]).map(([c, l]) => `<div><i style="background:${c}"></i>${l}</div>`);
  if (has((q) => q.hazard && q.w !== 'wet')) items.push(`<div><i style="background:${PAL.flat};box-shadow:inset 0 0 0 2px ${PAL.sun}"></i>Sharp bend (wet): crash if you are blocked and stop here${E.HOUSE.wetBump ? ' or get bumped back off it' : ''}</div>`);
  if (has((q) => q.fork)) items.push(`<div><i style="background:${PAL.tree2};border-radius:50%"></i>Roundabout: take the inner lane (3 squares) if you can stop there; the outer lane is 5 squares. No lane changes and no slipstream between the lanes.</div>`);
  if (track.refresh >= 0) items.push('<div><b class="rfk">+24</b>Refresh point: everyone takes back up to 24 energy</div>');
  items.push('<div><span class="wxi">🏁</span>Finish line · numbers count the squares to go</div>');
  const wx = Object.keys(WX_ICON).filter((w) => has((q) => q.w === w));
  if (wx.length) items.push(`<h3>Weather</h3>${wx.map((w) => `<div><span class="wxi">${WX_ICON[w]}</span><b>${E.WEATHER[w].label}:</b>&nbsp;${E.WEATHER[w].short.toLowerCase()}</div>`).join('')}`);
  return `<div class="legend">${items.join('')}</div>`;
}
function showKey() {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="sheet"><h2 class="ptitle">Map key</h2>${legendHtml(g.track)}<p class="hint">The strip at the top is the whole stage: its height shows the climbs, the little riders show where everyone is. Tap it to jump there.</p><button class="btn" data-a="close">Close</button></div>`;
  m.addEventListener('click', (e) => { if (e.target === m || e.target.dataset?.a === 'close') m.remove(); });
  document.body.appendChild(m);
}

let zoom = (() => { try { return +(localStorage.getItem('fk_zoom') ?? 1); } catch { return 1; } })();
let lastBoardOpts = {};
let lastMap = null;
let ttOnly = null; // time trials: only this team's riders are drawn ('-' = nobody)

function ridersFor(positions, focus) {
  return Object.values(g.riders).filter((r) => (!ttOnly || r.team === ttOnly) && ((positions ? positions[r.id] : r)?.pos ?? -1) >= 0).map((r) => {
    const p = positions ? positions[r.id] : r;
    return { id: r.id, pos: p.pos, lane: p.lane, crashed: p.crashed, color: colorHex(E.team(g, r.team).color), letter: r.type, focus: focus === r.id, jersey: g.jerseys?.[r.id] };
  });
}

// Time-check flags on a time trial map.
const checkTokens = () => (g.checks ? g.checks.map((pos, i) => ({ pos, side: 'check', left: [`T${i + 1}`] })) : undefined);
const mapRot = new Map();
function drawBoard(opts = {}) {
  lastBoardOpts = opts;
  const board = document.getElementById('board');
  if (!board) return;
  const wrap = board.parentElement;
  const W = Math.max(260, wrap.clientWidth - 4);
  const H = Math.max(140, wrap.clientHeight - 4 || window.innerHeight * 0.5);
  if (!g.track.geom) E.attachGeom(g.track);
  const n = g.track.squares.length;
  const rs = ridersFor(opts.positions, opts.focus);
  const focusPos = opts.focusPos ?? opts.scrollTo ?? (rs.length ? Math.max(...rs.map((r) => r.pos)) : 0);
  // The map keeps one orientation for the whole race: chosen once per course, never per screen or per move.
  // The race board is drawn tilted (raised climbs); the course builder stays flat and top-down.
  const tilt = !opts.labels;
  const rotKey = `${g.track.id || g.track.name}|${g.track.squares.length}|${g.track.finish}|${tilt ? 't' : 'f'}`;
  if (!mapRot.has(rotKey)) mapRot.set(rotKey, bestRotation(g.track, Math.max(0.5, (window.innerHeight * 0.55) / Math.max(260, window.innerWidth)), tilt));
  const rot = mapRot.get(rotKey);
  const scale = zoom === 0 ? 0 : zoom === 1 ? 28 : 46;
  const toks = opts.tokens ?? g.tokens ?? checkTokens();
  lastMap = routeMap(g.track, rs, { width: W, height: H, scale, rot, tilt, seed: 3, highlight: opts.highlight, ghost: opts.ghost, danger: opts.danger, tokens: toks, labels: opts.labels, clash: opts.clash });
  board.innerHTML = lastMap.svg;
  board.dataset.rot = rot;
  board.style.width = `${Math.max(W, lastMap.width)}px`;
  const strip = document.getElementById('overview');
  if (strip) {
    strip.innerHTML = elevationStrip(g.track, rs, { tokens: toks, width: W, height: 56 });
    strip.onclick = (ev) => { const b = strip.getBoundingClientRect(); scrollToSquare(Math.floor(((ev.clientX - b.left) / b.width) * n), true); };
  }
  const kb = document.getElementById('keyBtn');
  if (kb) kb.onclick = () => { const keep = g; if (lastBoardOpts.game) g = lastBoardOpts.game; showKey(); g = keep; };
  document.querySelectorAll('[data-zoom]').forEach((b) => { b.onclick = () => {
    zoom = +b.dataset.zoom;
    try { localStorage.setItem('fk_zoom', zoom); } catch {}
    document.querySelectorAll('[data-zoom]').forEach((x) => x.classList.toggle('sel', +x.dataset.zoom === zoom));
    const keep = g;
    if (lastBoardOpts.game) g = lastBoardOpts.game;
    drawBoard({ ...lastBoardOpts });
    g = keep;
  }; });
  if (opts.onSquare) board.querySelectorAll('.sq.hl').forEach((el) => el.addEventListener('click', () => opts.onSquare(+el.dataset.pos)));
  if (opts.focusPos == null && opts.scrollTo == null && rs.length > 1 && zoom > 0) {
    // Centre on the whole field if it fits, otherwise on the leader.
    const pts = rs.map((r) => lastMap.geo(r.pos));
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    if (Math.max(...xs) - Math.min(...xs) < wrap.clientWidth * 0.85 && Math.max(...ys) - Math.min(...ys) < wrap.clientHeight * 0.85) {
      wrap.scrollTo({ left: Math.max(0, (Math.max(...xs) + Math.min(...xs)) / 2 - wrap.clientWidth / 2), top: Math.max(0, (Math.max(...ys) + Math.min(...ys)) / 2 - wrap.clientHeight / 2) });
      return;
    }
  }
  if (opts.follow) {
    // during an animation: only move the view when the rider gets near its edge
    const { x, y } = lastMap.geo(focusPos);
    const mx = wrap.clientWidth * 0.2, my = wrap.clientHeight * 0.2;
    if (x > wrap.scrollLeft + mx && x < wrap.scrollLeft + wrap.clientWidth - mx && y > wrap.scrollTop + my && y < wrap.scrollTop + wrap.clientHeight - my) return;
  }
  scrollToSquare(focusPos, false, true);
}

function scrollToSquare(pos, jump = false, instant = false) {
  const wrap = document.querySelector('.boardwrap');
  if (!wrap || !lastMap) return;
  pos = Math.max(0, Math.min(g.track.squares.length - 1, pos));
  if (zoom === 0 && jump) { zoom = 1; drawBoard({ ...lastBoardOpts, focusPos: pos }); document.querySelectorAll('[data-zoom]').forEach((x) => x.classList.toggle('sel', +x.dataset.zoom === zoom)); return; }
  const { x, y } = lastMap.geo(pos);
  wrap.scrollTo({ left: Math.max(0, x - wrap.clientWidth / 2), top: Math.max(0, y - wrap.clientHeight / 2), behavior: instant ? 'auto' : 'smooth' });
}

function placeTokens(positions, focus) {
  const fp = focus && positions ? positions[focus]?.pos : lastBoardOpts.focusPos;
  drawBoard({ ...lastBoardOpts, positions: positions || lastBoardOpts.positions, focus, focusPos: fp, scrollTo: fp });
}

// Game screens: header + strip + map filling the screen + a card drawer at the bottom.
// pack: a human team id, to show the (i) pack check button in the drawer corner.
function stage(head, drawer, { open = true, pack = null } = {}) {
  return `<div class="stage">${head}${boardHtml()}<div class="drawer ${open ? '' : 'min'}" id="drawer"><button class="grab" id="grab" aria-label="Show or hide the drawer"><i></i></button>${pack ? `<button class="infobtn" id="packBtn" aria-label="Pack check: cards left for each rider">i</button>` : ''}<div class="dcontent">${drawer}</div></div></div>`;
}
function bindStage(redraw, packTeam = null) {
  const gr = document.getElementById('grab');
  if (gr) gr.onclick = () => { document.getElementById('drawer').classList.toggle('min'); redraw(); };
  const pb = document.getElementById('packBtn');
  if (pb && packTeam) pb.onclick = () => showPack(packTeam, ui.activeRider && ui.activeRider.endsWith('-S') ? 'S' : 'R');
}

// Pack check: for each of the team's riders, every card the pack started the stage with
// (after specialist swaps) and how many are still to come. Shown as mini cards with dots.
function showPack(teamId, type = 'R') {
  const t = g.teams.find((x) => x.id === teamId && x.kind === 'human');
  if (!t) return;
  const rs = t.riders.map((id) => g.riders[id]).filter((r) => r && r.deck);
  let cur = rs.find((r) => r.type === type) || rs[0];
  if (!cur) return;
  const m = document.createElement('div');
  m.className = 'modal';
  const body = () => {
    const p = E.packCount(cur);
    const a = E.ARCHETYPES[cur.type].find((x) => x.id === cur.arch);
    const total = p.rows.reduce((s, x) => s + x.start, 0);
    const left = p.rows.reduce((s, x) => s + x.left, 0);
    const pips = (x) => Array.from({ length: x.start }, (_, i) => `<i class="${i < x.left ? 'on' : ''}"></i>`).join('');
    return `<div class="sheet packsheet"><button class="packx" data-a="close" aria-label="Close">✕</button>
      <h2 class="ptitle">${RIDER_NAME[cur.type]}'s pack</h2>
      <p class="hint">${a && a.id !== 'std' ? `${esc(a.name)} · ` : ''}${left} of ${total} energy cards left</p>
      ${rs.length > 1 ? `<div class="chips">${rs.map((r) => `<button class="chip ${r === cur ? 'sel' : ''}" data-pr="${r.type === 'S' ? 'S' : 'R'}">${RIDER_NAME[r.type]}</button>`).join('')}</div>` : ''}
      <div class="packgrid">${p.rows.map((x) => `<div class="pk ${x.left ? '' : 'out'}">${ecard(x.card, 'disabled tabindex="-1"', false, true)}<div class="pips">${pips(x)}</div><em>${x.left} of ${x.start}</em></div>`).join('')}
        <div class="pk">${ecard('F', 'disabled tabindex="-1"', false, true)}<div class="pips tiredn">${p.tired}</div><em>tired${p.startTired ? `<br>(${p.startTired} at start)` : ''}</em></div></div>
      <p class="hint">● still in the deck, recycled pile or hand &nbsp;○ played</p></div>`;
  };
  const paint = () => { m.innerHTML = body(); };
  m.addEventListener('click', (e) => {
    const pr = e.target.closest('[data-pr]');
    if (pr) { cur = rs.find((r) => r.type === (pr.dataset.pr === 'S' ? 'S' : 'R')) || cur; paint(); return; }
    if (e.target === m || e.target.closest('[data-a="close"]')) m.remove();
  });
  paint();
  document.querySelectorAll('.modal.pack').forEach((x) => x.remove());
  m.classList.add('pack');
  document.body.appendChild(m);
}

function header(title, sub = '') {
  return `<header class="bar"><h1>${esc(title)}</h1><span class="sub">${esc(sub)}${netGame() && g.phase === 'energy' && ui.screen === 'game' ? '<b class="clock" id="clock" role="timer"></b>' : ''}</span><button class="menubtn" id="menuBtn" aria-label="Menu"><i></i></button></header>`;
}
function bindMenu() {
  clockShow();
  const b = document.getElementById('menuBtn');
  if (b) b.onclick = openMenu;
}
function openMenu() {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="sheet">
    ${tour ? '<button class="btn secondary" data-a="tour">Tour standings</button>' : ''}
    <button class="btn secondary" data-a="rules">How to play</button>
    ${netGame() || net.link ? '<button class="btn secondary" data-a="link">Phone link</button>' : ''}
    ${g ? `<button class="btn secondary" data-a="home">${guestNet() ? 'Leave the race (the host keeps it)' : 'Pause and go to main menu'}</button>` : ''}
    ${g && !guestNet() ? `<button class="btn secondary" data-a="quit" style="color:#b71c1c">Abandon this ${tour ? 'tour' : 'race'}</button>` : ''}
    <button class="btn" data-a="close">Close</button></div>`;
  m.addEventListener('click', (e) => {
    const a = e.target.dataset?.a;
    if (e.target === m || a === 'close') m.remove();
    if (a === 'rules') { m.remove(); showRules(); }
    if (a === 'tour') { m.innerHTML = `<div class="sheet">${tourSheetHtml()}<button class="btn" data-a="close">Close</button></div>`; }
    if (a === 'link') { m.remove(); go('link'); }
    if (a === 'home') { m.remove(); save(); saveTour(); netLobby(); g = null; tour = null; go('home'); }
    if (a === 'quit') {
      if (e.target.dataset.armed) { m.remove(); (() => { try { localStorage.removeItem(SAVE_KEY); } catch {} })(); clearTour(); netLobby(); g = null; tour = null; go('home'); }
      else { e.target.dataset.armed = '1'; e.target.textContent = 'Tap again to abandon (cannot be undone)'; }
    }
  });
  document.body.appendChild(m);
}

// ---------------- Two phones ----------------
// One phone (the host) sets up the race and runs it. The other phone (the guest) plays one team: it is sent a
// copy of the race with everyone else's cards blanked out, and sends back what its player taps.
// Card picks are made on both phones at the same time; the round is revealed once both have locked in.
const net = { link: null, role: null, peer: null };
const hostNet = () => !!(g && g.netGuest && net.role !== 'guest');
const guestNet = () => !!(g && g.netGuest && net.role === 'guest');
const netGame = () => hostNet() || guestNet();
const netUp = () => !!net.link?.open;
// Online, a phone that has stepped away for a moment still counts: what it misses is waiting when it's back.
const netThere = () => netUp() || !!net.link?.canQueue;
const mineTeam = (id) => (guestNet() ? id === g.netGuest : id !== g.netGuest);
const netEnergyTeam = () => E.humanTeams(g).find((t) => mineTeam(t.id)) || E.humanTeams(g)[0];
const NET_SCREENS = ['reveal', 'ttround', 'tourFinal', 'game'];

// Called when a race starts on the host: Player 2 moves to the other phone if it's connected.
function netAssign() {
  if (net.role !== 'host' || !netThere()) return;
  const hs = E.humanTeams(g);
  if (hs.length !== 2) return;
  g.netGuest = hs[1].id;
}
function netSetupNote(st) {
  if (net.role !== 'host' || !netThere()) return '';
  return st.players.length === 2
    ? `<div class="box netnote">📱 <b>Two phones:</b> ${esc(st.players[1].name || 'Player 2')} plays on the other phone. ${esc(st.players[0].name || 'Player 1')} plays on this one.</div>`
    : `<p class="warn">📱 Two-phone play needs exactly 2 players. With ${st.players.length}, this race is pass-and-play on this phone.</p>`;
}

// What the guest is allowed to know: its own cards, and only the number of everyone else's.
function maskFor(guestTeam) {
  const c = JSON.parse(JSON.stringify(g));
  const hidden = (a) => (Array.isArray(a) ? a.map(() => '?') : a);
  const secretPlay = c.phase === 'energy' || c.phase === 'reveal';
  for (const r of Object.values(c.riders)) {
    if (r.team === guestTeam) continue;
    r.deck = hidden(r.deck); r.recycle = hidden(r.recycle); r.hand = hidden(r.hand); r.discard = hidden(r.discard);
    if (secretPlay && r.played != null) r.played = '?';
  }
  for (const t of c.teams) { if (t.deck) t.deck = hidden(t.deck); if (t.discard) t.discard = hidden(t.discard); }
  if (c.ttLast && c.ttLast.team !== guestTeam) delete c.ttLast;
  return c;
}
function recordStage() {
  g.summary = E.finishStage(tour, g);
  g.recorded = true;
}
function netPush(show = null) {
  if (!hostNet() || !netThere()) return;
  if (g.tourMode && g.phase === 'over' && !g.recorded && tour) { recordStage(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(g)); } catch {} saveTour(); }
  const tr = tour ? { ...tour, carry: undefined } : null;
  net.link.send({ t: 'state', g: maskFor(g.netGuest), tour: tr, show, host: E.humanTeams(g).find((t) => t.id !== g.netGuest)?.name });
}
// The host has left the race (paused, finished or abandoned it).
function netLobby() { if (net.role === 'host' && netUp()) net.link.send({ t: 'lobby' }); }

// What this phone should show while it's the other player's move. Null when it's this phone's turn.
function netWaitFor() {
  const name = (id) => esc(E.team(g, id)?.name || 'The other player');
  const others = E.humanTeams(g).filter((t) => !mineTeam(t.id));
  if (g.phase === 'place') return mineTeam(g.placeQueue[0]) ? null : `${name(g.placeQueue[0])} is placing a rider on the start grid.`;
  if (g.phase === 'energy') {
    if (g.tt) { const t = E.humanTeams(g)[g.energyIdx]; return t && !mineTeam(t.id) ? `${name(t.id)} is riding this round of the time trial.` : null; }
    const me = netEnergyTeam();
    if (E.activeRiders(g, me).length && !g.netLocked?.[me.id]) return null;
    const waiting = others.filter((t) => E.activeRiders(g, t).length && !g.netLocked?.[t.id]);
    return waiting.length ? `Your cards are locked in. Waiting for ${waiting.map((t) => name(t.id)).join(' and ')} to choose.` : 'Revealing…';
  }
  if (g.phase === 'refresh') { const t = E.humanTeams(g)[g.refreshIdx]; return t && !mineTeam(t.id) ? `${name(t.id)} is taking back cards at the refresh point.` : null; }
  if (g.phase === 'reveal' && guestNet()) return g.tt ? 'Everyone has ridden. Waiting for the host to finish the round.' : 'Revealing…';
  return null;
}
function renderWait(msg) {
  if (g.tt) ttOnly = netEnergyTeam().id;
  const lost = !netUp();
  const body = `<div class="ptitle">${lost ? 'Not connected' : 'Over to the other phone'}</div>
    <p class="netwait">${lost ? '' : '<span class="spin" aria-hidden="true"></span>'}${msg}</p>
    ${lost ? `<p class="hint">${guestNet() ? 'The link to the host has dropped.' : 'The other phone is not connected.'}</p>
      <button class="btn" id="relink">Reconnect</button>
      ${hostNet() ? '<button class="btn secondary" id="solo">Finish the race on this phone</button>' : ''}` : ''}`;
  app.innerHTML = stage(header(g.track.name, g.phase === 'place' ? 'START GRID' : `ROUND ${g.round}`), body);
  bindMenu();
  const draw = () => drawBoard({});
  bindStage(draw);
  draw();
  const rl = document.getElementById('relink');
  if (rl) rl.onclick = () => go('link');
  const so = document.getElementById('solo');
  if (so) so.onclick = () => { delete g.netGuest; delete g.netLocked; if (tour) delete tour.netGuest; save(); ui.handOpen = false; render(); };
}

// A move by either player, applied on the host. Moves from the guest are checked before they count.
function act(cmd, a) {
  if (guestNet()) {
    if (!netUp() || !net.link.send({ t: 'cmd', cmd, a })) { render(); return; }
    return;
  }
  const team = E.humanTeams(g).find((t) => t.id !== g.netGuest)?.id;
  const shown = hostApply(team, cmd, a);
  if (shown) go(shown.screen, shown.extra); else render();
}
function hostApply(teamId, cmd, a) {
  if (!g || !teamId || !a || typeof a !== 'object') return null;
  const r = typeof a.rider === 'string' && Object.hasOwn(g.riders, a.rider) ? g.riders[a.rider] : null;
  const own = !!r && r.team === teamId && !r.done;
  const t = E.team(g, teamId);
  let hostShow = null;
  let guestShow = null;
  const myTurn = () => (g.tt ? E.humanTeams(g)[g.energyIdx]?.id === teamId : !g.netLocked?.[teamId]);
  try {
    if (cmd === 'place') {
      if (g.phase !== 'place' || g.placeQueue[0] !== teamId || !own || !E.validStartSquares(g).includes(a.pos)) return null;
      E.placeHuman(g, r.id, a.pos);
    } else if (cmd === 'draw') {
      if (g.phase !== 'energy' || !own || !myTurn()) return null;
      if (E.activeRiders(g, t).some((x) => x.hand && x.id !== r.id)) return null; // one hand at a time
      E.drawHand(g, r.id);
    } else if (cmd === 'choose') {
      if (g.phase !== 'energy' || !own || !myTurn() || !r.hand || !Number.isInteger(a.idx) || a.idx < 0 || a.idx >= r.hand.length) return null;
      E.chooseCard(g, r.id, a.idx);
    } else if (cmd === 'lock') {
      if (g.phase !== 'energy' || !myTurn() || E.activeRiders(g, t).some((x) => x.played == null)) return null;
      if (g.tt) {
        E.finishEnergy(g);
        g.splitSeen[teamId] = g.splits.length;
        const L = g.ttLast;
        const sh = { screen: 'reveal', extra: { ev: L.ev, before: L.before, round: L.round, ttTeam: L.team } };
        if (teamId === g.netGuest) guestShow = sh; else hostShow = sh;
      } else {
        (g.netLocked ||= {})[teamId] = true;
        const open = E.humanTeams(g).filter((h) => E.activeRiders(g, h).length && !g.netLocked[h.id]);
        if (!open.length) {
          while (g.phase === 'energy') E.finishEnergy(g);
          g.netLocked = {};
          const before = Object.fromEntries(E.onTrack(g).map((x) => [x.id, { pos: x.pos, lane: x.lane, crashed: x.crashed }]));
          const round = g.round;
          const ev = E.resolveRound(g);
          hostShow = guestShow = { screen: 'reveal', extra: { ev, before, round } };
        }
      }
    } else if (cmd === 'refresh') {
      if (g.phase !== 'refresh' || E.humanTeams(g)[g.refreshIdx]?.id !== teamId || !a.picks || typeof a.picks !== 'object') return null;
      const picks = {};
      for (const id of t.riders) {
        const used = g.riders[id].used || [];
        const raw = Array.isArray(a.picks[id]) ? a.picks[id] : [];
        picks[id] = [...new Set(raw.filter((i) => Number.isInteger(i) && i >= 0 && i < used.length))];
      }
      E.applyRefresh(g, picks);
    } else return null;
  } catch { return null; }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(g)); } catch {}
  netPush(guestShow);
  return hostShow;
}

// ---- The time limit for choosing cards ----
// Each player has two minutes to choose, both at once. The host keeps the time. It starts when both phones have
// finished watching the last round (or shortly after the first one has) and stops while the phones are out of
// touch, so a lost signal never costs anyone their choice. When it runs out, a card tapped but not yet kept is
// played, and anything else is picked at random from the rider's hand.
const PICK_TIME = 120000;
const START_WAIT = 45000; // longest wait for the other phone to finish watching
const PICK_GRACE = 3000; // for the guest's last tap to arrive
const netClock = { key: null, left: null, run: false, at: 0, ready: {}, first: 0, said: null, sent: null };
const clockKey = () => (g && g.phase === 'energy' ? [tour?.idx ?? '', g.round, g.tt ? g.energyIdx : ''].join('/') : null);
// Quiet for longer than a heartbeat or so: stop the clock before the link itself is given up on.
const clockUp = () => netUp() && Date.now() - net.link.lastHeard < 8000;
const clockLeft = () => (netClock.left == null ? null : netClock.left - (netClock.run ? Date.now() - netClock.at : 0));
const clockFresh = (key) => Object.assign(netClock, { key, left: null, run: false, at: Date.now(), ready: {}, first: 0, said: null, sent: null });
const pickers = () => (g.tt ? [E.humanTeams(g)[g.energyIdx]].filter(Boolean) : E.humanTeams(g).filter((t) => E.activeRiders(g, t).length));
function clockSend() { if (netUp()) net.link.send({ t: 'clock', key: netClock.key, left: clockLeft(), run: netClock.run }); }
function clockShow() {
  const el = document.getElementById('clock');
  if (!el) return;
  const left = netClock.key === clockKey() ? clockLeft() : null;
  const sec = left == null ? null : Math.max(0, Math.ceil(left / 1000));
  const text = sec == null ? '' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('low', sec != null && sec <= 20);
}
// Plays for a team that has run out of time.
function clockFill(teamId) {
  const t = E.team(g, teamId);
  const mine = mineTeam(teamId);
  const auto = [];
  for (const r of E.activeRiders(g, t)) {
    if (r.played != null) continue;
    const tapped = mine && r.hand && ui.activeRider === r.id && Number.isInteger(ui.sel) && ui.sel < r.hand.length ? ui.sel : null;
    const hand = E.drawHand(g, r.id);
    E.chooseCard(g, r.id, tapped ?? Math.floor(Math.random() * hand.length));
    if (tapped == null) auto.push(r.id);
  }
  if (mine) { ui.sel = null; ui.activeRider = null; }
  g.timedOut = { round: g.round, riders: [...(g.timedOut?.round === g.round ? g.timedOut.riders : []), ...auto] };
  return hostApply(teamId, 'lock', {});
}
function clockTick() {
  const key = netGame() ? clockKey() : null;
  if (!key) { if (netClock.key) clockFresh(null); return; }
  if (guestNet()) {
    // Tell the host this player has finished watching the last round.
    if (ui.screen === 'game' && netUp() && netClock.said !== key) { netClock.said = key; net.link.send({ t: 'ready', key }); }
    // Out of touch: hold the countdown here too, and ask the host for the right time once it's back.
    if (netClock.run && !clockUp()) Object.assign(netClock, { left: clockLeft(), run: false, held: true });
    else if (netClock.held && clockUp()) { netClock.held = false; net.link.send({ t: 'hello' }); }
    const left = netClock.key === key ? clockLeft() : null;
    if (left != null && left <= 0 && netClock.run && netClock.sent !== key) {
      netClock.sent = key;
      const r = ui.activeRider ? g.riders[ui.activeRider] : null;
      if (ui.screen === 'game' && r?.hand && Number.isInteger(ui.sel)) { const idx = ui.sel; ui.sel = null; ui.activeRider = null; act('choose', { rider: r.id, idx }); }
    }
    clockShow();
    return;
  }
  const now = Date.now();
  if (netClock.key !== key) clockFresh(key);
  // This phone was asleep, or the other one is away: the time in between doesn't count.
  const slept = now - (netClock.tick || now) > 4000;
  if (slept && netClock.run) netClock.at += now - netClock.tick;
  netClock.tick = now;
  if (ui.screen === 'game') netClock.ready[E.humanTeams(g).find((t) => t.id !== g.netGuest)?.id] = true;
  if (netClock.left == null) {
    const who = pickers();
    const n = who.filter((t) => netClock.ready[t.id] || g.netLocked?.[t.id]).length;
    if (n && !netClock.first) netClock.first = now;
    if (clockUp() && n && (n === who.length || now - netClock.first > START_WAIT)) { Object.assign(netClock, { left: PICK_TIME, at: now, run: true }); clockSend(); }
  } else if (netClock.run !== clockUp()) {
    // Pausing counts back to the last word from the other phone. Coming back leaves at least 20 seconds.
    if (netClock.run) Object.assign(netClock, { left: Math.min(PICK_TIME, clockLeft() + Math.max(0, now - (net.link?.lastHeard || now))), run: false });
    else Object.assign(netClock, { left: Math.max(20000, netClock.left), run: true, at: now });
    clockSend();
  } else if (slept) clockSend();
  if (netClock.run && clockLeft() <= -PICK_GRACE) {
    let shown = null;
    for (const t of pickers()) if (clockKey() === key && !g.netLocked?.[t.id]) shown = clockFill(t.id) || shown;
    if (shown) go(shown.screen, shown.extra); else if (ui.screen === 'game') render();
  }
  clockShow();
}
setInterval(clockTick, 500);

// Redraw only when something this phone shows has changed, so a hand being looked at isn't reset.
function viewKey() {
  if (!g) return 'none';
  const mine = Object.values(g.riders).filter((r) => mineTeam(r.team)).map((r) => [r.id, r.hand, r.played, r.pos, r.lane]);
  return JSON.stringify([g.phase, g.round, g.energyIdx, g.refreshIdx, g.placeQueue?.length, g.netLocked, g.recorded, g.netGuest, tour?.idx, mine]);
}
function netOnMessage(m) {
  if (net.role === 'host') {
    if (m.t === 'hello') {
      if (hostNet()) { netPush(null); if (netClock.left != null) clockSend(); } else net.link.send({ t: 'lobby' });
      if (ui.screen === 'link') render();
    } else if (m.t === 'ready') {
      if (hostNet() && m.key === clockKey()) { if (netClock.key !== m.key) clockFresh(m.key); netClock.ready[g.netGuest] = true; }
    } else if (m.t === 'cmd' && hostNet() && typeof m.cmd === 'string') {
      const k = viewKey();
      const shown = hostApply(g.netGuest, m.cmd, m.a || {});
      if (shown) go(shown.screen, shown.extra);
      else if (ui.screen === 'game' && viewKey() !== k) render();
    }
    return;
  }
  // Guest
  if (m.t === 'state' && m.g && typeof m.g === 'object' && m.g.riders && m.g.track) {
    const k = viewKey();
    g = m.g;
    tour = m.tour || null;
    net.peer = typeof m.host === 'string' ? m.host : net.peer;
    const sh = m.show && NET_SCREENS.includes(m.show.screen) ? m.show : null;
    if (sh) { ui.anim = null; go(sh.screen, sh.extra || {}); return; }
    if (ui.screen === 'link') { go('game'); return; }
    if (ui.screen === 'game' && viewKey() !== k) render();
  } else if (m.t === 'clock' && typeof m.key === 'string' && Number.isFinite(m.left)) {
    Object.assign(netClock, { key: m.key, left: m.left, run: !!m.run, at: Date.now() });
    clockShow();
  } else if (m.t === 'lobby') {
    const had = !!g;
    g = null; tour = null;
    if (ui.screen === 'link' || (had && ['game', 'reveal', 'ttround'].includes(ui.screen))) go('link', { note: had ? 'The host has left the race.' : '' });
  }
}
function netStart(role, code = null) {
  if (net.link) net.link.close(true);
  net.role = role;
  net.link = code ? new N.OnlineLink(role, code, onlineId()) : new N.Link(role);
  const mine = net.link;
  net.link.onmessage = netOnMessage;
  net.link.onstatus = (s) => {
    if (net.link !== mine) return;
    if (s === 'relay' || s === 'full') { if (ui.screen === 'link' && !netUp()) render(); return; }
    if (s === 'open') {
      stopScan();
      N.closeCamera();
      netClock.said = null;
      if (net.role === 'guest') net.link.send({ t: 'hello' });
      else if (hostNet()) { netPush(null); if (ui.screen === 'link') { go('game'); return; } }
    }
    if (ui.screen === 'link' || (ui.screen === 'game' && netGame())) render(); else netAfterRender();
  };
  return net.link;
}
function netStop() {
  netLobby();
  if (net.link?.online) clearOnline();
  if (net.link) net.link.close(true);
  N.closeCamera();
  net.link = null;
  if (net.role === 'guest') { g = null; tour = null; }
  net.role = null;
}

// Online play: the game code is remembered, so a phone that closed the game can get back into the same race.
const ONLINE_KEY = 'fk_online_v1';
const ONLINE_DAYS = 30;
const SITE = 'https://crichardsonwright-rgb.github.io/final-kilometer/';
const joinLink = (code) => `${SITE}#join=${code}`;
function onlineId() {
  try {
    let id = localStorage.getItem('fk_phone_id');
    if (!id) { id = N.newGameCode() + N.newGameCode(); localStorage.setItem('fk_phone_id', id); }
    return id;
  } catch { return N.newGameCode() + N.newGameCode(); }
}
function loadOnline() {
  try {
    const o = JSON.parse(localStorage.getItem(ONLINE_KEY));
    return o && (o.role === 'host' || o.role === 'guest') && N.readGameCode(o.code) && Date.now() - o.at < ONLINE_DAYS * 864e5 ? o : null;
  } catch { return null; }
}
function clearOnline() { try { localStorage.removeItem(ONLINE_KEY); sessionStorage.removeItem(ONLINE_KEY); } catch {} }
function startOnline(role, code) {
  try { localStorage.setItem(ONLINE_KEY, JSON.stringify({ role, code, at: Date.now() })); sessionStorage.setItem(ONLINE_KEY, '1'); } catch {}
  if (role === 'guest' && g) { save(); saveTour(); g = null; tour = null; } // a race on this phone stays saved
  netStart(role, code);
}
// Carrying on with a saved online race: pick the link up again, or show the race to the other phone.
function resumeNet() {
  if (!hostNet()) return;
  const o = loadOnline();
  if (net.link) netPush(null);
  else if (o?.role === 'host') startOnline('host', o.code);
}
// Opened from a join link, or reloaded in the middle of an online game.
function onlineFromPage() {
  const code = /^#join=/.test(location.hash) ? N.readGameCode(location.hash) : null;
  if (code) {
    history.replaceState(null, '', location.pathname + location.search);
    if (net.link?.online && net.link.code === code) { go('link'); return; } // the host tapped their own link, or it was tapped twice
    const o = loadOnline();
    startOnline(o?.role === 'host' && o.code === code ? 'host' : 'guest', code);
    go('link');
    return;
  }
  let live = null;
  try { live = sessionStorage.getItem(ONLINE_KEY); } catch {}
  const o = live && !net.link ? loadOnline() : null;
  if (!o) return;
  startOnline(o.role, o.code);
  if (o.role === 'guest') go('link');
}
window.addEventListener('hashchange', onlineFromPage);

// A strip across the top when a two-phone race has lost its link, and the screen kept awake while racing.
function netAfterRender() {
  const lost = netGame() && !netUp() && ui.screen !== 'link';
  let bar = document.getElementById('netbar');
  if (lost && !bar) {
    bar = document.createElement('button');
    bar.id = 'netbar';
    bar.className = 'netbar';
    bar.onclick = () => go('link');
    document.body.appendChild(bar);
  } else if (!lost && bar) { bar.remove(); bar = null; }
  if (bar) bar.textContent = net.link?.online ? '📱 Other phone is away. Reconnecting…' : '📱 The other phone is not connected. Tap to reconnect.';
  N.keepAwake(netGame() && netUp());
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') N.keepAwake(netGame() && netUp()); });

function renderLink() {
  const L = net.link;
  const open = netUp();
  const step = ui.linkStep || 'start';
  const err = ui.linkErr ? `<p class="warn">${esc(ui.linkErr)}</p>` : '';
  const L_on = !!L?.online;
  const tip = `<div class="box"><b>Both phones need to be on the same Wi-Fi.</b> No Wi-Fi? Turn on the hotspot on one phone and join it from the other. The game sends its moves straight between the phones, so no mobile data is used.</div>`;
  const pasteBox = `<details class="paste"><summary>Type or paste a code instead</summary><textarea id="pasteIn" rows="3" placeholder="FKL1|…"></textarea><button class="btn secondary" id="pasteGo">Use this code</button></details>`;
  let body = '';
  if (open) {
    const humans = g ? E.humanTeams(g) : [];
    // The host came here from the main menu: offer the race already saved on this phone before a new one.
    const sv = net.role === 'host' && !g ? load() : null;
    // A saved race to carry on (also a Grand Tour between stages): the one open on this phone, or the one saved here.
    const svOk = sv && Array.isArray(sv.teams) && E.humanTeams(sv).length === 2 && (sv.phase !== 'over' || (sv.tourMode && loadTour()));
    const src = !hostNet() && g && humans.length === 2 ? g : svOk ? sv : null;
    const pickAway = src ? `<p class="hint">${esc(src.track?.name || '')}${src.phase === 'over' ? ' · finished, next stage to come' : ` · round ${src.round || 1}`}. Who plays on the other phone?</p>
      ${E.humanTeams(src).map((h) => `<button class="btn" data-away="${esc(h.id)}">${esc(h.name)} plays on the other phone</button>`).join('')}` : '';
    body = `<div class="netok">✓ Connected to the other phone</div>
      ${ui.note ? `<p class="hint">${esc(ui.note)}</p>` : ''}
      ${net.role === 'host'
        ? `${hostNet() ? '<button class="btn" id="toRace">Back to the race</button>'
            : pickAway}
           <button class="btn ${hostNet() || src ? 'secondary' : ''}" id="setUp">Set up a new race</button>
           <p class="hint">Set the race up with 2 players. Player 2 plays on the other phone.</p>`
        : guestNet() ? '<button class="btn" id="toRace">Back to the race</button>'
          : `<p class="netwait"><span class="spin" aria-hidden="true"></span>Waiting for ${esc(net.peer || 'the host')} to start the race…</p>`}
      <button class="btn secondary" id="unlink">Disconnect</button>`;
  } else if (L_on) {
    const spin = (t) => `<p class="netwait"><span class="spin" aria-hidden="true"></span>${t}</p>`;
    const racing = netGame();
    const waiting = !L.relayUp ? spin('Connecting to the internet relay…')
      : racing ? spin('Waiting for the other phone to come back. The race carries on by itself when it does.')
        : net.role === 'host' ? spin('Waiting for the other player to join…')
          : L.full ? '<p class="warn">Two phones are already playing with this code. Ask the host for a new game code.</p>' : spin("Looking for the host. They need to have the game open.");
    body = `<div class="ptitle">Game code</div>
      <div class="gamecode">${N.showGameCode(L.code)}</div>
      ${net.role === 'host' ? `<p>Send this to the other player. They tap the link, or open the game, tap <b>Two phones</b> and type the code.</p>
        <button class="btn" id="shareCode">Send the join link</button><p class="hint" id="shareNote" role="status"></p>` : ''}
      ${waiting}
      ${!L.relayUp ? '<p class="hint" id="slowNote">Both phones need the internet, on mobile data or Wi-Fi. If this doesn\'t change within a minute, the Wi-Fi may be blocking it: try mobile data.</p>' : ''}
      ${racing ? '<button class="btn secondary" id="toRace">Back to the race</button>' : ''}
      <button class="btn secondary" id="unlink">${net.role === 'host' ? 'Close this online game' : 'Stop'}</button>`;
  } else if (step === 'hostCode' || step === 'guestCode') {
    const host = step === 'hostCode';
    body = `<div class="ptitle">${host ? 'Step 1 of 2' : 'Step 2 of 2'}</div>
      <p>${host ? 'On the other phone, open the game, tap <b>Two phones</b>, then <b>Join</b>, and scan this code.' : 'Now let the host scan this code with their phone.'}</p>
      <div class="qrbox">${N.qrSvg(ui.code, 260)}</div>
      ${host ? '<button class="btn" id="scanReply">Next: scan their code</button>' : '<p class="netwait"><span class="spin" aria-hidden="true"></span>Waiting for the host to scan…</p>'}
      <details class="paste"><summary>Show the code as text</summary><textarea readonly rows="3" id="codeOut">${esc(ui.code)}</textarea></details>
      ${err}<button class="btn secondary" id="cancel">Start again</button>`;
  } else if (step === 'hostScan' || step === 'guestScan') {
    body = `<div class="ptitle">${step === 'hostScan' ? 'Step 2 of 2' : 'Step 1 of 2'}</div>
      <p>${step === 'hostScan' ? 'Scan the code now showing on the other phone.' : "Scan the code on the host's phone."}</p>
      ${N.canScan() ? '<video id="cam" class="cam" playsinline muted></video>' : '<p class="hint">This browser can\'t read QR codes with the camera. Copy the code across as text below.</p>'}
      ${ui.linkBusy ? '<p class="netwait"><span class="spin" aria-hidden="true"></span>Connecting…</p>' : ''}
      ${err}${pasteBox}<button class="btn secondary" id="cancel">Back</button>`;
  } else {
    body = `<p>Each player picks their cards on their own phone, at the same time. One phone sets up and runs the race; the other joins it.</p>
      ${ui.note ? `<p class="hint">${esc(ui.note)}</p>` : ''}${err}
      <div class="ptitle">Online, from anywhere</div>
      <p class="hint">Both phones need the internet, on Wi-Fi or mobile data.</p>
      <button class="btn" id="onHost">Create a game and get a code</button>
      <form class="row joinrow" id="joinForm"><input id="joinIn" aria-label="Game code" placeholder="Game code" value="${esc(ui.joinText || '')}" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"><button class="btn secondary" type="submit">Join</button></form>
      <div class="ptitle">In the same place</div>
      ${tip}
      <button class="btn secondary" id="beHost">Host: show a code to scan</button>
      <button class="btn secondary" id="beGuest">Join: scan the host's code</button>`;
  }
  app.innerHTML = `${backHeader('Two phones')}<div class="wiz netlink">${body}</div>`;
  bindMenu();
  document.getElementById('backBtn').onclick = () => { stopScan(); go(guestNet() || hostNet() ? 'game' : 'home'); };
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  const fail = (e) => { ui.linkBusy = false; ui.linkErr = e?.message || String(e); render(); };
  on('onHost', () => { startOnline('host', N.newGameCode()); render(); });
  on('shareCode', async () => {
    const url = joinLink(L.code);
    const text = `Race me in The Final Kilometer! Game code ${N.showGameCode(L.code)}`;
    const say = (t) => { const n = document.getElementById('shareNote'); if (n) n.textContent = t; };
    if (navigator.share) { try { await navigator.share({ title: 'The Final Kilometer', text, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); say('Copied. Paste it into a message.'); } catch { say(url); }
  });
  const jf = document.getElementById('joinForm');
  if (jf) jf.onsubmit = (e) => {
    e.preventDefault();
    const text = document.getElementById('joinIn').value;
    const code = N.readGameCode(text);
    if (!code) { ui.joinText = text; ui.linkErr = `That isn't a game code. Codes have ${N.CODE_LEN} letters and numbers, like K7M 4RX, and never use vowels, 0, 1 or L.`; render(); return; }
    ui.linkErr = '';
    startOnline('guest', code);
    render();
  };
  on('beHost', async () => {
    const L2 = netStart('host');
    ui.linkErr = '';
    try { await N.openCamera(); } catch {}
    try { ui.code = await L2.makeOffer(); ui.linkStep = 'hostCode'; render(); } catch (e) { fail(e); }
  });
  on('beGuest', () => { netStart('guest'); ui.linkErr = ''; ui.linkStep = 'guestScan'; render(); });
  on('scanReply', () => { ui.linkErr = ''; ui.linkStep = 'hostScan'; render(); });
  on('cancel', () => { stopScan(); if (net.link) net.link.close(true); N.closeCamera(); ui.linkStep = 'start'; ui.linkErr = ''; render(); });
  on('unlink', () => { netStop(); go('home'); });
  on('toRace', () => go('game'));
  on('setUp', () => go('setup', { setup: loadSetup(), step: 0 }));
  // Move one player of a pass-and-play race to the other phone; cards already chosen this round stay chosen.
  app.querySelectorAll('[data-away]').forEach((b) => { b.onclick = () => {
    if (!g) { const sv = load(); if (!sv) return; g = sv; tour = sv.tourMode ? loadTour() : null; }
    const hs = E.humanTeams(g), away = hs.find((h) => h.id === b.dataset.away);
    if (!away || hs.length !== 2) return;
    g.netGuest = away.id; if (tour) tour.netGuest = away.id;
    g.netLocked = {};
    if (g.phase === 'energy' && !g.tt) hs.forEach((h, i) => { if (i < g.energyIdx) g.netLocked[h.id] = true; });
    ui.handOpen = false; save(); saveTour(); go('game');
  }; });
  const useCode = async (code) => {
    stopScan();
    ui.linkBusy = true; ui.linkErr = ''; render();
    try {
      if (step === 'guestScan') { ui.code = await net.link.acceptOffer(code); ui.linkBusy = false; ui.linkStep = 'guestCode'; render(); } else { await net.link.acceptAnswer(code); setTimeout(() => { if (!netUp() && ui.screen === 'link' && ui.linkStep === 'hostScan') fail(new Error("Couldn't reach the other phone. Check both phones are on the same Wi-Fi or hotspot, then start again.")); }, 12000); }
    } catch (e) { fail(e); }
  };
  on('pasteGo', () => useCode(document.getElementById('pasteIn').value));
  const cam = document.getElementById('cam');
  if (cam && !ui.linkBusy) {
    const sc = N.scanInto(cam);
    ui.scan = sc;
    sc.promise.then((code) => { if (code && ui.scan === sc) useCode(code); }).catch((e) => { if (ui.scan === sc) { ui.linkErr = `Camera: ${e.message || e}. You can copy the code across as text instead.`; ui.scan = null; document.getElementById('cam')?.remove(); const w = app.querySelector('.netlink'); if (w && !w.querySelector('.warn')) w.insertAdjacentHTML('afterbegin', `<p class="warn">${esc(ui.linkErr)}</p>`); } });
  }
}
function stopScan() { if (ui.scan) { ui.scan.stop(); ui.scan = null; } }

// ---------------- Screens ----------------
function go(screen, extra = {}) { if (ui.scan) stopScan(); ui = { screen, ...extra }; render(); window.scrollTo(0, 0); }

// Race screens turn the phone sideways (slim card tray layout); menus and setup stay upright.
const MENU_SCREENS = ['home', 'setup', 'rules', 'settings', 'courses', 'editor', 'tourFinal', 'link'];
let lockedTo = null;
function setOrientation(inGame) {
  document.documentElement.classList.toggle('ingame', inGame);
  const want = inGame ? 'landscape' : 'portrait';
  const o = screen.orientation;
  if (lockedTo === want || !o || !o.lock) return;
  lockedTo = want;
  // Only works in the installed app (or full screen); in a browser tab the phone just follows how it's held.
  o.lock(want).catch(() => { lockedTo = null; });
}

function render() { renderScreen(); netAfterRender(); }
function renderScreen() {
  const s = ui.screen;
  ttOnly = null;
  setOrientation(!!g && !MENU_SCREENS.includes(s));
  if (s === 'home') return renderHome();
  if (s === 'setup') return renderSetup();
  if (s === 'rules') return renderRules();
  if (s === 'settings') return renderSettings();
  if (s === 'courses') return renderCourses();
  if (s === 'editor') return renderEditor();
  if (s === 'tourFinal') return renderTourFinal();
  if (s === 'link') return renderLink();
  if (!g) return go('home');
  if (s === 'reveal') return renderReveal();
  if (s === 'ttround') return renderTTRound();
  if (netGame()) { const w = netWaitFor(); if (w) return renderWait(w); }
  if (g.phase === 'place') return renderPlace();
  if (g.phase === 'over') return g.tourMode ? renderStageResults() : renderResults();
  if (g.phase === 'energy') return ui.handOpen || netGame() ? renderEnergy() : renderHandoff();
  if (g.phase === 'refresh') return ui.handOpen || netGame() ? renderRefresh() : renderHandoff(true);
  if (g.phase === 'reveal') return renderReadyToReveal();
}

const HERO = () => `<svg viewBox="0 70 340 260" width="100%" preserveAspectRatio="xMidYMax slice" aria-hidden="true" style="display:block">
  <rect y="70" width="340" height="260" fill="${PAL.paper}"/>
  <circle cx="250" cy="150" r="46" fill="${PAL.sun}"/>
  <path d="M0 210 L70 140 L120 180 L190 110 L260 170 L340 140 L340 330 L0 330Z" fill="${PAL.hill1}"/>
  <path d="M0 250 L90 200 L160 235 L240 195 L340 225 L340 330 L0 330Z" fill="${PAL.hill2}"/>
  <path d="M-10 318 C70 312 110 262 170 252 S270 222 350 228" stroke="${PAL.ink}" stroke-width="40" fill="none"/>
  <path d="M-10 318 C70 312 110 262 170 252 S270 222 350 228" stroke="${PAL.paper}" stroke-width="2" stroke-dasharray="8 7" fill="none"/>
  ${cyclist(120, 278, '#a3261c', { size: 30 })}${cyclist(150, 268, '#1f5f99', { size: 30 })}${cyclist(178, 258, '#3f7d4a', { size: 30 })}${cyclist(262, 238, '#d8a03a', { size: 30 })}
  <rect x="318" y="196" width="4" height="40" fill="${PAL.ink}"/><path d="M322 196 h16 v10 h-16z" fill="${PAL.red}"/>
</svg>`;

function renderHome() {
  const saved = load();
  const live = saved && saved.phase !== 'over';
  const tr = live && saved.tourMode ? loadTour() : null;
  // A Grand Tour between stages (or with its final results not yet seen) is kept in its own save: offer it too.
  const between = !live || !saved.tourMode ? tourToResume(saved) : null;
  const rejoin = !net.link && loadOnline()?.role === 'guest' ? loadOnline() : null;
  // This phone is still linked as the guest (it left the race screen, or the host paused): the race lives on the host's phone.
  const back = net.link && net.role === 'guest' ? net.link : null;
  app.innerHTML = `<div class="home"><div class="hometitle">The Final<br>Kilometer</div><div class="homesub">A CYCLING RACE FOR 1 TO 4</div>
    <div class="homehero">${HERO()}</div>
    ${rejoin ? `<button class="door cont" id="rejoin"><span><small>CONTINUE</small><b>Online game</b><small>Rejoin with code ${N.showGameCode(rejoin.code)}</small></span><i>›</i></button>` : ''}
    ${back ? `<button class="door cont" id="back"><span><small>CONTINUE</small><b>${back.online ? 'Online game' : 'Two-phone race'}</b><small>${netUp() ? `Back to the race${net.peer ? ` with ${esc(net.peer)}` : ''}` : 'Reconnect to the other phone'}${back.online ? ` · code ${N.showGameCode(back.code)}` : ''}</small></span><i>›</i></button>` : ''}
    ${live ? `<button class="door cont" id="cont"><span><small>CONTINUE</small><b>${tr ? `Grand Tour · stage ${tr.idx + 1} of ${tr.opts.stages.length}` : 'Your race'}</b><small>Round ${saved.round || 1} · ${esc(saved.track.name)}</small></span><i>›</i></button>` : ''}
    ${between ? `<button class="door cont" id="contTour"><span><small>CONTINUE</small><b>${between.label}</b><small>${between.sub}</small></span><i>›</i></button>` : ''}
    <button class="door ${live || between || back || rejoin ? '' : 'main'}" id="new"><span><b>New race</b><small>A single race or a Grand Tour</small></span><i>›</i></button>
    <button class="door" id="two"><span><b>Two phones</b><small>${net.link?.open ? 'Connected to the other phone' : net.link?.online ? `Online game ${N.showGameCode(net.link.code)} is open` : 'Play online with a code, or on the same Wi-Fi'}</small></span><i>›</i></button>
    <button class="door" id="work"><span><b>Course workshop</b><small>Build, generate and share courses</small></span><i>›</i></button>
    <div class="row homelinks"><button class="btn secondary" id="rules">How to play</button><button class="btn secondary" id="settings">Settings</button></div></div>`;
  document.getElementById('new').onclick = () => go('setup', { setup: loadSetup(), step: 0 });
  document.getElementById('work').onclick = () => go('courses', { setup: loadSetup() });
  document.getElementById('two').onclick = () => { go('link'); if (net.role === 'guest' && netUp()) net.link.send({ t: 'hello' }); };
  const bk = document.getElementById('back');
  if (bk) bk.onclick = () => { if (g && guestNet() && netUp()) { go('game'); return; } go('link'); if (netUp()) net.link.send({ t: 'hello' }); };
  const rj = document.getElementById('rejoin');
  if (rj) rj.onclick = () => { startOnline('guest', rejoin.code); go('link'); };
  document.getElementById('rules').onclick = showRules;
  document.getElementById('settings').onclick = () => go('settings');
  const c = document.getElementById('cont');
  if (c) c.onclick = () => { g = saved; tour = saved.tourMode ? loadTour() : null; go('game'); resumeNet(); };
  const ct = document.getElementById('contTour');
  if (ct) ct.onclick = () => { between.open(); resumeNet(); };
}
function tourToResume(saved) {
  const t = loadTour();
  const n = t?.opts?.stages?.length;
  if (!t || !n || !Number.isInteger(t.idx) || !t.teams || !t.riders) return null;
  const done = t.done || t.idx >= n;
  // The finished stage's race is still saved: reopen its results, where "Start stage N" carries on.
  if (saved && saved.tourMode && saved.phase === 'over' && saved.result) {
    const stageNo = saved.recorded ? t.idx : t.idx + 1;
    return { label: `Grand Tour · stage ${Math.min(stageNo, n)} of ${n} results`, sub: done ? 'Tour finished: see the final results' : `Next: stage ${Math.min(stageNo + 1, n)}`,
      open: () => { g = saved; tour = t; go('game'); } };
  }
  if (done) return { label: 'Grand Tour · final results', sub: `${n} stages`, open: () => { g = null; tour = t; go('tourFinal'); } };
  const def = t.opts.stages[t.idx];
  return { label: `Grand Tour · stage ${t.idx + 1} of ${n}`, sub: `${t.idx ? `${t.idx} stage${t.idx > 1 ? 's' : ''} done · ` : ''}${esc(def?.name || '')}`,
    open: () => { tour = t; g = E.startStage(tour); save(); saveTour(); go('game'); } };
}

// A top bar with a back arrow, for the menu screens.
function backHeader(title, sub = '') {
  return `<header class="bar"><button class="backbtn" id="backBtn" aria-label="Back">‹</button><h1>${esc(title)}</h1><span class="sub">${esc(sub)}</span><button class="menubtn" id="menuBtn" aria-label="Menu"><i></i></button></header>`;
}

const WETBUMP_KEY = 'fk_house_wetbump';
function applyHouse() { try { E.HOUSE.wetBump = localStorage.getItem(WETBUMP_KEY) === '1'; } catch {} }
applyHouse();
function renderSettings() {
  const ap = artPack(), cp = coursePack();
  app.innerHTML = `${backHeader('Settings')}
  <div class="panel"><h2>Card art pack</h2>
    <p class="hint">${ap ? `Loaded: ${Object.keys(ap).length} pictures.` : 'Not loaded. Teams without pictures use plain number cards.'}</p>
    <div class="row"><button class="btn secondary" id="artAdd">${ap ? 'Replace' : 'Load card art pack'}</button>${ap ? '<button class="btn secondary" id="artRm">Remove</button>' : ''}</div></div>
  <div class="panel"><h2>Course pack</h2>
    <p class="hint">${cp ? `Loaded: ${cp.length} courses (Grand Tour stages and single races).` : 'Not loaded. The Grand Tour and the stage cards need it.'}</p>
    <div class="row"><button class="btn secondary" id="cpAdd">${cp ? 'Replace' : 'Load course pack'}</button>${cp ? '<button class="btn secondary" id="cpRm">Remove</button>' : ''}</div></div>
  <div class="panel"><h2>House rules</h2>
    <label class="toggle"><input type="checkbox" id="wetBump" ${E.HOUSE.wetBump ? 'checked' : ''}><span>Crash when bumped off a wet square<small>A blocked rider who tried to land on a wet square (sharp corner or wet weather) and was bumped back crashes, even if they end up on a dry square. Off (the default): the rulebook, where you only crash if you stop on a wet square. Applies straight away, also to a race in progress.</small></span></label></div>
  <div class="panel"><h2>On this phone</h2><p class="hint">Works offline. Add it to your home screen from the browser menu. Packs, your courses and saved races stay on this phone only.</p></div>
  <input type="file" id="artFile" accept=".json,application/json" hidden><input type="file" id="cpFile" accept=".json,application/json" hidden>`;
  bindMenu();
  document.getElementById('backBtn').onclick = () => go('home');
  document.getElementById('wetBump').onchange = (e) => { try { localStorage.setItem(WETBUMP_KEY, e.target.checked ? '1' : '0'); } catch {} applyHouse(); };
  const af = document.getElementById('artFile');
  document.getElementById('artAdd').onclick = () => af.click();
  af.onchange = async () => {
    const f = af.files[0]; if (!f) return;
    let pack = null;
    try { pack = cleanPack(JSON.parse(await f.text())); } catch {}
    if (!pack) { alert('That file is not a Final Kilometer card art pack.'); return; }
    try { localStorage.setItem(ARTPACK_KEY, JSON.stringify(pack)); } catch { alert('Not enough room on this phone to store the art pack.'); return; }
    applyArtPack(); renderSettings();
  };
  const cf = document.getElementById('cpFile');
  document.getElementById('cpAdd').onclick = () => cf.click();
  cf.onchange = async () => {
    const f = cf.files[0]; if (!f) return;
    let pack = null;
    try { pack = cleanCoursePack(JSON.parse(await f.text())); } catch {}
    if (!pack) { alert('That file is not a Final Kilometer course pack.'); return; }
    try { localStorage.setItem(COURSEPACK_KEY, JSON.stringify(pack)); } catch { alert('Not enough room on this phone to store the course pack.'); return; }
    renderSettings();
  };
  const cprm = document.getElementById('cpRm');
  if (cprm) cprm.onclick = () => { if (!confirm('Remove the course pack from this phone?')) return; try { localStorage.removeItem(COURSEPACK_KEY); } catch {} renderSettings(); };
  const rm = document.getElementById('artRm');
  if (rm) rm.onclick = () => { if (!confirm('Remove the card art pack from this phone?')) return; try { localStorage.removeItem(ARTPACK_KEY); } catch {} applyArtPack(); renderSettings(); };
}

function profileBar(def) {
  return `<div class="profile">${elevationStrip(E.buildTrack(def, false), [], { width: 300, height: 34 })}</div>`;
}

// ---- Course facts (built once per course and cached) ----
const factCache = new Map();
function courseFacts(def) {
  const key = `${def.id}|${JSON.stringify([def.tiles || def.code || '', def.points || '', def.noPoints, def.tt])}|${def.extended ? 1 : 0}`;
  if (factCache.has(key)) return factCache.get(key);
  const track = E.buildTrack(def, false);
  const st = E.stageStats(def);
  const fin = track.squares.slice(E.START_ZONE, track.finish + 1);
  const up = fin.filter((q) => q.t === 'up').length, cob = fin.filter((q) => q.t === 'cobble').length;
  const words = [up ? (up > 14 ? 'mountains' : up > 5 ? 'hilly' : 'one climb') : 'flat', cob ? 'cobbles' : '', st.summit ? 'summit finish' : '', st.extended ? 'extended' : '', st.tt === 'ttt' ? 'team time trial' : st.tt === 'itt' ? 'time trial' : ''].filter(Boolean);
  const f = { ...st, track, up, cob, words, mini: elevationStrip(track, [], { width: 220, height: 64 }) };
  factCache.set(key, f);
  return f;
}
function courseMap(def, w, h) {
  const f = courseFacts(def);
  const track = f.track;
  if (!track.geom) E.attachGeom(track);
  let toks;
  try { toks = def.tt ? [] : E.tourTokens(track); } catch { toks = []; }
  return routeMap(track, [], { width: w, height: h, scale: 0, rot: bestRotation(track, h / w, true), tilt: true, seed: 3, tokens: toks }).svg;
}

// ---------------- New race: one set of choices per screen ----------------
const STEP_TITLE = { type: 'New race', riders: 'Riders', course: 'Choose a course', progress: 'Your tour so far', stages: 'Pick your stages', scores: 'Standings', decks: 'Tired cards', options: 'Race options', summary: 'Your tour' };
const stepTitle = (st, key) => (st.mode === 'real' ? { riders: 'Teams and riders', stages: 'Stages still to ride', summary: 'Ready to ride' }[key] : null) || STEP_TITLE[key];
const isTour = (st) => st.mode === 'tour' || st.mode === 'real';
const stepsFor = (st) => (st.mode === 'tour' ? ['type', 'riders', 'stages', 'options', 'summary']
  : st.mode === 'real' ? ['type', 'riders', 'progress', 'stages', 'scores', 'decks', 'options', 'summary']
  : ['type', 'riders', 'course', 'options']);
function saveSetup(st) { try { localStorage.setItem(SETUP_KEY, JSON.stringify(st)); } catch {} }
const allCourses = (st) => [...packCourses(teamCount(st) >= 5).map((c) => ({ ...c, grp: c.group })), ...myCourses().map((c) => ({ ...c, grp: 'mine' }))];
const chosenCourse = (st) => allCourses(st).find((c) => c.id === st.trackId);

function renderSetup() {
  const st = ui.setup;
  const steps = stepsFor(st);
  const i = Math.max(0, Math.min(steps.length - 1, ui.step || 0));
  ui.step = i;
  const key = Object.keys(STEP_TITLE).find((k) => k === steps[i]) || 'type';
  const last = i === steps.length - 1;
  const summary = st.mode === 'real' ? stepRealSummary : stepSummary;
  const body = { type: stepType, riders: stepRiders, course: stepCourse, progress: stepProgress, stages: stepStages, scores: stepScores, decks: stepDecks, options: stepOptions, summary }[key](st);
  const nextLabel = last ? (st.mode === 'tour' ? 'Start the tour' : st.mode === 'real' ? `Start stage ${realState(st).played + 1}` : 'Go to the start line') : 'Next';
  app.innerHTML = `${backHeader(stepTitle(st, key), i ? `STEP ${i + 1} OF ${steps.length}` : '')}
    <div class="wiz wiz-${key}">${body}${last ? netSetupNote(st) : ''}</div>
    ${key === 'type' ? '' : `<div class="wizfoot">${key === 'stages' ? '<div id="tourBar"></div>' : ''}<div class="row"><button class="btn secondary" id="wBack">Back</button><button class="btn" id="wNext">${nextLabel}</button></div></div>`}`;
  bindMenu();
  const back = () => { saveSetup(st); if (i === 0) go('home'); else go('setup', { setup: st, step: i - 1 }); };
  document.getElementById('backBtn').onclick = back;
  const wb = document.getElementById('wBack');
  if (wb) wb.onclick = back;
  const wn = document.getElementById('wNext');
  if (wn) wn.onclick = () => {
    if (wn.disabled) return;
    st.players.forEach((p, k) => { p.name = (p.name || '').trim() || `Player ${k + 1}`; });
    saveSetup(st);
    if (last) startRace(st); else go('setup', { setup: st, step: i + 1, carIdx: ui.carIdx });
  };
  ({ type: bindType, riders: bindRiders, course: bindCourse, progress: bindProgress, stages: bindStages, scores: bindScores, decks: bindDecks, options: bindOptions, summary: st.mode === 'real' ? bindRealSummary : bindSummary })[key](st);
}
function setNext(ok) { const wn = document.getElementById('wNext'); if (wn) wn.disabled = !ok; }

// Step 1: what kind of race
function stepType(st) {
  const gt = gtStages(st).length;
  return `<p class="hint">What are you racing today?</p>
    <button class="door ${st.mode !== 'tour' ? 'main' : ''}" data-mode="single"><span><b>Single race</b><small>One stage on any course. About 20 to 40 minutes.</small></span><i>›</i></button>
    <button class="door ${st.mode === 'tour' ? 'main' : ''}" data-mode="tour" ${gt ? '' : 'disabled'}><span><b>Grand Tour</b><small>${gt ? '3 to 21 stages with jerseys, time gaps and tour points.' : 'Load your course pack in Settings first: the tour is built from your stage cards.'}</small></span><i>›</i></button>
    <button class="door ${st.mode === 'real' ? 'main' : ''}" data-mode="real" ${gt ? '' : 'disabled'}><span><b>Continue a real-life tour</b><small>${gt ? 'Carry on a Grand Tour you have been playing on the table: enter the standings, tired cards and specialists, then ride the rest here.' : 'Needs your course pack too.'}</small></span><i>›</i></button>`;
}
function bindType(st) {
  app.querySelectorAll('[data-mode]').forEach((el) => el.addEventListener('click', () => { st.mode = el.dataset.mode === 'tour' ? 'tour' : el.dataset.mode === 'real' ? 'real' : 'single'; saveSetup(st); go('setup', { setup: st, step: 1 }); }));
}

// Step 2: players, colours, specialists and computer teams
function stepRiders(st) {
  const usedColors = (i) => new Set(st.players.filter((_, k) => k !== i).map((p) => p.color));
  const copies = E.archetypeCopies(st.players.length);
  const takenBy = (type, id, me) => st.players.filter((p, k) => k !== me && (p.arch || {})[type] === id).length;
  const archInfo = (i, type) => { const a = (st.players[i].arch || {})[type] || 'std'; return E.ARCHETYPES[type].find((x) => x.id === a) || E.ARCHETYPES[type][0]; };
  const archSel = (i, type) => { const info = archInfo(i, type);
    return `<label class="arch"><span>${RIDER_NAME[type]}</span><select data-arch="${i}:${type}">${E.ARCHETYPES[type].map((x) => { const full = x.id !== 'std' && x.id !== info.id && takenBy(type, x.id, i) >= copies; return `<option value="${x.id}" ${x.id === info.id ? 'selected' : ''} ${full ? 'disabled' : ''}>${esc(x.name)}${full ? ' (taken)' : ''}</option>`; }).join('')}</select><small>${esc(info.blurb)}</small></label>`; };
  ui.specOpen ||= {};
  return `${st.mode === 'real' ? '<p class="hint">Set up the same teams as on the table: one player per team, the computer teams you are racing against, and the specialists each rider has.</p>' : ''}<div class="panel"><h2>Players (pass the phone)</h2>
    ${st.players.map((p, i) => `<div class="field player"><input type="text" data-name="${i}" value="${esc(p.name)}" maxlength="14" aria-label="Player ${i + 1} name">
      <div class="swatches">${E.COLORS.map((c) => `<button class="swatch ${p.color === c.id ? 'sel' : ''}" data-color="${i}:${c.id}" style="background:${c.hex}" ${usedColors(i).has(c.id) ? 'disabled' : ''} aria-label="${c.name}"></button>`).join('')}</div>
      <details class="specs" data-spec="${i}" ${ui.specOpen[i] ? 'open' : ''}><summary>Specialists: <b>${esc(archInfo(i, 'R').name)}</b> · <b>${esc(archInfo(i, 'S').name)}</b></summary><div class="archs">${archSel(i, 'R')}${archSel(i, 'S')}</div></details></div>`).join('')}
    <div class="row">${st.players.length < 4 ? '<button class="btn secondary" id="addP">+ Add player</button>' : ''}${st.players.length > 1 ? '<button class="btn secondary" id="remP">− Remove</button>' : ''}</div>
  </div>
  <div class="panel"><h2>Computer teams</h2>
    <label class="toggle"><input type="checkbox" id="pel" ${st.peloton ? 'checked' : ''}><span>Peloton team<small>Both riders move together off one deck, with the odd surprise attack. Never tires.</small></span></label>
    <label class="toggle"><input type="checkbox" id="pow" ${st.powerhouse ? 'checked' : ''}><span>Powerhouse team<small>Flips the top card for each rider. Never tires. Tougher.</small></span></label>
  </div>`;
}
function bindRiders(st) {
  app.querySelectorAll('[data-name]').forEach((el) => el.addEventListener('input', () => { st.players[+el.dataset.name].name = el.value; }));
  app.querySelectorAll('[data-color]').forEach((el) => el.addEventListener('click', () => { const [i, c] = el.dataset.color.split(':'); st.players[+i].color = c; renderSetup(); }));
  app.querySelectorAll('[data-arch]').forEach((el) => el.addEventListener('change', () => { const [i, type] = el.dataset.arch.split(':'); st.players[+i].arch = { ...(st.players[+i].arch || {}), [type]: el.value }; renderSetup(); }));
  app.querySelectorAll('[data-spec]').forEach((el) => el.addEventListener('toggle', () => { ui.specOpen[el.dataset.spec] = el.open; }));
  const add = document.getElementById('addP');
  if (add) add.onclick = () => { const used = new Set(st.players.map((p) => p.color)); st.players.push({ name: `Player ${st.players.length + 1}`, color: E.COLORS.find((c) => !used.has(c.id)).id }); renderSetup(); };
  const rem = document.getElementById('remP');
  if (rem) rem.onclick = () => { st.players.pop(); renderSetup(); };
  document.getElementById('pel').onchange = (e) => { st.peloton = e.target.checked; };
  document.getElementById('pow').onchange = (e) => { st.powerhouse = e.target.checked; };
}

// Step 3 (single race): course picker with tabs, search and one line per course
const COURSE_TABS = [['single', 'Single races'], ['fan', 'Fan-made'], ['gt', 'Grand Tour'], ['mine', 'My courses']];
function stepCourse(st) {
  const list = allCourses(st);
  const tabs = COURSE_TABS.filter(([k]) => list.some((c) => c.grp === k));
  const cur = chosenCourse(st);
  if (!ui.courseTab || !tabs.some(([k]) => k === ui.courseTab)) ui.courseTab = cur?.grp || tabs[0]?.[0];
  const row = (c) => { const f = courseFacts(c); const sel = c.id === st.trackId;
    return `<button class="crow ${sel ? 'sel' : ''}" data-track="${esc(c.id)}" data-grp="${esc(c.grp)}" data-q="${esc((c.name + ' ' + f.words.join(' ')).toLowerCase())}"><span class="ct"><b>${sel ? '✓ ' : ''}${esc(c.name)}</b><small>${f.squares} squares · ${esc(f.words.join(' · '))}</small></span><span class="cmini">${f.mini}</span></button>`; };
  return `${cur ? `<div class="chosen">Chosen: <b>${esc(cur.name)}</b></div>` : ''}
    ${list.length ? `<input type="search" id="cq" placeholder="Search courses" value="${esc(ui.courseQ || '')}" autocomplete="off">
    <div class="chips tabs">${tabs.map(([k, t]) => `<button class="chip ${ui.courseTab === k ? 'sel' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
    <p class="hint">Tap a course to see its route before you choose it.</p>
    <div class="clist">${list.map(row).join('')}</div><p class="hint" id="cnone" hidden>No course matches.</p>`
    : '<p class="hint">No courses yet. Load your course pack in Settings, or make one in the Course workshop.</p>'}
    <button class="door small" id="toWork"><span><b>Course workshop</b><small>Generate a random course, build your own or type tile codes</small></span><i>›</i></button>`;
}
function filterCourses() {
  const q = (ui.courseQ || '').trim().toLowerCase();
  let shown = 0;
  app.querySelectorAll('.crow').forEach((el) => { const on = q ? el.dataset.q.includes(q) : el.dataset.grp === ui.courseTab; el.hidden = !on; shown += on ? 1 : 0; });
  app.querySelectorAll('[data-tab]').forEach((el) => el.classList.toggle('sel', !q && el.dataset.tab === ui.courseTab));
  const none = document.getElementById('cnone');
  if (none) none.hidden = shown > 0;
}
function bindCourse(st) {
  setNext(!!chosenCourse(st));
  filterCourses();
  const sel = app.querySelector('.crow.sel:not([hidden])');
  if (sel) sel.scrollIntoView({ block: 'center' });
  const q = document.getElementById('cq');
  if (q) q.oninput = () => { ui.courseQ = q.value; filterCourses(); };
  app.querySelectorAll('[data-tab]').forEach((el) => el.addEventListener('click', () => { ui.courseTab = el.dataset.tab; ui.courseQ = ''; if (q) q.value = ''; filterCourses(); }));
  app.querySelectorAll('.crow').forEach((el) => el.addEventListener('click', () => coursePreview(st, allCourses(st).find((c) => c.id === el.dataset.track))));
  document.getElementById('toWork').onclick = () => { saveSetup(st); go('courses', { setup: st, ret: { screen: 'setup', step: ui.step } }); };
}
// The course card: route, profile and key facts, with Choose and the copy/edit tools.
function coursePreview(st, c) {
  if (!c) return;
  const f = courseFacts(c);
  const m = document.createElement('div');
  m.className = 'modal';
  const w = Math.min(window.innerWidth, 640) - 40, h = Math.round(Math.min(window.innerHeight * 0.42, w * 1.1));
  m.innerHTML = `<div class="sheet cprev"><h2 class="ptitle">${esc(c.name)}</h2><p class="hint">${esc(c.blurb || '')}</p>
    <div class="cmap" style="height:${h}px">${courseMap(c, w, h)}</div>
    <div class="profile">${elevationStrip(f.track, [], { width: w, height: 46 })}</div>
    <div class="facts"><div><b>${f.squares}</b>squares</div><div><b>${f.sprint}</b>sprint pts</div><div><b>${f.mountain}</b>mountain pts</div></div>
    <p class="hint center">${esc(f.words.join(' · '))}${c.tiles?.some((x) => x.tc) ? ` · tiles ${esc(E.tileCodesOf(c.tiles))}` : ''}</p>
    <button class="btn" data-a="choose">Choose this course</button>
    <div class="row">${c.grp === 'mine' ? '<button class="btn secondary" data-a="edit">Edit</button><button class="btn secondary" data-a="code">Share code</button>' : '<button class="btn secondary" data-a="stagev">Stage race version</button><button class="btn secondary" data-a="copy">Copy to my courses</button>'}<button class="btn secondary" data-a="close">Close</button></div>
    <div id="codeBox"></div></div>`;
  m.addEventListener('click', (e) => {
    const a = e.target.dataset?.a;
    if (e.target === m || a === 'close') m.remove();
    if (a === 'choose') { m.remove(); st.trackId = c.id; saveSetup(st); go('setup', { setup: st, step: ui.step + 1 }); }
    if (a === 'edit') { m.remove(); openEditor(JSON.parse(JSON.stringify(myCourses().find((x) => x.id === c.id))), st, { screen: 'setup', step: ui.step }); }
    if (a === 'copy' || a === 'stagev') { m.remove(); const src = packCourses().find((x) => x.id === c.id); openEditor(libraryCopy(src, a === 'stagev'), st, { screen: 'setup', step: ui.step }, a === 'stagev' ? { edMode: 'points' } : {}); }
    if (a === 'code') showCode(myCourses().find((x) => x.id === c.id), m.querySelector('#codeBox'));
  });
  document.body.appendChild(m);
}

// Step 3 (tour): a carousel of stage cards. See each stage, then tick it to include it.
function stepStages(st) {
  const list = gtStages(st);
  if (!list.length) return '<p class="hint">Load your course pack in Settings first: the tour is built from your Grand Tour stage cards.</p>';
  const n = pickN(st);
  const real = st.mode === 'real';
  if (!st.tourPick || !st.tourPick.every((id) => list.some((c) => c.id === id))) st.tourPick = real ? realDefaultPick(st, list) : autoPick(list, n);
  const tag = (x) => [x.tt === 'ttt' ? 'Team time trial' : x.tt === 'itt' ? 'Time trial' : '', x.extended ? 'Extended' : '', x.summit ? 'Summit finish' : ''].filter(Boolean).join(' · ');
  return `${real ? `<p class="hint">Tick the ${n} stage${n === 1 ? '' : 's'} you still have to ride (stages ${realState(st).played + 1} to ${realState(st).total}). They are ridden in the order you tick them.</p>` : `<div class="lenrow"><span>Stages</span><div class="chips">${TOUR_LENGTHS.map((k) => `<button class="chip ${n === k ? 'sel' : ''}" data-tlen="${k}">${k}</button>`).join('')}</div></div>
    <p class="hint">Stages are ridden in the order you tick them. Untick a stage to take it out; the rest move up.</p>`}
    <div class="row"><button class="mini" id="tpAuto">${real ? 'Last stages in the pack' : 'Pick for me'}</button><button class="mini" id="tpClear">Clear</button></div>
    <div class="carwrap"><button class="carnav" data-dir="-1" aria-label="Previous stage">‹</button>
    <div class="carousel" id="car">${list.map((c, k) => { const x = courseFacts(c); const on = pickOrder(st, c.id); return `<div class="scard ${on ? 'on' : ''}" data-k="${k}" data-id="${esc(c.id)}">
      <div class="shead"><b>${esc(stageLabel(c))}</b><small>${k + 1} of ${list.length}</small></div>
      <div class="smap" data-map="${k}"></div>
      <div class="profile">${elevationStrip(x.track, [], { width: 300, height: 40 })}</div>
      <div class="facts"><div><b>${x.squares}</b>squares</div><div><b>${x.sprint}</b>sprint</div><div><b>${x.mountain}</b>mountain</div></div>
      <p class="stag">${esc(tag(x) || x.words.join(' · '))}</p>
      <button class="incl" data-inc="${esc(c.id)}"><i>${on || ''}</i><span>${on ? `Tour stage ${on}` : 'Include this stage'}</span></button></div>`; }).join('')}</div>
    <button class="carnav" data-dir="1" aria-label="Next stage">›</button></div>
    <div class="dots" id="dots">${list.map((c, k) => `<button class="${pickOrder(st, c.id) ? 'in' : ''}" data-dot="${k}" aria-label="Stage ${esc(c.stage ?? k + 1)}"></button>`).join('')}</div>`;
}
function tourTotals(st, list) {
  const picked = pickedStages(st, list);
  const t = picked.reduce((a, c) => { const x = courseFacts(c); a.sq += x.squares; a.sp += x.sprint; a.mt += x.mountain; a.sum += x.summit ? 1 : 0; a.ext += x.extended ? 1 : 0; a.tt += x.tt ? 1 : 0; return a; }, { sq: 0, sp: 0, mt: 0, sum: 0, ext: 0, tt: 0 });
  return { picked, ...t };
}
function bindStages(st) {
  const list = gtStages(st);
  if (!list.length) { setNext(false); return; }
  const car = document.getElementById('car');
  const n = () => pickN(st);
  const bar = () => {
    const t = tourTotals(st, list);
    const probs = tourPickProblems(st, list);
    const ttt = st.mode === 'real' ? -1 : t.picked.findIndex((c) => c.tt === 'ttt'); // a TTT picked after another stage
    document.getElementById('tourBar').innerHTML = `<div class="tourbar"><div><b>${t.picked.length}/${n()}</b>stages</div><div><b>${t.sq}</b>squares</div><div><b>${t.sp} · ${t.mt}</b>sprint · mtn</div></div>${t.picked.length ? `<p class="hint center">Riding order: ${t.picked.map((c) => esc(c.mine ? '★' + (c.stage ?? c.name) : c.stage ?? c.name)).join(', ')}</p>` : ''}${probs.length ? `<p class="warn center">${probs.map(esc).join(' ')}</p>` : ''}${ttt > 0 ? '<p class="hint center">Team time trials usually open a tour. <button class="mini" id="tttFirst">Ride it first</button></p>' : ''}`;
    const tb = document.getElementById('tttFirst');
    if (tb) tb.onclick = () => { const id = t.picked[ttt].id; st.tourPick = [id, ...st.tourPick.filter((x) => x !== id)]; paint(); bar(); saveSetup(st); };
    setNext(!probs.length);
  };
  // Every card shows its place in the riding order, so unticking one renumbers the rest.
  const paint = () => car.querySelectorAll('.scard').forEach((card) => {
    const on = pickOrder(st, card.dataset.id);
    card.classList.toggle('on', !!on);
    card.querySelector('.incl i').textContent = on || '';
    card.querySelector('.incl span').textContent = on ? `Tour stage ${on}` : 'Include this stage';
    document.querySelector(`[data-dot="${card.dataset.k}"]`).classList.toggle('in', !!on);
  });
  car.querySelectorAll('[data-inc]').forEach((el) => el.addEventListener('click', () => {
    const c = list.find((x) => x.id === el.dataset.inc); if (!c) return;
    st.tourPick = st.tourPick.includes(c.id) ? st.tourPick.filter((id) => id !== c.id) : [...st.tourPick, c.id];
    paint(); bar(); saveSetup(st);
  }));
  // draw each stage's route only when its card comes into view
  const drawMap = (el) => { if (el.dataset.done) return; el.dataset.done = '1'; const w = el.clientWidth || 280, h = el.clientHeight || 180; el.innerHTML = courseMap(list[+el.dataset.map], w, h); };
  const io = new IntersectionObserver((ents) => ents.forEach((e) => {
    if (!e.isIntersecting) return;
    const k = +e.target.dataset.k;
    ui.carIdx = e.intersectionRatio > 0.6 ? k : ui.carIdx;
    for (const j of [k - 1, k, k + 1]) { const m = car.querySelector(`[data-map="${j}"]`); if (m) drawMap(m); }
    document.querySelectorAll('[data-dot]').forEach((d) => d.classList.toggle('cur', +d.dataset.dot === ui.carIdx));
  }), { root: car, threshold: [0.1, 0.65] });
  car.querySelectorAll('.scard').forEach((el) => io.observe(el));
  const goCard = (k, smooth = true) => { const el = car.querySelector(`.scard[data-k="${Math.max(0, Math.min(list.length - 1, k))}"]`); if (el) car.scrollTo({ left: el.offsetLeft - car.offsetLeft - (car.clientWidth - el.clientWidth) / 2, behavior: smooth ? 'smooth' : 'auto' }); };
  app.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => goCard((ui.carIdx || 0) + +b.dataset.dir)));
  app.querySelectorAll('[data-dot]').forEach((b) => b.addEventListener('click', () => goCard(+b.dataset.dot)));
  car.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); goCard((ui.carIdx || 0) + (e.key === 'ArrowLeft' ? -1 : 1)); } });
  car.tabIndex = 0;
  app.querySelectorAll('[data-tlen]').forEach((el) => el.addEventListener('click', () => { st.tourLen = TOUR_LENGTHS.find((n) => n === +el.dataset.tlen) || 5; st.tourPick = autoPick(list, st.tourLen); saveSetup(st); renderSetup(); }));
  document.getElementById('tpAuto').onclick = () => { st.tourPick = st.mode === 'real' ? realDefaultPick(st, list) : autoPick(list, n()); saveSetup(st); renderSetup(); };
  document.getElementById('tpClear').onclick = () => { st.tourPick = []; saveSetup(st); renderSetup(); };
  goCard(ui.carIdx || 0, false);
  bar();
}

// Step 4: modifiers
const SCORE_ROWS = [['podium', 'Stage podium (1st, 2nd, 3rd…)'], ['rest', 'Rest day: each classification leader'], ['gc', 'End: overall time (yellow)'], ['team', 'End: best team time'], ['sprint', 'End: sprint classification (green)'], ['mountain', 'End: mountain classification (polka dot)']];
function stepOptions(st) {
  const sc = E.cleanScoring(st.scoring);
  const cur = !isTour(st) && chosenCourse(st);
  return `${cur ? `<div class="chosen">Racing <b>${esc(cur.name)}</b> · ${st.players.map((p) => esc(p.name)).join(', ')}${st.peloton ? ' + Peloton' : ''}${st.powerhouse ? ' + Powerhouse' : ''}</div>` : ''}
  <div class="panel"><h2>Weather</h2>
    <label class="toggle"><input type="checkbox" id="wx" ${st.weather ? 'checked' : ''}><span>Weather sections<small>Off by default. Adds random weather, explained in the map key:<br>⏩ Tailwind: draw 5 cards · ⏪ Headwind: draw 3 cards<br>${WIND_SVG} Crosswind: no slipstream · 💧 Wet road: crash if blocked</small></span></label></div>
  ${st.mode === 'real' ? '' : `<div class="panel"><h2>Handicap</h2>
    <label class="field">Starting fatigue cards per team: <b id="sfv">${clampInt(st.startFatigue, 0, 6, 0)}</b>
      <input type="range" min="0" max="6" value="${clampInt(st.startFatigue, 0, 6, 0)}" id="sf" style="width:100%"></label></div>`}
  ${isTour(st) ? `<div class="panel"><h2>Start order for each stage</h2>
      <label class="toggle"><input type="radio" name="sorder" value="tp" ${st.startOrder !== 'gc' ? 'checked' : ''}><span>Fewest tour points first<small>Teams take turns placing their riders, starting with the team on the fewest tour points.</small></span></label>
      <label class="toggle"><input type="radio" name="sorder" value="gc" ${st.startOrder === 'gc' ? 'checked' : ''}><span>Reverse overall time<small>The game lines everyone up: the rider furthest behind on the front square's right-hand lane, down to the yellow jersey at the back on the left.</small></span></label>
      <p class="hint">Stage 1 and time trials always start the usual way.</p></div>
    ${st.mode === 'real' ? '<p class="hint">Use the same tour points you have been playing with: the end-of-tour bonuses are added after the last stage.</p>' : ''}<div class="panel"><h2>Tour points</h2>
      <p class="hint">Points for each place, separated by commas (e.g. 3,2,1). Use 0 to switch a category off.</p>
      ${SCORE_ROWS.map(([k, label]) => `<label class="field">${label}<input type="text" inputmode="numeric" data-score="${k}" value="${esc(k === 'rest' ? sc.rest : sc[k].join(','))}"></label>`).join('')}
      <button class="mini" id="scoreReset">Back to the standard points</button></div>` : ''}`;
}
function bindOptions(st) {
  document.getElementById('wx').onchange = (e) => { st.weather = e.target.checked; };
  app.querySelectorAll('[name="sorder"]').forEach((el) => el.addEventListener('change', () => { st.startOrder = el.value === 'gc' ? 'gc' : 'tp'; saveSetup(st); }));
  const sf = document.getElementById('sf');
  if (sf) sf.oninput = (e) => { st.startFatigue = +e.target.value; document.getElementById('sfv').textContent = e.target.value; };
  app.querySelectorAll('[data-score]').forEach((el) => el.addEventListener('change', () => {
    const k = el.dataset.score;
    const vals = el.value.split(/[,\s]+/).filter(Boolean).map(Number);
    st.scoring = E.cleanScoring({ ...E.cleanScoring(st.scoring), [k]: k === 'rest' ? vals[0] : vals });
    el.value = k === 'rest' ? st.scoring.rest : st.scoring[k].join(',');
  }));
  const r = document.getElementById('scoreReset'); if (r) r.onclick = () => { st.scoring = null; renderSetup(); };
  if (!isTour(st)) setNext(!!chosenCourse(st));
}

// Step 5 (tour): summary of the whole tour before the start
function stepSummary(st) {
  const list = gtStages(st);
  const n = tourLen(st);
  const t = tourTotals(st, list);
  const restAt = E.restDayAfter(t.picked.length || n);
  const restOn = n > 7 || (n === 7 && st.tourRest);
  const probs = tourPickProblems(st, list);
  return `<div class="stagegrid">${list.map((c, k) => { const x = courseFacts(c); const on = pickOrder(st, c.id); return `<button class="stagepick ${on ? 'sel' : ''}" data-goto="${k}">${on ? `<em class="ord" aria-label="tour stage ${on}">${on}</em>` : ''}<b>${c.mine ? '★' + esc(c.stage ?? '') : esc(c.stage ?? c.name)}</b><small>${x.squares} sq${x.tt ? `<br>${x.tt.toUpperCase()}` : x.summit ? '<br>▲ finish' : ''}</small></button>`; }).join('')}</div>
    <p class="hint">Dark stages are in your tour; the gold number is the order they are ridden in. Tap any stage to go back to its card.</p>
    ${probs.length ? `<p class="warn">${probs.map(esc).join('<br>')}</p>` : ''}
    <div class="box tourtot"><table class="sheet-t"><tbody>
      <tr><td>Stages, in riding order</td><td class="num">${t.picked.length}${t.picked.length ? ` (${t.picked.map((c) => esc(c.mine ? c.name : c.stage ?? c.name)).join(', ')})` : ''}</td></tr>
      <tr><td>Total distance</td><td class="num">${t.sq} squares</td></tr>
      <tr><td>Sprint points on offer</td><td class="num">${t.sp}</td></tr>
      <tr><td>Mountain points on offer</td><td class="num">${t.mt}</td></tr>
      <tr><td>Summit finishes</td><td class="num">${t.sum}</td></tr>
      <tr><td>Extended stages</td><td class="num">${t.ext}</td></tr>
      <tr><td>Time trials</td><td class="num">${t.tt}</td></tr>
      <tr><td>Rest day</td><td class="num">${restOn && t.picked.length > restAt + 1 ? `after stage ${restAt + 1} of ${t.picked.length}` : 'none'}</td></tr>
      <tr><td>Weather</td><td class="num">${st.weather ? 'on' : 'off'}</td></tr>
      <tr><td>Start order</td><td class="num">${st.startOrder === 'gc' ? 'reverse overall time' : 'fewest tour points first'}</td></tr>
      <tr><td>Teams</td><td class="num">${st.players.map((p) => esc(p.name)).join(', ')}${st.peloton ? ', Peloton' : ''}${st.powerhouse ? ', Powerhouse' : ''}</td></tr>
    </tbody></table></div>
    ${n < 7 ? '<p class="hint">No rest day on tours shorter than 7 stages.</p>' : n === 7 ? `<label class="toggle"><input type="checkbox" id="trest" ${st.tourRest ? 'checked' : ''}><span>Rest day after stage ${restAt + 1}<small>Classification leaders earn tour points; everyone else sheds extra fatigue.</small></span></label>` : `<p class="hint"><b>Rest day after stage ${restAt + 1}</b> (compulsory on tours longer than 7 stages).</p>`}`;
}
function bindSummary(st) {
  const list = gtStages(st);
  setNext(!tourPickProblems(st, list).length);
  const tr = document.getElementById('trest');
  if (tr) tr.onchange = (e) => { st.tourRest = e.target.checked; saveSetup(st); renderSetup(); };
  app.querySelectorAll('[data-goto]').forEach((el) => el.addEventListener('click', () => go('setup', { setup: st, step: stepsFor(st).indexOf('stages'), carIdx: +el.dataset.goto })));
}

// ---------- Continue a real-life tour ----------
const clampInt = (v, lo, hi, def) => (Number.isFinite(+v) && v !== '' && v != null ? Math.max(lo, Math.min(hi, Math.floor(+v))) : def);
function realState(st) {
  const r = (st.real && typeof st.real === 'object' ? st.real : (st.real = {}));
  r.total = clampInt(r.total, 2, 21, 21);
  r.played = clampInt(r.played, 1, r.total - 1, 1);
  const defRest = r.total > 7 ? E.restDayAfter(r.total) + 1 : 0;
  r.rest = clampInt(r.rest, 0, r.total - 1, defRest);
  for (const k of ['tp', 'riders', 'fatigue']) if (!r[k] || typeof r[k] !== 'object') r[k] = {};
  return r;
}
// Default stages still to ride: the pack's stages after the ones already played, spread out if there are more.
function realDefaultPick(st, list) {
  const r = realState(st);
  const after = list.filter((c) => (c.stage ?? 0) > r.played);
  return autoPick(after.length >= r.total - r.played ? after : list, r.total - r.played);
}
function buildRealTour(st, rng) {
  const r = realState(st);
  const stages = pickedStages(st, gtStages(st));
  const restAfter = r.rest > r.played ? [r.rest - 1] : [];
  return E.resumeTour({ players: st.players, peloton: st.peloton, powerhouse: st.powerhouse, weather: st.weather, stages, restAfter, scoring: E.cleanScoring(st.scoring), startOrder: st.startOrder === 'gc' ? 'gc' : 'tp' },
    { played: r.played, teams: r.tp, riders: r.riders, fatigue: r.fatigue }, rng);
}
// Known team and rider ids for this line-up: values read back from the page are matched against these.
const knownTeam = (st, v) => E.tourTeams(st).map((t) => t.id).find((id) => id === v);
const knownRider = (st, v) => E.tourTeams(st).flatMap((t) => [`${t.id}-R`, `${t.id}-S`]).find((id) => id === v);
const stepper = (key, val, lo, hi, label) => `<div class="stepper" data-stepper="${key}"><button class="mini" data-d="-1" ${val <= lo ? 'disabled' : ''} aria-label="Fewer ${label}">−</button><b>${val}</b><button class="mini" data-d="1" ${val >= hi ? 'disabled' : ''} aria-label="More ${label}">+</button></div>`;
function bindSteppers(onChange) {
  app.querySelectorAll('[data-stepper]').forEach((el) => el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => onChange(el.dataset.stepper, b.dataset.d === '1' ? 1 : -1))));
}

// Real-life tour, step 3: how long the tour is and how far you have got
function stepProgress(st) {
  const r = realState(st);
  const restOpts = Array.from({ length: r.total - 1 }, (_, k) => k + 1);
  return `<div class="panel"><h2>Your tour</h2>
      <div class="srow"><span>Stages in the whole tour</span>${stepper('total', r.total, 2, 21, 'stages')}</div>
      <div class="chips">${TOUR_LENGTHS.map((k) => `<button class="chip ${r.total === k ? 'sel' : ''}" data-total="${k}">${k}</button>`).join('')}</div>
      <div class="srow"><span>Stages already ridden on the table</span>${stepper('played', r.played, 1, r.total - 1, 'stages ridden')}</div>
      <p class="bigline">Next up: <b>stage ${r.played + 1} of ${r.total}</b> · ${r.total - r.played} to ride here</p></div>
    <div class="panel"><h2>Rest day</h2>
      <label class="field">The rest day comes after stage
        <select id="realRest"><option value="0" ${r.rest ? '' : 'selected'}>No rest day</option>${restOpts.map((k) => `<option value="${k}" ${r.rest === k ? 'selected' : ''}>${k}${k <= r.played ? ' (already had it)' : ''}</option>`).join('')}</select></label>
      <p class="hint">${r.rest && r.rest <= r.played ? 'You have already had the rest day, so its points and fatigue are in the numbers you enter next.' : r.rest ? `On the rest day after stage ${r.rest} the classification leaders earn tour points and everyone else sheds extra fatigue.` : 'No rest day still to come.'}</p></div>`;
}
function bindProgress(st) {
  const r = realState(st);
  const changed = () => { realState(st); st.tourPick = realDefaultPick(st, gtStages(st)); ui.carIdx = 0; saveSetup(st); renderSetup(); };
  bindSteppers((k, d) => { if (k !== 'total' && k !== 'played') return; if (k === 'total') { r.total += d; r.rest = undefined; } else r.played += d; changed(); });
  app.querySelectorAll('[data-total]').forEach((el) => el.addEventListener('click', () => { r.total = TOUR_LENGTHS.find((n) => n === +el.dataset.total) || 21; r.rest = undefined; changed(); }));
  document.getElementById('realRest').onchange = (e) => { r.rest = Array.from({ length: r.total }, (_, k) => k).find((k) => k === +e.target.value) ?? 0; saveSetup(st); renderSetup(); };
}

// Real-life tour, step 5: tour points, times and points after the last stage ridden
function stepScores(st) {
  const r = realState(st);
  const teams = E.tourTeams(st);
  const rider = (t, type) => {
    const id = `${t.id}-${type}`;
    const x = r.riders[id] || {};
    const time = clampInt(x.time, 0, 99 * 3600, 0);
    const num = (f, v, label, extra = '') => `<input type="number" inputmode="numeric" min="0" ${extra} data-sc="${id}:${f}" value="${v}" aria-label="${esc(t.name)} ${RIDER_NAME[type]} ${label}">`;
    return `<div class="scrow"><span>${RIDER_NAME[type]}</span><span class="tm">${num('min', Math.floor(time / 60), 'minutes')}<i>:</i>${num('sec', String(time % 60).padStart(2, '0'), 'seconds', 'max="59"')}</span>${num('sprint', clampInt(x.sprint, 0, 999, 0), 'sprint points')}${num('mountain', clampInt(x.mountain, 0, 999, 0), 'mountain points')}</div>`;
  };
  return `<p class="hint">Copy these from your score sheet after stage ${r.played}. For times you can enter each rider's total time, or the gap behind the leader (leader 0:00): only the differences count.</p>
    ${teams.map((t) => `<div class="panel"><h2><span class="dot" style="background:${colorHex(t.color)}"></span>${esc(t.name)}</h2>
      <label class="srow"><span>Tour points so far</span><input type="number" inputmode="numeric" min="0" data-tp="${t.id}" value="${clampInt(r.tp[t.id], 0, 999, 0)}" aria-label="${esc(t.name)} tour points"></label>
      <div class="scrow head"><span></span><span class="tm">Time (min:sec)</span><span>Sprint</span><span>Mtn</span></div>
      ${rider(t, 'R')}${rider(t, 'S')}</div>`).join('')}
    <div class="box" id="jerseyPreview"></div>`;
}
function bindScores(st) {
  const r = realState(st);
  const preview = () => {
    const tr = buildRealTour(st, () => 0.5);
    const name = (id) => { const t = tr.teams[id.replace(/-[RS]$/, '')]; return `<span class="dot" style="background:${colorHex(t.color)}"></span>${esc(t.name.replace(' (bot)', ''))} ${RIDER_NAME[id.slice(-1)]}`; };
    document.getElementById('jerseyPreview').innerHTML = `<b>Jerseys from these numbers</b>${Object.entries(tr.jerseys).map(([id, j]) => `<div>${jerseyIcon(j)} ${JERSEY_NAME[j]}: ${name(id)}</div>`).join('')}`;
  };
  app.querySelectorAll('[data-sc]').forEach((el) => el.addEventListener('input', () => {
    const [rid, fld] = el.dataset.sc.split(':');
    const id = knownRider(st, rid); const f = ['min', 'sec', 'sprint', 'mountain'].find((k) => k === fld);
    if (!id || !f) return;
    const x = (r.riders[id] ||= {});
    const v = clampInt(el.value, 0, f === 'sec' ? 59 : 999, 0);
    if (f === 'min' || f === 'sec') { const t = clampInt(x.time, 0, 99 * 3600, 0); x.time = f === 'min' ? v * 60 + (t % 60) : Math.floor(t / 60) * 60 + v; }
    else x[f] = v;
    saveSetup(st); preview();
  }));
  app.querySelectorAll('[data-tp]').forEach((el) => el.addEventListener('input', () => { const id = knownTeam(st, el.dataset.tp); if (id) { r.tp[id] = clampInt(el.value, 0, 999, 0); saveSetup(st); } }));
  preview();
}

// Real-life tour, step 6: tired cards each human rider carries into the next stage
function stepDecks(st) {
  const r = realState(st);
  const bots = E.tourTeams(st).filter((t) => t.kind !== 'human');
  return `<p class="hint">Count the tired cards in each rider's deck after the clean-up at the end of stage ${r.played}${r.rest && r.rest === r.played ? ' and the rest day' : ''}. The rest of each deck is rebuilt from the rider's specialist cards.</p>
    ${E.tourTeams(st).filter((t) => t.kind === 'human').map((t, i) => `<div class="panel"><h2><span class="dot" style="background:${colorHex(t.color)}"></span>${esc(t.name)}</h2>
      ${['R', 'S'].map((type) => { const id = `${t.id}-${type}`; const n = clampInt(r.fatigue[id], 0, 60, 0); const a = E.ARCHETYPES[type].find((x) => x.id === (st.players[i].arch || {})[type]) || E.ARCHETYPES[type][0]; const deck = E.buildDeck(type, a.id).length;
        return `<div class="srow"><span><b>${RIDER_NAME[type]}</b><small>${esc(a.name)} · ${deck} energy + ${n} tired</small></span>${stepper(id, n, 0, 60, 'tired cards')}</div>`; }).join('')}</div>`).join('')}
    ${bots.length ? `<p class="hint">${bots.map((t) => esc(t.name.replace(' (bot)', ''))).join(' and ')} ${bots.length > 1 ? 'never tire, so there is nothing to count for them' : 'never tires, so there is nothing to count for it'}.</p>` : ''}`;
}
function bindDecks(st) {
  const r = realState(st);
  bindSteppers((key, d) => { const id = knownRider(st, key); if (!id) return; r.fatigue[id] = clampInt((r.fatigue[id] || 0) + d, 0, 60, 0); saveSetup(st); renderSetup(); });
}

// Real-life tour, last step: check everything before carrying on
function stepRealSummary(st) {
  const r = realState(st);
  const list = gtStages(st);
  const probs = tourPickProblems(st, list);
  const tr = buildRealTour(st, () => 0.5);
  const gc = E.classification(tr, 'time');
  const lead = gc.length ? tr.riders[gc[0]].time : 0;
  const name = (id) => { const t = tr.teams[id.replace(/-[RS]$/, '')]; return `<span class="dot" style="background:${colorHex(t.color)}"></span>${esc(t.name.replace(' (bot)', ''))} ${RIDER_NAME[id.slice(-1)]}`; };
  const picked = pickedStages(st, list);
  const teams = E.tourRanking(tr);
  return `${probs.length ? `<p class="warn">${probs.map(esc).join('<br>')} Go back to Stages still to ride.</p>` : ''}
    <div class="box tourtot"><table class="sheet-t"><tbody>
      <tr><td>Next stage</td><td class="num">${r.played + 1} of ${r.total}</td></tr>
      <tr><td>Still to ride, in order</td><td class="num">${picked.map((c) => esc(c.stage ?? c.name)).join(', ') || 'none picked'}</td></tr>
      <tr><td>Rest day</td><td class="num">${r.rest ? (r.rest <= r.played ? `after stage ${r.rest} (done)` : `after stage ${r.rest}`) : 'none'}</td></tr>
      <tr><td>Weather</td><td class="num">${st.weather ? 'on' : 'off'}</td></tr>
    </tbody></table></div>
    <h3 class="ptitle">Tour points</h3>
    <table class="sheet-t"><tbody>${teams.map((tid) => `<tr><td><span class="dot" style="background:${colorHex(tr.teams[tid].color)}"></span>${esc(tr.teams[tid].name)}</td><td class="num"><b>${E.teamTP(tr.teams[tid])}</b></td></tr>`).join('')}</tbody></table>
    <h3 class="ptitle">Overall time</h3>
    <table class="sheet-t"><thead><tr><th>#</th><th>Rider</th><th class="num">Time</th><th class="num">Spr</th><th class="num">Mtn</th></tr></thead><tbody>${gc.map((id, i) => `<tr><td>${i + 1}</td><td>${name(id)} ${jerseyIcon(tr.jerseys[id])}</td><td class="num">${i ? `+${E.formatTime(tr.riders[id].time - lead)}` : E.formatTime(tr.riders[id].time)}</td><td class="num">${tr.riders[id].sprint || '·'}</td><td class="num">${tr.riders[id].mountain || '·'}</td></tr>`).join('')}</tbody></table>
    <h3 class="ptitle">Decks</h3>
    <table class="sheet-t"><tbody>${Object.keys(tr.carry).map((id) => `<tr><td>${name(id)}</td><td class="num">${tr.carry[id].length - tr.carry[id].filter((c) => c === 'F').length} energy + ${tr.carry[id].filter((c) => c === 'F').length} tired</td></tr>`).join('')}</tbody></table>
    <p class="hint">${st.startOrder === 'gc' ? 'Next start grid: reverse overall time, with the yellow jersey at the back.' : 'The team with the fewest tour points places first on the next start grid.'}</p>`;
}
function bindRealSummary(st) {
  setNext(!tourPickProblems(st, gtStages(st)).length);
}

function startRace(st) {
  const prev = loadTour(), prevN = prev?.opts?.stages?.length || 0;
  const was = load();
  if (was && !was.tourMode && was.phase !== 'over' && Array.isArray(was.teams) && !confirm(`You have a race going (${was.track?.name || 'saved race'}, round ${was.round || 1}). Starting a new one replaces it. Carry on?`)) return;
  const going = prev && !prev.done && prev.idx < prevN;
  if (st.mode === 'real' || st.mode === 'tour') {
    if (going && !confirm(`You have a Grand Tour going (stage ${prev.idx + 1} of ${prevN}). Starting a new one replaces it. Carry on?`)) return;
  } else {
    const cur = load();
    if (going && cur && cur.tourMode && cur.phase !== 'over' && !confirm('This race replaces the Grand Tour stage you are halfway through. The tour stays saved, but that stage will start again. Carry on?')) return;
  }
  if (st.mode === 'real') {
    if (tourPickProblems(st, gtStages(st)).length) { renderSetup(); return; }
    tour = buildRealTour(st);
    g = E.startStage(tour);
    netAssign();
    saveTour();
  } else if (st.mode === 'tour') {
    const list = gtStages(st);
    if (tourPickProblems(st, list).length) { renderSetup(); return; }
    const stages = pickedStages(st, list);
    const n = stages.length;
    const rest = n > 7 || (n === 7 && st.tourRest);
    tour = E.newTour({ players: st.players, peloton: st.peloton, powerhouse: st.powerhouse, weather: st.weather, startFatigue: st.startFatigue, stages, restAfter: rest ? [E.restDayAfter(n)] : [], scoring: E.cleanScoring(st.scoring), startOrder: st.startOrder === 'gc' ? 'gc' : 'tp' });
    g = E.startStage(tour);
    netAssign();
    saveTour();
  } else {
    // Keep any Grand Tour save: the home screen offers it again after this race.
    tour = null;
    const course = chosenCourse(st) || packCourses()[0] || myCourses()[0];
    g = E.newGame(course ? { ...st, course } : st);
    netAssign();
  }
  save();
  go('game');
}

// ---------------- Course workshop ----------------
function renderCourses() {
  const st = ui.setup || loadSetup();
  ui.setup = st;
  const mine = myCourses();
  app.innerHTML = `${backHeader('Course workshop')}
  <div class="panel"><h2>My courses</h2>
    ${mine.length ? mine.map((c) => { const f = courseFacts(c); return `<div class="crow static"><span class="ct"><b>${esc(c.name)}</b><small>${c.stageRace ? `★ stage race${Number.isInteger(c.slot) ? ` (stage ${c.slot})` : ''} · ` : ''}${f.squares} squares · ${esc(f.words.join(' · '))}</small></span><span class="cmini">${f.mini}</span></div>
      <div class="row crowtools"><button class="mini" data-edit="${esc(c.id)}">Edit</button><button class="mini" data-code="${esc(c.id)}">Share code</button></div>`; }).join('') : '<p class="hint">None yet. Make one below, or copy a pack course from New race › Choose a course.</p>'}
    <div id="codeBox"></div></div>
  <div class="panel"><h2>Random course</h2>
    <div class="chips">${['flat', 'hilly', 'mountain', 'cobbled'].map((k) => `<button class="chip ${(ui.genStyle || 'hilly') === k ? 'sel' : ''}" data-gen="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
    <label class="toggle"><input type="checkbox" id="gsum" ${ui.genSummit ? 'checked' : ''}><span>Summit finish</span></label>
    <label class="toggle"><input type="checkbox" id="gext" ${ui.genExt ? 'checked' : ''}><span>Extended stage<small>Longer, with a feed zone and a refresh point.</small></span></label>
    <label class="toggle"><input type="checkbox" id="ggt" ${ui.genGT !== false ? 'checked' : ''}><span>Grand Tour stage<small>Wide v/V finish and may use the roundabouts and sharp corners. Off: a single race with the u/U finish.</small></span></label>
    <p class="hint">Built from your tile box: each tile once, white or black side, turning the way the real tiles do.</p>
    <button class="btn" id="genBtn">Generate a random course</button></div>
  <div class="panel"><h2>Build your own</h2>
    <button class="btn secondary" id="libBtn">Start from a course in the library</button>
    <button class="btn secondary" id="tileBtn">Type tile codes from a stage card</button>
    <div class="row"><button class="btn secondary" id="blankBtn">Start from a flat course</button><button class="btn secondary" id="pasteBtn">Paste a code</button></div>
    <div id="pasteBox"></div></div>`;
  bindMenu();
  const ret = ui.ret;
  document.getElementById('backBtn').onclick = () => (ret ? go(ret.screen, { setup: st, step: ret.step }) : go('home'));
  const here = { screen: 'courses', ret };
  app.querySelectorAll('[data-edit]').forEach((el) => el.addEventListener('click', () => openEditor(JSON.parse(JSON.stringify(myCourses().find((c) => c.id === el.dataset.edit))), st, here)));
  app.querySelectorAll('[data-code]').forEach((el) => el.addEventListener('click', () => showCode(myCourses().find((c) => c.id === el.dataset.code), document.getElementById('codeBox'))));
  app.querySelectorAll('[data-gen]').forEach((el) => el.addEventListener('click', () => { ui.genStyle = el.dataset.gen; app.querySelectorAll('[data-gen]').forEach((x) => x.classList.toggle('sel', x === el)); }));
  bindCourseTools(st, here);
}

function bindCourseTools(st, ret) {
  document.getElementById('gsum').onchange = (e) => { ui.genSummit = e.target.checked; };
  document.getElementById('gext').onchange = (e) => { ui.genExt = e.target.checked; };
  document.getElementById('ggt').onchange = (e) => { ui.genGT = e.target.checked; };
  const open = (course) => openEditor(course, st, ret);
  document.getElementById('genBtn').onclick = () => open({ ...E.generateTileCourse({ style: ui.genStyle || 'hilly', summit: !!ui.genSummit, extended: !!ui.genExt, gt: ui.genGT !== false }), isNew: true });
  document.getElementById('blankBtn').onclick = () => open({ id: `c-${Date.now().toString(36)}`, name: 'My course', blurb: 'Custom course.', tiles: E.parseTileCodes('a b c v'), isNew: true });
  document.getElementById('libBtn').onclick = () => {
    const box = document.getElementById('pasteBox');
    const groups = [['single', 'Single races'], ['fan', 'Fan-made'], ['gt', 'Grand Tour stages'], ['mine', 'My courses']];
    const list = [...packCourses().map((c) => ({ ...c, grp: c.group })), ...myCourses().map((c) => ({ ...c, grp: 'mine' }))];
    box.innerHTML = list.length ? `<p class="hint">Pick a course to make a stage race version of it. You get a copy to change (points, finish tile, stage number); the original stays as it is.</p>
      ${groups.filter(([k]) => list.some((c) => c.grp === k)).map(([k, t]) => `<h3>${t}</h3><div class="clist">${list.filter((c) => c.grp === k).map((c) => { const f = courseFacts(c); return `<button class="crow" data-lib="${esc(c.id)}"><span class="ct"><b>${esc(c.name)}</b><small>${f.squares} squares · ${esc(f.words.join(' · '))}</small></span><span class="cmini">${f.mini}</span></button>`; }).join('')}</div>`).join('')}`
      : '<p class="hint">The library is empty. Load your course pack in Settings first.</p>';
    box.querySelectorAll('[data-lib]').forEach((el) => el.addEventListener('click', () => {
      const src = list.find((c) => c.id === el.dataset.lib);
      if (src) openEditor(libraryCopy(src, true), st, ret, { edMode: 'points' });
    }));
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  document.getElementById('tileBtn').onclick = () => {
    const box = document.getElementById('pasteBox');
    box.innerHTML = `<p class="hint">Type the tiles in order from the card's setup line. Letters as printed (lower case = white box, capitals = black box). For a black-box number add a star: 9*. Spaces are optional, e.g. <b>a b E k 9* … u</b></p>
      <input type="text" id="tcName" placeholder="Name, e.g. Stage 19" maxlength="30" style="margin-bottom:6px">
      <textarea id="pasteIn" rows="2" placeholder="a b E k 9* … u" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea><div class="hint" id="pasteErr"></div><button class="btn" id="pasteGo">Build course</button>`;
    document.getElementById('pasteGo').onclick = () => {
      try { const tiles = E.parseTileCodes(document.getElementById('pasteIn').value); open({ id: `c-${Date.now().toString(36)}`, name: document.getElementById('tcName').value.trim() || 'Tile-code course', blurb: 'Course from tile codes.', tiles, isNew: true }); }
      catch (err) { document.getElementById('pasteErr').textContent = err.message; }
    };
  };
  document.getElementById('pasteBtn').onclick = () => {
    const box = document.getElementById('pasteBox');
    box.innerHTML = `<textarea id="pasteIn" rows="3" placeholder="FK2:... or FK3:... code"></textarea><div class="hint" id="pasteErr"></div><button class="btn" id="pasteGo">Open course</button>`;
    document.getElementById('pasteGo').onclick = () => {
      try { open({ ...E.courseFromCode(document.getElementById('pasteIn').value), isNew: true }); }
      catch (err) { document.getElementById('pasteErr').textContent = err.message; }
    };
  };
}

function renderPlace() {
  const t = E.team(g, g.placeQueue[0]);
  const left = t.riders.filter((id) => g.riders[id].pos < 0);
  if (!ui.placeRider || !left.includes(ui.placeRider)) ui.placeRider = left[0];
  const drawer = `<div class="ptitle">${tokenHtml(g.riders[left[0]])}${esc(t.name)}: place a rider</div>
    <div class="chips">${left.map((id) => `<button class="chip ${ui.placeRider === id ? 'sel' : ''}" data-r="${id}">${RIDER_NAME[g.riders[id].type]}</button>`).join('')}</div>
    <p class="hint">Tap a highlighted square on the start grid. Riders further forward move first; the right-hand lane goes first on a shared square.</p>`;
  app.innerHTML = stage(header(g.track.name, 'START GRID'), drawer);
  bindMenu();
  const draw = () => drawBoard({
    highlight: E.validStartSquares(g),
    focusPos: 0,
    onSquare: (pos) => { if (netGame()) { const rider = ui.placeRider; ui.placeRider = null; act('place', { rider, pos }); return; } E.placeHuman(g, ui.placeRider, pos); ui.placeRider = null; save(); render(); },
  });
  bindStage(draw);
  app.querySelectorAll('[data-r]').forEach((el) => el.addEventListener('click', () => { ui.placeRider = el.dataset.r; renderPlace(); }));
  draw();
}

function cover(inner) {
  return `<div class="cover">${inner}</div>`;
}
function bigRider(color, size = 90) {
  return `<svg viewBox="-45 -92 90 96" width="${size * 1.6}" aria-hidden="true">${cyclist(0, 0, color, { size: 70 })}</svg>`;
}

function renderHandoff(refresh = false) {
  const t = E.humanTeams(g)[refresh ? g.refreshIdx : g.energyIdx];
  const solo = E.humanTeams(g).length === 1;
  app.innerHTML = cover(`<button class="menubtn light" id="menuBtn" aria-label="Menu"><i></i></button>
    <div class="cover-sub">${esc(g.track.name)} · ROUND ${g.round}</div>
    ${bigRider(colorHex(t.color))}
    <div class="cover-sub">${solo ? 'YOUR TURN' : 'PASS THE PHONE TO'}</div>
    <div class="cover-name">${esc(t.name)}</div>
    <p>${refresh ? '<b>Refresh!</b> Take back some of the cards you have played.' : solo ? '' : 'Everyone else, look away while they choose.'}</p>
    <button class="btn" id="open">I'm ${esc(t.name)}, show my cards</button>`);
  bindMenu();
  document.getElementById('open').onclick = () => { ui.handOpen = true; ui.activeRider = null; ui.sel = null; ui.picks = null; render(); };
}

function deckInfo(r) {
  const all = [...r.deck, ...r.recycle, ...(r.hand || [])];
  const fat = all.filter((c) => c === 'F').length;
  return `Deck ${r.deck.length} · Recycled ${r.recycle.length} · Tired ${fat}`;
}

const powerTags = (c) => E.cardPowers(c).map((p) => (p === 'U' ? `▲${E.cardValue(c)}` : E.POWERS[p].short)).join('<br>');
// Card picture for a rider: her team and type, in a scene that matches the square she is on.
function artScene(r) {
  const q = g.track.squares[Math.max(0, r.pos)];
  if (!q) return 'flat';
  if (q.w === 'wet') return 'rain';
  if (q.t === 'up') return 'climb';
  if (q.t === 'down') return 'descent';
  if (q.t === 'cobble') return 'cobbles';
  if (q.w) return 'wind';
  return 'flat';
}
function artFor(r, card) {
  if (!r) return null;
  const col = E.team(g, r.team).color;
  if (card === 'F') return ART[`${col}-${r.type}-tired`] || null; // tired cards: the exhausted picture, or plain
  const sc = artScene(r);
  return ART[`${col}-${r.type}-${sc}`] || ART[`${col}-${r.type}-flat`] || null;
}
const ecard = (c, attrs = '', sel = false, small = false, art = null) => { const pw = E.cardPowers(c); return `<button class="ecard ${c === 'F' ? 'f' : ''} ${pw.length ? 'pw' : ''} ${sel ? 'sel' : ''} ${small ? 'sm' : ''} ${art ? 'art' : ''}" ${art ? `style="background-image:url('${art}')"` : ''} ${attrs} ${pw.length ? `title="${esc(pw.map((p) => E.POWERS[p].label).join('. '))}"` : ''}><span>${E.cardValue(c)}</span>${c === 'F' ? '<small>tired</small>' : pw.length ? `<small>${powerTags(c)}</small>` : ''}</button>`; };

function renderEnergy() {
  const t = netGame() && !g.tt ? netEnergyTeam() : E.humanTeams(g)[g.energyIdx];
  const rs = E.activeRiders(g, t);
  const pending = rs.find((r) => r.hand);
  if (pending) ui.activeRider = pending.id;
  const active = ui.activeRider ? g.riders[ui.activeRider] : null;
  const bothDone = rs.every((r) => r.played != null);
  if (g.tt) ttOnly = t.id;
  let body = '';
  let boardOpts = { focusPos: Math.max(...rs.map((r) => r.pos)) };
  if (bothDone) {
    body = `<div class="ptitle">Cards chosen</div>
      <div class="hand">${rs.map((r) => `<div class="cardcap">${ecard(r.played, 'disabled', false, false, artFor(r, r.played))}<small>${RIDER_NAME[r.type]}</small></div>`).join('')}</div>
      <button class="btn" id="done">${netGame() ? 'Lock in' : 'Lock in and hide'}</button>`;
  } else if (!active || active.played != null || !active.hand) { // online, the hand arrives a moment after the tap
    body = `<div class="ptitle"><span class="long">Choose a rider to draw for</span><span class="short">Pick a rider</span></div>
      <div class="riderpick">${rs.map((r) => `<button class="ridercard ${r.played != null ? 'done' : ''}" data-rider="${r.id}" ${r.played != null ? 'disabled' : ''}>
        <svg viewBox="-15 -15 30 30" width="36" aria-hidden="true">${riderBadge(0, 0, colorHex(t.color), { letter: r.type })}</svg>
        <b>${RIDER_NAME[r.type]}${r.played != null ? ' ✓' : ''}</b><small>${RIDER_DESC[r.type]}<br>${deckInfo(r)}<br>Draws ${E.drawCount(g, r)}${r.crashed ? '<br><b class="bad">Crashed: -2 this round</b>' : ''}</small></button>`).join('')}</div>
      <p class="hint">Draw for one rider, keep one card, then do the other.</p>${g.tt ? ttNotes(t) : ''}`;
  } else {
    const hand = active.hand;
    const sel = ui.sel;
    let preview = 'Tap a card to see where it takes you.';
    let ghost = null;
    if (sel != null) {
      const pm = E.previewMove(g, active, hand[sel]);
      const { v, notes } = pm;
      for (const pw of E.cardPowers(hand[sel])) notes.push(E.POWERS[pw].label.split(':')[0].toLowerCase());
      ghost = { pos: pm.pos, lane: pm.lane };
      const toGo = g.track.finish - pm.pos;
      preview = `Moves ${v}${notes.length ? ` (${notes.join(', ')})` : ''}, ${toGo > 0 ? `${toGo} to the line` : 'over the line!'} if the road is clear`;
    }
    body = `<div class="drow"><span class="ptitle">${RIDER_NAME[active.type]}<span class="long">: keep one</span></span><span class="hint">${deckInfo(active)}</span></div>
      <div class="hand">${hand.map((c, i) => ecard(c, `data-card="${i}"`, sel === i, false, artFor(active, c))).join('')}</div>
      <div class="preview">${preview}</div>
      <button class="btn" id="keep" ${sel == null ? 'disabled' : ''}>Keep this card</button>`;
    boardOpts = { focus: active.id, ghost, focusPos: ghost?.pos ?? active.pos };
  }
  app.innerHTML = stage(header(t.name, `ROUND ${g.round}`), body, { pack: t.id });
  bindMenu();
  const draw = () => drawBoard(boardOpts);
  bindStage(draw, t.id);
  draw();
  app.querySelectorAll('[data-rider]').forEach((el) => el.addEventListener('click', () => {
    ui.activeRider = el.dataset.rider; ui.sel = null;
    if (netGame()) { act('draw', { rider: ui.activeRider }); return; }
    E.drawHand(g, ui.activeRider); save(); render();
  }));
  app.querySelectorAll('[data-card]').forEach((el) => el.addEventListener('click', () => { ui.sel = +el.dataset.card; render(); }));
  const keep = document.getElementById('keep');
  if (keep) keep.onclick = () => { if (netGame()) { const idx = ui.sel; ui.sel = null; ui.activeRider = null; act('choose', { rider: active.id, idx }); return; } E.chooseCard(g, active.id, ui.sel); ui.sel = null; ui.activeRider = null; save(); render(); };
  const done = document.getElementById('done');
  if (done) done.onclick = () => {
    if (netGame()) { act('lock', {}); return; }
    E.finishEnergy(g);
    if (g.tt) { g.splitSeen[t.id] = g.splits.length; save(); const L = g.ttLast; go('reveal', { ev: L.ev, before: L.before, round: L.round, ttTeam: L.team }); return; }
    save(); ui.handOpen = false; render();
  };
}

// Time trials: what this team learns privately at the start of its turn.
function splitHtml(t, sp) {
  const gap = (n) => (n > 0 ? `<b>+${n}</b> ahead` : n < 0 ? `<b>${n}</b> behind` : 'level');
  const rows = E.splitTable(g, sp, t.id);
  const name = (tid) => esc(E.team(g, tid).name);
  const dot = (tid) => `<span class="dot" style="background:${colorHex(E.team(g, tid).color)}"></span>`;
  if (g.tt === 'ttt') return `<div class="box"><b>⏱ Time check ${sp.k}</b> <small class="hint">(gaps in squares to your last rider)</small><table class="sheet-t"><tbody>${rows.sort((a, b) => b.gap - a.gap).map((r) => `<tr><td>${dot(r.team)}${name(r.team)}</td><td class="num">${gap(r.gap)}</td></tr>`).join('')}</tbody></table></div>`;
  const mine = t.riders.map((id) => g.riders[id]);
  return `<div class="box"><b>⏱ Time check ${sp.k}</b> <small class="hint">(gaps in squares)</small><table class="sheet-t"><thead><tr><th></th>${mine.map((r) => `<th class="num">vs your ${RIDER_NAME[r.type]}</th>`).join('')}</tr></thead><tbody>${rows.sort((a, b) => b.gaps[0] - a.gaps[0]).map((r) => `<tr><td>${dot(r.team)}${name(r.team)} ${g.riders[r.rider].type}</td>${r.gaps.map((x) => `<td class="num">${gap(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function ttNotes(t) {
  let out = '';
  const last = g.log.at(-1);
  const fat = last ? last.ev.find((e) => e.type === 'fatigue') : null;
  const mine = fat ? fat.riders.filter((id) => g.riders[id].team === t.id) : [];
  if (mine.length) out += `<div class="box">😮‍💨 ${g.tt === 'itt' ? 'Highest card last round' : 'Open road last round'}: exhaustion card for your ${mine.map((id) => RIDER_NAME[g.riders[id].type]).join(' and ')}.</div>`;
  for (const sp of g.splits.filter((x) => x.k > (g.splitSeen[t.id] || 0))) out += splitHtml(t, sp);
  return out;
}
function renderTTRound() {
  const { ev, round } = ui;
  ttOnly = '-';
  const lines = [];
  for (const e of ev) {
    if (e.type === 'crossed') lines.push(`🏁 ${tokenHtml(g.riders[e.rider])}${esc(riderLabel(g.riders[e.rider]))} finishes in ${E.formatTime(e.time)}`);
    if (e.type === 'split') lines.push(`⏱ <b>Time check ${e.k}</b> reached. Each team sees its gaps at the start of its next turn.`);
    if (e.type === 'fatigue' && e.itt) lines.push('😮‍💨 Exhaustion cards go to the riders who played the highest Rouleur and Sprinter cards. Each team finds out on its next turn.');
  }
  const body = `<div class="ptitle">Round ${round} done</div><div class="log">${lines.map((l) => `<div>${l}</div>`).join('') || '<div>The clock ticks on.</div>'}</div>
    <button class="btn" id="next">${g.phase === 'over' ? (g.tourMode ? 'Stage results' : 'See the results') : 'Next round'}</button>`;
  app.innerHTML = stage(header(g.track.name, `ROUND ${round}`), body);
  bindMenu();
  const draw = () => drawBoard({});
  bindStage(draw);
  draw();
  document.getElementById('next').onclick = () => go('game');
}

function renderRefresh() {
  const t = E.humanTeams(g)[g.refreshIdx];
  const rs = t.riders.map((id) => g.riders[id]);
  if (!ui.picks) ui.picks = Object.fromEntries(rs.map((r) => [r.id, E.bestRefresh(r.used || [], E.refreshLimit(g, r.id))]));
  const total = (r) => ui.picks[r.id].reduce((a, i) => a + E.cardValue(r.used[i]), 0);
  const body = `<div class="ptitle">Take back played cards</div>
    <p class="hint">Up to 24 energy per rider; they're shuffled back into the deck. Most energy is suggested; tap to change.</p>
    ${rs.map((r) => { const lim = E.refreshLimit(g, r.id); return `<div class="box"><b>${RIDER_NAME[r.type]}</b> <span class="hint">${total(r)} / ${lim}${lim > 24 ? ' (first to the refresh point)' : ''}</span>
      <div class="hand left">${(r.used || []).map((c, i) => ecard(c, `data-pick="${r.id}:${i}"`, ui.picks[r.id].includes(i), true)).join('') || '<span class="hint">No cards played yet.</span>'}</div></div>`; }).join('')}
    <div class="hint bad" id="rfErr"></div>
    <button class="btn" id="rfDone">Done, hide my cards</button>`;
  app.innerHTML = stage(header(t.name, 'REFRESH'), body);
  bindMenu();
  const draw = () => drawBoard({ focusPos: g.track.refresh });
  bindStage(draw);
  draw();
  app.querySelectorAll('[data-pick]').forEach((el) => el.addEventListener('click', () => {
    const [id, i] = el.dataset.pick.split(':'); const r = g.riders[id]; const arr = ui.picks[id]; const k = arr.indexOf(+i);
    if (k >= 0) arr.splice(k, 1);
    else if (total(r) + E.cardValue(r.used[+i]) <= E.refreshLimit(g, id)) arr.push(+i);
    else { document.getElementById('rfErr').textContent = 'That would go over the limit. Untick a card first.'; return; }
    renderRefresh();
  }));
  document.getElementById('rfDone').onclick = () => { if (netGame()) { const picks = ui.picks; ui.picks = null; act('refresh', { picks }); return; } E.applyRefresh(g, ui.picks); ui.picks = null; ui.handOpen = false; save(); render(); };
}

function renderReadyToReveal() {
  if (E.humansHome(g)) {
    app.innerHTML = stage(header(g.track.name, `ROUND ${g.round}`), `<div class="ptitle">All your riders are home</div><p class="hint">The bots ride the rest of the way on their own.</p>
      <button class="btn" id="sim">Ride the bots to the line</button>`);
    bindMenu();
    const draw = () => drawBoard({});
    bindStage(draw);
    draw();
    document.getElementById('sim').onclick = rideBotsHome;
    return;
  }
  if (g.tt) {
    ttOnly = '-';
    app.innerHTML = stage(header(g.track.name, `ROUND ${g.round}`), `<div class="ptitle">Everyone has ridden round ${g.round}</div><p class="hint">Put the phone where everyone can see it. Nobody's riders are shown in a time trial.</p>
      <button class="btn" id="rev">Finish the round</button>`);
    bindMenu();
    const draw = () => drawBoard({});
    bindStage(draw);
    draw();
    document.getElementById('rev').onclick = () => { const round = g.round; const ev = E.resolveRound(g); save({ screen: 'ttround', extra: { ev, round } }); go('ttround', { ev, round }); };
    return;
  }
  const body = `<div class="ptitle">All cards are in</div><p class="hint">Put the phone where everyone can see it.</p>
    <button class="btn" id="rev">Reveal and race!</button>`;
  app.innerHTML = stage(header(g.track.name, `ROUND ${g.round}`), body);
  bindMenu();
  const draw = () => drawBoard({});
  bindStage(draw);
  draw();
  document.getElementById('rev').onclick = () => {
    const before = Object.fromEntries(E.onTrack(g).map((r) => [r.id, { pos: r.pos, lane: r.lane, crashed: r.crashed }]));
    const round = g.round;
    const ev = E.resolveRound(g);
    save({ screen: 'reveal', extra: { ev, before, round } });
    go('reveal', { ev, before, round });
  };
}

function rideBotsHome() { ui.anim = null; E.simulateRest(g); save(); go('game'); }

async function renderReveal() {
  const { ev, before, round } = ui;
  if (ui.ttTeam) ttOnly = ui.ttTeam;
  const pos = JSON.parse(JSON.stringify(before));
  const cards = ev.find((e) => e.type === 'reveal').cards;
  const order = E.ranking({ riders: Object.fromEntries(Object.entries(before).map(([id, p]) => [id, { id, ...p }])) });
  const body = `<div class="played">${order.map((o) => { const r = g.riders[o.id]; return `<div class="cardcap"><svg viewBox="-15 -15 30 30" width="26" aria-hidden="true">${riderBadge(0, 0, colorHex(E.team(g, r.team).color), { letter: r.type })}</svg>${ecard(cards[r.id], 'disabled', false, true, artFor(r, cards[r.id]))}<small>${r.type}</small></div>`; }).join('')}</div>
    <div class="log fixed" id="log"></div>
    <div class="row"><button class="btn secondary" id="skip">Skip</button><button class="btn" id="next" disabled>${g.phase === 'over' ? 'See the results' : 'Next round'}</button></div>`;
  app.innerHTML = stage(header(g.track.name, `ROUND ${round}`), body);
  bindMenu();
  bindStage(() => drawBoard({ ...lastBoardOpts }));
  drawBoard({ positions: pos, focusPos: before[order[0].id].pos });
  const logEl = document.getElementById('log');
  const log = (html) => { const d = document.createElement('div'); d.innerHTML = html; logEl.appendChild(d); logEl.scrollTop = logEl.scrollHeight; };
  let skip = false;
  const token = {};
  ui.anim = token;
  document.getElementById('skip').onclick = () => { skip = true; };
  const wait = async (ms) => { if (!skip) await sleep(ms); };
  const nextBtn = document.getElementById('next');
  nextBtn.onclick = () => { ui.anim = null; go('game'); };
  if (g.tourMode && g.phase === 'over') nextBtn.textContent = 'Stage results';
  if (ui.ttTeam) nextBtn.textContent = 'Hide my riders';
  else if (g.phase !== 'over' && E.humansHome(g)) { nextBtn.textContent = 'Ride the bots to the line'; nextBtn.onclick = rideBotsHome; }
  const late = g.timedOut?.round === round ? g.timedOut.riders.filter((id) => !ui.ttTeam || g.riders[id].team === ui.ttTeam) : [];
  if (late.length) log(`⏱ Time ran out. Card picked at random for ${late.map((id) => `${tokenHtml(g.riders[id])}${esc(riderLabel(g.riders[id]))}`).join(', ')}`);
  await wait(500);
  for (const e of ev) {
    if (ui.anim !== token) return;
    if (e.type === 'note') log(e.text === 'recover' ? `💪 ${tokenHtml(g.riders[e.rider])}${esc(riderLabel(g.riders[e.rider]))} recovers: one fatigue card thrown away` : `📣 ${esc(e.text)}`);
    if (e.type === 'token') log(`${e.side === 'sprint' ? '🟢 Sprint' : '⛰️ Mountain'} points: ${tokenHtml(g.riders[e.rider])}${esc(riderLabel(g.riders[e.rider]))} +${e.v}`);
    if (e.type === 'crossed') log(`🏁 ${e.place}. ${tokenHtml(g.riders[e.rider])}${esc(riderLabel(g.riders[e.rider]))} finishes${e.time != null ? `, ${E.formatTime(e.time)}` : ''}`);
    if (e.type === 'stageEnd') log(`<b>Everyone is home. ${g.tourMode || g.timed ? 'Stage' : 'Race'} over!</b>`);
    if (e.type === 'move') {
      const r = g.riders[e.rider];
      if (!skip && e.trail) await animateMove(pos, r.id, e, () => skip || ui.anim !== token);
      if (ui.anim !== token) return;
      pos[r.id] = { pos: e.to, lane: e.lane, crashed: e.crash };
      if (!skip) placeTokens(pos, r.id);
      let txt = `${tokenHtml(r)}${esc(riderLabel(r))} plays ${E.describeCard(cards[r.id])}, moves ${e.dist ?? e.to - e.from}`;
      if (e.notes.length) txt += ` <small>(${esc(e.notes.join(', '))})</small>`;
      if (e.blocked) txt += ' <small>, blocked</small>';
      if (e.crash) txt += ' <b class="bad">CRASH!</b>';
      log(txt);
      await wait(700);
    }
    if (e.type === 'slip') pos[e.rider] = { ...pos[e.rider], pos: e.to, lane: g.riders[e.rider].lane };
    if (e.type === 'fatigue') {
      if (!skip) placeTokens(posFinal(), null);
      await wait(500);
      log(`😮‍💨 Fatigue card for: ${e.riders.map((id) => `${tokenHtml(g.riders[id])}${RIDER_NAME[g.riders[id].type]}`).join(', ')}`);
    }
    if (e.type === 'refresh') log(`🍌 ${tokenHtml(g.riders[e.rider])}${esc(riderLabel(g.riders[e.rider]))} reaches the refresh point first (+1 energy). Everyone refreshes before the next round.`);
    if (e.type === 'finish') log(`🏁 <b>${esc(riderLabel(g.riders[e.winner]))} wins!</b>`);
  }
  const slips = ev.filter((e) => e.type === 'slip');
  if (slips.length) log(`🚴 Slipstream: ${[...new Set(slips.map((s) => s.rider))].map((id) => `${tokenHtml(g.riders[id])}${RIDER_NAME[g.riders[id].type]}`).join(', ')} tucked in behind.`);
  if (ui.anim !== token) return;
  placeTokens(posFinal(), null);
  nextBtn.disabled = false;
  document.getElementById('skip').remove();
}

// Moves a rider square by square: it touches down on every square it passes (beside the riders already there),
// and if the square it was aiming for is full, that square glows red and the rider drops back to the first free one.
async function animateMove(pos, id, e, stopped) {
  const { steps, stop } = e.trail;
  if (!steps.length) return;
  const cur = { ...pos[id] };
  const frame = async (st, danger, ms) => {
    if (stopped()) return;
    pos[id] = { pos: st.p, lane: st.lane, crashed: false };
    drawBoard({ ...lastBoardOpts, positions: pos, focus: id, focusPos: st.p, scrollTo: st.p, danger, follow: true });
    await sleep(ms);
  };
  const tick = Math.max(110, Math.min(220, 1500 / steps.length));
  for (let k = 0; k < steps.length; k++) await frame(steps[k], null, tick);
  const last = steps.length - 1;
  if (stop < last) {
    // blocked: the target square glows red, then the rider bounces back one square at a time
    const t = steps[last];
    const danger = [{ pos: t.p, lane: t.lane === -1 ? null : t.lane }];
    await frame({ ...t, lane: steps[last].lane }, danger, 450);
    for (let k = last - 1; k >= Math.max(stop, 0); k--) await frame(steps[k], danger, tick * 1.2);
    if (stop < 0) await frame({ p: cur.pos, lane: cur.lane }, danger, tick * 1.2);
  }
  if (!stopped()) drawBoard({ ...lastBoardOpts, danger: null, follow: false });
  pos[id] = cur;
}

function posFinal() {
  return Object.fromEntries(Object.values(g.riders).map((r) => [r.id, { pos: r.pos, lane: r.lane, crashed: r.crashed }]));
}

// Single races: when the rider crossed (old saves ended at the first crossing, so riders may still be short).
function resultNote(r, fin) {
  if (!r.done) return r.pos >= fin ? `+${r.pos - fin + 1} past the line` : `${fin - r.pos} short`;
  return r.finishPos >= fin ? `round ${r.finRound}, +${r.finishPos - fin + 1} past the line` : `round ${r.finRound}, ${fin - r.finishPos} short`;
}

function renderResults() {
  const ranked = g.result.map((id) => g.riders[id]);
  const fin = g.track.finish;
  const podium = [1, 0, 2].map((i) => ranked[i]).map((r, k) => r ? `<div class="pod p${[2, 1, 3][k]}"><svg viewBox="-16 -34 32 36" width="38" aria-hidden="true">${cyclist(0, 0, colorHex(E.team(g, r.team).color))}</svg><div class="step">${[2, 1, 3][k]}</div></div>` : '').join('');
  app.innerHTML = `${header(g.track.name, 'RESULTS')}
    <div class="wintitle">${esc(E.team(g, ranked[0].team).name)} wins!</div>
    <div class="winsub">${RIDER_NAME[ranked[0].type].toUpperCase()} · ROUND ${ranked[0].finRound ?? g.round}</div>
    <div class="podium">${podium}</div>
    <ol class="results">${ranked.map((r) => `<li>${tokenHtml(r)}${esc(riderLabel(r))} <small class="hint">${g.timed ? E.formatTime(r.stageTime) : resultNote(r, fin)}</small></li>`).join('')}</ol>
    ${guestNet() ? '<p class="hint">The host can start a rematch.</p>' : '<button class="btn" id="again">Rematch</button>'}
    <button class="btn secondary" id="home">Main menu</button>
    ${boardHtml({ maxH: '46vh' })}`;
  bindMenu();
  drawBoard({ focusPos: fin });
  const again = document.getElementById('again');
  if (again) again.onclick = () => { const was = g.netGuest; g = E.newGame(g.opts); if (was) g.netGuest = was; save(); go('game'); };
  document.getElementById('home').onclick = () => { if (!guestNet()) { (() => { try { localStorage.removeItem(SAVE_KEY); } catch {} })(); netLobby(); } g = null; go('home'); };
}

// ---------------- Tour score sheets ----------------
const JERSEY_NAME = { yellow: 'Yellow jersey (overall time)', green: 'Green jersey (sprints)', polka: 'Polka-dot jersey (mountains)' };
const jerseyIcon = (j) => j ? `<span class="jz jz-${j}" title="${JERSEY_NAME[j]}"></span>` : '';
const tName = (tid) => tour.teams[tid]?.name || tid;
const tDot = (tid) => `<span class="dot" style="background:${colorHex(tour.teams[tid]?.color)}"></span>`;
const rName = (id) => `${tDot(id.replace(/-[RS]$/, ''))}${esc(tName(id.replace(/-[RS]$/, '')).replace(' (bot)', ''))} ${id.endsWith('-R') ? 'R' : 'S'}`;

const earlierLabel = () => (tour.resumed > 1 ? `S1–${tour.resumed}` : 'S1');
function tourSheetHtml() {
  const stagesN = tour.opts.stages.length;
  const gc = E.classification(tour, 'time');
  const lead = gc.length ? tour.riders[gc[0]].time : 0;
  const ranking = E.tourRanking(tour);
  const cls = (key, label, fmt) => { const ids = E.classification(tour, key); return `<h3>${label}</h3>${ids.length ? `<table class="sheet-t"><tbody>${ids.map((id, i) => `<tr><td>${i + 1}</td><td>${rName(id)} ${jerseyIcon(tour.jerseys[id])}</td><td class="num">${fmt(id)}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No points yet.</p>'}`; };
  return `<h2 class="ptitle">Tour sheet · after stage ${tour.idx} of ${stagesN}</h2>
    <table class="sheet-t"><thead><tr><th></th><th>Team</th>${tour.resumed ? `<th class="num">${earlierLabel()}</th>` : ''}${tour.history.map((h) => `<th class="num">S${h.stage}</th>`).join('')}<th class="num">Rest</th>${tour.done ? '<th class="num">Bonus</th>' : ''}<th class="num">TP</th></tr></thead>
    <tbody>${ranking.map((tid) => { const tm = tour.teams[tid]; return `<tr><td>${tDot(tid)}</td><td>${esc(tm.name)}</td>${tour.resumed ? `<td class="num">${tm.prior || '·'}</td>` : ''}${tour.history.map((h) => `<td class="num">${h.rows.filter((r) => r.team === tid).reduce((a, r) => a + r.podium, 0) || '·'}</td>`).join('')}<td class="num">${tm.rest || '·'}</td>${tour.done ? `<td class="num">${tm.bonus || '·'}</td>` : ''}<td class="num"><b>${E.teamTP(tm)}</b></td></tr>`; }).join('')}</tbody></table>
    ${cls('time', 'Overall time', (id) => (id === gc[0] ? E.formatTime(tour.riders[id].time) : `+${E.formatTime(tour.riders[id].time - lead)}`))}
    ${cls('sprint', 'Sprint points', (id) => tour.riders[id].sprint)}
    ${cls('mountain', 'Mountain points', (id) => tour.riders[id].mountain)}
    <h3>Rider sheets</h3>
    <table class="sheet-t"><thead><tr><th>Rider</th>${tour.resumed ? `<th class="num">${earlierLabel()}</th>` : ''}${tour.history.map((h) => `<th class="num">S${h.stage}</th>`).join('')}<th class="num">Total</th></tr></thead>
    <tbody>${Object.keys(tour.riders).map((id) => `<tr><td>${rName(id)}</td>${tour.resumed ? `<td class="num">${E.formatTime(tour.riders[id].prior || 0)}</td>` : ''}${tour.riders[id].stages.map((t) => `<td class="num">${E.formatTime(t)}</td>`).join('')}<td class="num"><b>${E.formatTime(tour.riders[id].time)}</b></td></tr>`).join('')}</tbody></table>`;
}

function renderStageResults() {
  if (!tour) tour = loadTour();
  if (!g.recorded) {
    if (guestNet()) return renderWait('Adding up the stage results…');
    recordStage();
    save(); saveTour();
  }
  const sm = g.summary;
  const win = sm.rows[0];
  const winR = g.riders[win.id];
  const lead = win.time;
  const podium = [1, 0, 2].map((i) => sm.rows[i]).map((r, k) => r ? `<div class="pod p${[2, 1, 3][k]}"><svg viewBox="-16 -34 32 36" width="38" aria-hidden="true">${cyclist(0, 0, colorHex(E.team(g, r.team).color), { jersey: tour.jerseys[r.id] })}</svg><div class="step">${[2, 1, 3][k]}</div></div>` : '').join('');
  app.innerHTML = `${header(`Stage ${sm.stage}`, 'RESULTS')}
    <div class="wintitle">${esc(E.team(g, winR.team).name)} wins the stage</div>
    <div class="winsub">${esc(sm.name).toUpperCase()} · ${RIDER_NAME[winR.type].toUpperCase()}</div>
    <div class="podium">${podium}</div>
    <table class="sheet-t"><thead><tr><th>#</th><th>Rider</th><th class="num">Time</th><th class="num">TP</th><th class="num">Spr</th><th class="num">Mtn</th></tr></thead>
    <tbody>${sm.rows.map((r) => `<tr><td>${r.place}</td><td>${rName(r.id)} ${jerseyIcon(tour.jerseys[r.id])}</td><td class="num">${r.place === 1 ? E.formatTime(r.time) : `+${E.formatTime(r.time - lead)}`}</td><td class="num">${r.podium || '·'}</td><td class="num">${r.sprint || '·'}</td><td class="num">${r.mountain || '·'}</td></tr>`).join('')}</tbody></table>
    ${sm.rest ? `<div class="box"><b>Rest day.</b> ${sm.rest.leaders.map((id) => rName(id)).join(', ')} earn 1 tour point each for leading a classification. Every other rider sheds extra fatigue.</div>` : ''}
    <div class="box">${Object.entries(tour.jerseys).map(([id, j]) => `<div>${jerseyIcon(j)} ${JERSEY_NAME[j]}: ${rName(id)}</div>`).join('') || 'No jerseys yet.'}</div>
    ${guestNet() ? `<p class="hint">${tour.done ? 'The host will open the final tour results.' : `The host will start stage ${tour.idx + 1} of ${tour.opts.stages.length}.`}</p>` : `<button class="btn" id="nextStage">${tour.done ? 'Final tour results' : `Start stage ${tour.idx + 1} of ${tour.opts.stages.length}`}</button>`}
    <div class="sheetwrap">${tourSheetHtml()}</div>`;
  bindMenu();
  const ns = document.getElementById('nextStage');
  if (ns) ns.onclick = () => {
    if (tour.done) { if (hostNet()) netPush({ screen: 'tourFinal' }); go('tourFinal'); return; }
    const was = g.netGuest;
    g = E.startStage(tour);
    if (was) g.netGuest = was;
    save(); saveTour();
    go('game');
  };
}

function renderTourFinal() {
  if (!tour) tour = loadTour();
  const ranking = E.tourRanking(tour);
  const w = tour.teams[ranking[0]];
  app.innerHTML = `${header('Tour complete', 'FINAL')}
    <div class="wintitle">${esc(w.name)} wins the tour!</div>
    <div class="winsub">${E.teamTP(w)} TOUR POINTS · ${tour.opts.stages.length} STAGES</div>
    <table class="sheet-t big"><thead><tr><th>#</th><th>Team</th>${tour.resumed ? `<th class="num">${earlierLabel()}</th>` : ''}<th class="num">Podiums</th><th class="num">Rest</th><th class="num">Bonus</th><th class="num">TP</th></tr></thead>
    <tbody>${ranking.map((tid, i) => { const tm = tour.teams[tid]; return `<tr><td>${i + 1}</td><td>${tDot(tid)}${esc(tm.name)}</td>${tour.resumed ? `<td class="num">${tm.prior || 0}</td>` : ''}<td class="num">${tm.podium}</td><td class="num">${tm.rest}</td><td class="num">${tm.bonus}</td><td class="num"><b>${E.teamTP(tm)}</b></td></tr>`; }).join('')}</tbody></table>
    <h3 class="ptitle">End-of-tour bonuses</h3>
    <ul class="bonus">${(tour.bonus || []).map((b) => `<li>${b.rider ? rName(b.rider) : `${tDot(b.team)}${esc(tName(b.team))}`}: +${b.tp} TP, ${esc(b.why.toLowerCase())}</li>`).join('')}</ul>
    <button class="btn" id="newTour">New tour</button>
    <button class="btn secondary" id="home">Main menu</button>
    <div class="sheetwrap">${tourSheetHtml()}</div>`;
  bindMenu();
  const guest = net.role === 'guest';
  const end = () => { if (!guest) { (() => { try { localStorage.removeItem(SAVE_KEY); } catch {} })(); clearTour(); netLobby(); } g = null; tour = null; };
  document.getElementById('newTour').onclick = () => { end(); if (guest) { go('link'); return; } const st = loadSetup(); st.mode = 'tour'; go('setup', { setup: st, step: 1 }); };
  document.getElementById('home').onclick = () => { end(); go('home'); };
}

function showRules() { if (ui.screen === 'rules') return; go('rules', { back: ui.screen, prev: ui }); }
function renderRules() {
  app.innerHTML = `${header('How to play')}<div class="rules">
  <p>Each player runs a team of two riders: a steady <b>Rouleur</b> (cards 3–7) and an explosive <b>Sprinter</b> (cards 2, 3, 4, 5 and 9). Each rider has a separate deck of 15 cards. First rider over the finish line wins.</p>
  <h3>1. Pick cards (secretly)</h3>
  <p>On your turn, pick one of your riders, draw 4 cards from their deck, keep one face down and recycle the other three. Then do the same for your other rider. Recycled cards come back when the deck runs out. Played cards are gone for good, so spend your big cards wisely.</p>
  <h3>2. Move</h3>
  <p>Everyone reveals. The rider in front moves first (right-hand lane first on the same square), then the next, and so on. A rider moves exactly the value of the card. Riders can pass through others but can't stop on a full square. If the square is full, they stop on the first free square behind it.</p>
  <p>On the race screen you can watch this happen: each rider rides square by square, touching down on every square (beside anyone already there). If the square they were aiming for is full, it glows red and the rider drops back to the first free square. Tap Skip to jump to the end of the round.</p>
  <ul><li><b>Climbs</b> (red): if a move starts on or passes through a climb, it's capped at 5. Riding up to a climb, you can still go as far as the last square before it (a 9 with the climb 8 squares away takes you 8).</li>
  <li><b>Descents</b> (blue): starting on a descent, every card counts as at least 5.</li>
  <li><b>Feed zone</b> (mustard, 3 lanes, extended stages only): starting here, every card counts as at least 4.</li>
  <li><b>Cobbles</b> (brown): a single lane, and no slipstream.</li>
  <li><b>Crash risk</b> (gold outline on sharp bends, or wet road weather): if you are blocked and stop here, or (house rule, if switched on in Settings) are bumped back off one of these squares, you crash. You lose 2 from your next move and nobody slipstreams to or from you.</li></ul>
  <h3>3. Slipstream</h3>
  <p>Starting from the back, any group of riders with exactly one empty square in front of them and another rider just beyond moves up one square. Groups can chain together. No slipstream on climbs or cobbles.</p>
  <h3>4. Fatigue</h3>
  <p>Any rider with an empty square directly in front of them takes a fatigue card (value 2) into their recycled pile. Leading the race is tiring! Hide in the pack and pounce at the end.</p>
  <h3>Winning</h3>
  <p>At the end of the round in which someone crosses the line, the rider furthest past the line wins. Ties go to the right-hand lane. The race goes on until every rider is over the line: riders who cross in the same round are placed by how far past the line they are. Once all your riders are home, the bots ride the rest of the way on their own.</p>
  <h3>Computer teams</h3>
  <p>The <b>Peloton</b> moves both riders the same amount from one shared deck, and sometimes attacks (front rider 2, back rider 9). The <b>Powerhouse</b> team flips a card for each rider. Neither team takes fatigue. With two players, add the Peloton to make the race busier.</p>
  <h3>Weather (optional)</h3>
  <p>Switch it on in the race options. Each weather section shows its symbol on every square:</p>
  <ul><li>⏩ <b>Tailwind:</b> a rider starting here draws 5 cards instead of 4.</li><li>⏪ <b>Headwind:</b> a rider starting here draws only 3 cards.</li><li>${WIND_SVG} <b>Crosswind:</b> no slipstream to or from riders here.</li><li>💧 <b>Wet road:</b> a rider who is blocked and stops here (or, with the house rule on, is bumped back off it) crashes.</li></ul>
  <h3>Extended stages</h3>
  <p>Extended stages are 24 squares longer and have a feed zone with a <b>+24 refresh point</b> at its end. At the end of the round when the first rider reaches it, every player takes back played cards worth up to 24 energy for each rider (25 for the rider who got there first) and shuffles their deck. Fatigue cards can't be taken back.</p>
  <h3>Specialist riders</h3>
  <p>When you set up a race, you can make each rider a specialist. A specialist swaps some cards in the deck, and some of the new cards have powers (shown under the number):</p>
  <ul><li><b>▲6 / ▲7 Strong ascent:</b> on climbs the card is capped at its own value instead of 5.</li>
  <li><b>▼7 Strong descent:</b> on descents the card counts as at least 7 (not in feed zones).</li>
  <li><b>Recover:</b> throw away one recycled fatigue card from this rider's deck.</li>
  <li><b>Relentless:</b> this rider gets no fatigue card this round.</li>
  <li><b>Breakaway:</b> nobody in this rider's square gives slipstream this round. The breakaway group can still slipstream forward, but the riders behind it stay put.</li>
  <li><b>Chase:</b> after moving, if you are right behind a rider and their square has a free lane, move into it. If you are exactly one empty square behind the group in front, move up one square. Works on climbs, cobbles and in any weather.</li>
  <li><b>Nimble:</b> you always end your move in the right-hand lane. Riders already there shift left. If the square is full, you go on the verge to its right (and still move off first).</li></ul>
  <p>With up to 3 players each specialist can only be taken once; with 4 players, twice. Specialists stay the same for the whole tour.</p>
  <h3>Courses</h3>
  <p>Every course is laid from a box of 30 double-sided pieces: 12 straights (6 squares), 8 gentle curves and 8 tight curves (2 squares each), and 2 roundabouts. Side A of each piece is flat road. Side B has climbs, descents, cobbles, the feed zone or sharp bends on the same shape. Curves can turn left or right, and each piece can only be used once, so every course has its own shape. Make your own in the course builder, or let the generator lay one out.</p>
  <h3>Roundabouts</h3>
  <p>A roundabout starts with three 2-lane squares, then splits around an island: the <b>inner lane</b> has 3 squares and the <b>outer lane</b> 5, both 1 lane wide. The arrow on the last 2-lane square is a reminder:</p>
  <ul><li>You still move the exact number of your card. If you stop on the split, you must take the inner lane if you can. Otherwise you take the lane that lets you move furthest.</li>
  <li>Once on a split lane you can't change lanes until you leave the roundabout.</li>
  <li>Riders on the split lanes move first, the one closest to the exit first (inner lane first on a tie). Then everyone else moves as usual.</li>
  <li>Riders on the last 2-lane square get slipstream from both lanes, the frontmost rider first, inner lane first. A rider on one split lane never gives or gets slipstream from the other lane. Fatigue works the same way.</li></ul>
  <h3>Tours</h3>
  <p>A tour is 3, 5, 7, 9, 14 or 21 stages picked from your Grand Tour stage cards. In a tour stage everyone rides to the line. The rider furthest over the line sets the time for their group: each box past the line is worth 0:40, 0:30, 0:20, 0:10, 0:00 on a flat finish and 0:30, 0:20, 0:10, 0:00 on an uphill finish (no slipstream and a 5 limit past the line there). Riders who crossed in the same group (no empty box between them) get that time; other groups take their front rider's time. Riders not yet over the line get 1 minute each round, even if their group crossed, and are timed when they cross.</p>
  <ul><li><b>Tour points:</b> stage podium 3/2/1. All tour points can be changed under Grand Tour settings.</li>
  <li><b>Flags on the map:</b> green flags are sprints, white-with-red-dots are mountains. The first riders past take 5/3/1 (big flag) or 2/1 (small flag) classification points.</li>
  <li><b>Between stages:</b> played cards return to the deck, and each rider throws away half their fatigue cards (rounded down). The rest carry over.</li>
  <li><b>Jerseys:</b> yellow for lowest total time, green for most sprint points, polka-dot for most mountain points. A rider wears only one.</li>
  <li><b>Rest day:</b> none under 7 stages, optional at 7, and one compulsory rest day just past halfway on longer tours. Leaders of each classification get 1 tour point; everyone else sheds fatigue again.</li>
  <li><b>End of tour:</b> overall time 3/2/1, best team time 1, sprints 2/1, mountains 2/1. Most tour points wins.</li>
  <li><b>Start order</b> (chosen in Race options): either the team with the fewest tour points places their riders first, or the game lines up every rider in reverse overall time, furthest behind on the front right and the yellow jersey at the back left.</li>
  <li><b>Continue a real-life tour:</b> started a tour on the table? Choose it under New race, enter how far you have got, the stages still to ride, each rider's time and points, each team's tour points and the tired cards in each deck, then ride the rest here.</li></ul>
  <h3>Time trials (stages 1 and 10)</h3>
  <p>Everyone starts on the front square and races the clock. Each team chooses its cards and then rides straight away, seeing only its own riders. The others look away. Teams never block each other or give each other slipstream, and any number can share a square. The stage runs until everyone is home.</p>
  <ul><li><b>Team time trial:</b> teammates still slipstream and block each other, and a rider with open road ahead gets an exhaustion card. Both riders take the time of the slower one, and each team can win only one podium place.</li>
  <li><b>Individual time trial:</b> every rider is alone, with no slipstream at all. Each round, the Rouleur and the Sprinter who played the highest card each take an exhaustion card (ties all take one). Each rider is timed separately.</li>
  <li><b>Time checks:</b> three amber flags (T1–T3), usually at the tops of climbs. When the first rider reaches one, each team sees privately, on its next turn, how many squares every other rider is ahead or behind.</li></ul>
  <h3>Reading the map</h3>
  <p>The strip at the top is the whole stage: its height shows climbs and descents and the little riders show where everyone is. Tap it to jump there. Under it, switch the route map between Whole, Normal and Close-up, and tap Map key for what the colours and symbols mean. Pull the card drawer down with its handle to see more of the road.</p>
  </div><button class="btn" id="back">Back</button>`;
  bindMenu();
  document.getElementById('back').onclick = () => { const b = ui.back; if (ui.prev && b !== 'reveal') { ui = ui.prev; render(); window.scrollTo(0, 0); return; } go(b && b !== 'reveal' ? b : g ? 'game' : 'home'); };
}

// ---------------- Courses ----------------
const COURSES_KEY = 'fk_courses_v1';
function myCourses() { try { return (JSON.parse(localStorage.getItem(COURSES_KEY)) || []).map((c) => E.migrateCourse(c)); } catch { return []; } }
function saveCourses(list) { try { localStorage.setItem(COURSES_KEY, JSON.stringify(list)); } catch {} }

function showCode(def, box) {
  const code = E.courseToCode(def);
  box.innerHTML = `<p class="hint">Send this code to the other phone, then use “Paste a code” there.</p>
    <textarea readonly rows="3" style="width:100%;font-size:14px;border-radius:10px;border:1px solid var(--line);padding:8px">${esc(code)}</textarea>
    <button class="btn secondary" id="copyCode">Copy code</button>`;
  box.querySelector('textarea').onclick = (e) => e.target.select();
  document.getElementById('copyCode').onclick = async (e) => {
    try { await navigator.clipboard.writeText(code); e.target.textContent = 'Copied!'; }
    catch { box.querySelector('textarea').select(); e.target.textContent = 'Select the text above and copy it'; }
  };
}

function openEditor(course, setup, ret, extra = {}) { go('editor', { course, setup, ret, ...extra }); }
// A copy of a library course to edit and save as your own: the original (pack or saved course) is left as it is.
// forStage: a stage race version, listed with the Grand Tour stages, with jersey points to place.
function libraryCopy(src, forStage) {
  const c = JSON.parse(JSON.stringify(src));
  for (const k of ['group', 'grp', 'stage', 'mine', 'noPoints', 'code', 'code56', 'isNew']) delete c[k];
  const name = forStage && !src.stageRace ? `${src.name} (stage)` : src.grp === 'mine' || src.mine ? `${src.name} (copy)` : src.name;
  return { ...c, id: `c-${Date.now().toString(36)}`, name: name.slice(0, 30), blurb: forStage ? `Stage race version of ${src.name}.`.slice(0, 80) : 'Custom course.', stageRace: forStage || !!src.stageRace, isNew: true };
}

const TERRAIN_COLOR = { flat: 'var(--flat)', up: 'var(--up)', down: 'var(--down)', cobble: 'var(--cobble)', supply: 'var(--supply)' };
const cellsHtml = (ter) => [...ter].map((ch) => `<i class="cell ${ch === 'h' ? 'hz' : ''}" style="background:${TERRAIN_COLOR[E.TER[ch]]}">${ch === 'u' ? '▲' : ch === 'd' ? '▼' : ch === 'k' ? '‖' : ''}</i>`).join('');
const raCells = () => `${cellsHtml('---')}<i class="cell racell">3|5</i>`;
const POINT_CYCLE = [null, ['sprint', 'minor'], ['sprint', 'major'], ['mountain', 'minor'], ['mountain', 'major']];

function renderEditor() {
  const c = ui.course;
  const tiles = c.tiles;
  c.points ||= [];
  const fin = tiles.findIndex((t) => t.k === 'finish');
  const chk = E.checkCourse(tiles, c.extended);
  const sel = ui.selTile ?? null;
  const mode = ui.edMode || 'pieces';
  const tcMode = tiles.some((t) => t.tc);
  const used = new Set(tiles.filter((t) => t.pc).map((t) => t.pc));
  const left = (shape) => E.BOX.filter((p) => p.s === shape && !used.has(p.id));
  const codes = tcMode ? E.tileCodesOf(tiles).split(/\s+/).filter(Boolean) : [];
  const finSwap = { u: 'v', U: 'V' }[codes.at(-1)];
  const autoPts = c.points.length ? [] : E.buildTrack({ ...c, noPoints: false }, false).points || [];
  const selPt = mode === 'points' ? c.points.find((p) => p.pos === ui.selPt) : null;
  const setCodes = (list) => { c.tiles = E.parseTileCodes(list.join(' ')); };
  const tcRow = (t, i) => {
    if (t.k === 'finish') return '';
    const inf = E.tileInfo(t), d = E.TILESET[t.tc];
    const sides = E.tileSides(t.tc);
    const fixedEnd = d.s === 'start' || d.s === 'finish';
    const lastBody = codes.length - 2;
    return `<div class="tile ${sel === i ? 'sel' : ''} ${chk.clashTile === i ? 'clash' : ''}" data-tile="${i}">
      <span class="tk"><b class="pcl ${inf.dark ? 'tcb' : 'tcw'}">${esc(inf.label)}</b>${E.tileShapeLabel(inf)}${d.turn ? (d.turn === 'L' ? ' left' : ' right') : ''}${d.s === 'finish' ? (d.fin === 'up' ? ' (uphill)' : ' (flat)') : ''}</span>
      <span class="cells">${inf.s === 'O' ? raCells() : cellsHtml(inf.ter)}</span>
      <span class="tools">${sides.length > 1 ? `<button class="mini" data-flip="${i}" title="Turn the tile over">${inf.dark ? 'black→white' : 'white→black'}</button>` : ''}${fixedEnd ? '' : `<button class="mini" data-mv="${i}:-1" ${i <= (E.TILESET[codes[0]].s === 'start' ? 1 : 0) ? 'disabled' : ''}>↑</button><button class="mini" data-mv="${i}:1" ${i >= lastBody ? 'disabled' : ''}>↓</button><button class="mini" data-del="${i}">✕</button>`}</span>
    </div>`;
  };
  const TC_GROUPS = [['S', 'Straights', (d) => d.s === 'S' && /^[a-z]$/i.test(d.tile)], ['G', 'Soft turns', (d) => d.s === 'G'], ['T', 'Sharp turns', (d) => d.s === 'T'], ['O', 'Roundabouts & corners', (d) => d.s === 'O' || d.s === 'Z'], ['X', 'Extra tiles (cobbles, feed zones)', (d) => d.s === 'S' && /^\d$/.test(d.tile)], ['F', 'Start & finish', (d) => d.s === 'start' || d.s === 'finish']];
  const usedTiles = new Set(codes.map((x) => E.TILESET[x].tile));
  const tcLeft = (grp) => { const f = TC_GROUPS.find((x) => x[0] === grp)[2]; return [...new Set(Object.values(E.TILESET).filter((d) => f(d) && !usedTiles.has(d.tile)).map((d) => d.tile))]; };
  const tcPicker = tcMode && ui.pick ? (() => {
    const grp = TC_GROUPS.find((x) => x[0] === ui.pick);
    const avail = tcLeft(ui.pick);
    const sideBtn = (code) => { const d = E.TILESET[code]; return `<button class="pside" data-tcpick="${esc(code)}"><span class="cells">${d.s === 'O' ? raCells() : cellsHtml(d.ter)}</span><small><b class="pcl ${d.dark ? 'tcb' : 'tcw'}">${esc(code)}</b> ${d.dark ? 'black' : 'white'}${d.turn ? (d.turn === 'L' ? ' · left' : ' · right') : ''}${d.fin ? (d.fin === 'up' ? ' · uphill' : ' · flat') : ''}</small></button>`; };
    return `<div class="panel picker"><h3>${grp[1]} left in the box</h3>
      ${avail.length ? avail.map((k) => `<div class="pick">${E.tileSides(Object.values(E.TILESET).find((d) => d.tile === k).code).map(sideBtn).join('')}</div>`).join('') : '<p class="hint">None left: every tile of this kind is already in the course.</p>'}
      ${ui.pick === 'F' ? '<p class="hint">A start replaces your start tile and a finish replaces your finish tile.</p>' : ''}
      <button class="btn secondary" id="pickClose">Close</button></div>`;
  })() : '';
  const tileRow = (t, i) => {
    if (t.k === 'finish') {
      return `<div class="tile fin"><span class="tk">🏁 Finish</span>
        <div class="chips" style="margin:0;flex:1"><button class="chip ${t.t[0] === 'flat' ? 'sel' : ''}" data-fin="flat">Flat</button><button class="chip ${t.t[0] === 'up' ? 'sel' : ''}" data-fin="up">Summit</button></div></div>`;
    }
    const inf = E.tileInfo(t);
    const curve = !!E.SHAPES[inf.s].deg && !t.tc;
    return `<div class="tile ${sel === i ? 'sel' : ''} ${chk.clashTile === i ? 'clash' : ''}" data-tile="${i}">
      <span class="tk"><b class="pcl ${t.tc ? (inf.dark ? 'tcb' : 'tcw') : ''}">${t.pc || t.tc ? inf.label : '—'}</b>${t.tc ? E.tileShapeLabel(inf) + (E.TILESET[t.tc].turn ? (E.TILESET[t.tc].turn === 'L' ? ' left' : ' right') : '') : E.SHAPES[inf.s].label}</span>
      <span class="cells">${inf.s === 'O' ? raCells() : cellsHtml(inf.ter)}</span>
      <span class="tools">${t.pc && inf.s !== 'O' ? `<button class="mini" data-side="${i}" title="Flip the piece over">${t.side === 'A' ? 'A→B' : 'B→A'}</button>` : ''}${curve ? `<button class="mini" data-turn="${i}" title="Turn left or right">${t.turn === 'L' ? '↺' : '↻'}</button>` : ''}<button class="mini" data-mv="${i}:-1" ${i === 0 ? 'disabled' : ''}>↑</button><button class="mini" data-mv="${i}:1" ${i >= fin - 1 ? 'disabled' : ''}>↓</button><button class="mini" data-del="${i}">✕</button></span>
    </div>`;
  };
  const picker = !tcMode && ui.pick ? (() => {
    const avail = left(ui.pick);
    return `<div class="panel picker"><h3>Pick a ${E.SHAPES[ui.pick].label.toLowerCase()} from the box</h3>
      ${avail.length ? avail.map((p) => p.s === 'O' ? `<div class="pick"><b class="pcl">${p.id}</b>
        <button class="pside" data-pick="${p.id}:A"><span class="cells">${raCells()}</span><small>Side A · turns left</small></button>
        <button class="pside" data-pick="${p.id}:B"><span class="cells">${raCells()}</span><small>Side B · turns right</small></button></div>` : `<div class="pick"><b class="pcl">${p.id}</b>
        <button class="pside" data-pick="${p.id}:A"><span class="cells">${cellsHtml('-'.repeat(p.b.length))}</span><small>Side A · flat</small></button>
        <button class="pside" data-pick="${p.id}:B"><span class="cells">${cellsHtml(p.b)}</span><small>Side B · ${esc(E.boxDescribe(p))}</small></button></div>`).join('') : '<p class="hint">None left: every piece of this shape is already in the course.</p>'}
      <button class="btn secondary" id="pickClose">Close</button></div>`;
  })() : '';
  const counts = ['S', 'G', 'T', 'O'].map((sh) => `${left(sh).length} ${E.SHAPES[sh].label.toLowerCase()}${left(sh).length === 1 ? '' : 's'}`).join(', ');
  app.innerHTML = `${header('Course builder')}
    <label class="field">Name<input type="text" id="cname" value="${esc(c.name)}" maxlength="30"></label>
    <label class="toggle"><input type="checkbox" id="cext" ${c.extended ? 'checked' : ''}><span>Extended stage<small>Riders who reach the end of the feed zone trigger a refresh: everyone takes back up to 24 energy of played cards.</small></span></label>
    <label class="toggle"><input type="checkbox" id="csr" ${c.stageRace ? 'checked' : ''}><span>Stage race stage<small>List it with the Grand Tour stages when you pick a tour. Jersey points are used there.</small></span></label>
    ${c.stageRace ? `<label class="field">Ride it as stage (1 to 21, optional)<input type="number" id="cslot" min="1" max="21" inputmode="numeric" value="${Number.isInteger(c.slot) ? c.slot : ''}" placeholder="Last"></label>
    <p class="hint">Tours ride their stages in stage order. This course goes just after the pack's stage with this number; left empty, it comes last.</p>` : ''}
    <div class="panel" style="padding:10px 14px"><b>${chk.length}</b> squares to the line · <b>${chk.sections}</b> climb/cobble sections
      ${chk.warnings.map((w) => `<div class="warn">⚠️ ${esc(w)}</div>`).join('')}</div>
    <div class="chips"><button class="chip ${mode === 'pieces' ? 'sel' : ''}" data-mode="pieces">Pieces</button><button class="chip ${mode === 'points' ? 'sel' : ''}" data-mode="points">Sprint &amp; mountain points</button></div>
    ${boardHtml({ maxH: '42vh' })}
    ${mode === 'points' ? `<p class="hint">Tap a square to place points there (tap again to change): small sprint 2/1 → big sprint 5/3/1 → small mountain 2/1 → big mountain 5/3/1 → none. Tap a marker in the list to change its points, for example double points on the race's highest climb. Points are used in tour stages. With none placed, the game picks them from the course profile${tcMode ? ' using the Grand Tour rules, the same way the stage cards do' : ''}.</p>
      <div class="ptlist">${c.points.length ? c.points.slice().sort((a, b) => a.pos - b.pos).map((p) => `<button class="ptag ${p.side} ${selPt && selPt.pos === p.pos ? 'sel' : ''}" data-pt="${p.pos}">${p.side === 'sprint' ? 'Sprint' : 'Mountain'} ${E.pilePoints(p).join('/')}${E.validPts(p.pts) ? ' ★' : ''} · ${chk.length + E.START_ZONE - p.pos} to go</button>`).join('') : `<span class="hint">No points placed${autoPts.length ? ` (the game would use: ${autoPts.map((p) => `${p.side} ${E.pilePoints(p).join('/')} at ${chk.length + E.START_ZONE - p.pos} to go`).join(', ')})` : ''}.</span>`}</div>
      ${selPt ? `<div class="panel ptedit"><h3>${selPt.side === 'sprint' ? 'Sprint' : 'Mountain'} · ${chk.length + E.START_ZONE - selPt.pos} to go</h3>
        <p class="hint">Points for 1st, 2nd, 3rd… over the line here. Usual: ${E.DEFAULT_PTS[selPt.size === 'major' ? 'major' : 'minor'].join('/')}.</p>
        <div class="row ptvals">${E.pilePoints(selPt).map((v, k) => `<label><small>${k + 1}${['st', 'nd', 'rd'][k] || 'th'}</small><input type="number" min="0" max="50" inputmode="numeric" data-pv="${k}" value="${v}"></label>`).join('')}</div>
        <div class="row"><button class="mini" id="ptDouble">Double points</button><button class="mini" id="ptNormal">Usual points</button><button class="mini" id="ptMore" ${E.pilePoints(selPt).length >= 5 ? 'disabled' : ''}>+ a place</button><button class="mini" id="ptLess" ${E.pilePoints(selPt).length <= 1 ? 'disabled' : ''}>− a place</button></div></div>` : ''}
      <div class="row">${!c.points.length && autoPts.length ? '<button class="btn secondary" id="usePts">Start from these points</button>' : ''}${c.points.length ? '<button class="btn secondary" id="clearPts">Remove all points</button>' : ''}</div>`
    : tcMode ? `<p class="hint">Built from your tile box: lower case and plain numbers are white sides, capitals and starred numbers (9*) are black sides. Each tile is used once and turns the way the real tile does. Turn a tile over with white→black, tap a row to select it (new tiles go after it). Untangle turns over tiles that have the same road on both sides to stop the road crossing itself. You can also type the codes and tap Rebuild.</p>
    <div class="tiles">${tiles.map(tcRow).join('')}</div>
    <p class="hint">Left in the box: ${TC_GROUPS.map(([k, label]) => `${tcLeft(k).length} ${label.toLowerCase()}`).join(', ')}.</p>
    <div class="addbar">${TC_GROUPS.map(([k, label]) => `<button class="chip" data-add="${k}" ${tcLeft(k).length ? '' : 'disabled'}>+ ${label}</button>`).join('')}</div>
    ${tcPicker}
    ${finSwap ? `<button class="btn secondary" id="finSwap">Use the Grand Tour finish (${finSwap})</button>` : ''}
    <p class="hint">Finish times don't depend on the finish tile: the game times riders by how far past the line they are on any finish. The v/V tile only adds a third lane past the line, as on the Grand Tour board.</p>
    <button class="btn secondary" id="untangle">🔀 Untangle the road</button>
    <textarea id="tcEdit" rows="2" autocapitalize="off" autocorrect="off" spellcheck="false" style="width:100%;font:inherit;font-size:16px;border-radius:10px;border:1px solid var(--line);padding:8px">${esc(E.tileCodesOf(tiles))}</textarea>
    <button class="btn secondary" id="tcRebuild">Rebuild from codes</button>`
    : `<p class="hint">The box has 30 double-sided pieces. Side A is flat road; side B has the climbs, descents, cobbles, feed zone or sharp bends. The two roundabouts turn left on side A and right on side B. Each piece can be used once. Flip a piece with A→B, turn a curve with ↺/↻, and tap a row to select it: new pieces go after the selected one. Numbers on the map are piece numbers.</p>
    <div class="tiles">${tiles.map(tileRow).join('')}</div>
    <p class="hint">Left in the box: ${counts}.</p>
    <div class="addbar">${['S', 'G', 'T', 'O'].map((k) => `<button class="chip" data-add="${k}" ${left(k).length ? '' : 'disabled'}>+ ${E.SHAPES[k].label}</button>`).join('')}</div>
    ${picker}
    <button class="btn secondary" id="untangle">🔀 Untangle: re-choose curve directions</button>`}
    <div id="edMsg" class="hint"></div>
    <button class="btn" id="saveC">Save course</button>
    <button class="btn secondary" id="shareC">Share code</button>
    <div id="codeBox"></div>
    ${c.isNew ? '' : '<button class="btn secondary" id="delC" style="color:#b71c1c">Delete course</button>'}
    <button class="btn secondary" id="backC">Back without saving</button>`;
  bindMenu();
  const prev = g;
  g = { track: E.buildTrack(c, false), riders: {}, teams: [] };
  const toks = (c.points.length ? c.points : autoPts).map((p) => ({ ...p, left: E.pilePoints(p) }));
  const allSq = [...Array(g.track.finish - E.START_ZONE + 1)].map((_, k) => k + E.START_ZONE);
  drawBoard({ game: g, labels: true, clash: chk.clashTile, tokens: toks,
    highlight: mode === 'points' ? allSq : sel != null && tiles[sel] && tiles[sel].k !== 'finish' ? tileSquares(sel) : [],
    scrollTo: sel != null && tiles[sel] && tiles[sel].k !== 'finish' ? tileSquares(sel)[0] : ui.edFocus ?? 0,
    onSquare: mode === 'points' ? (pos) => {
      const i = c.points.findIndex((p) => p.pos === pos);
      const cur = i < 0 ? 0 : POINT_CYCLE.findIndex((x) => x && x[0] === c.points[i].side && x[1] === c.points[i].size);
      const nx = POINT_CYCLE[(cur + 1) % POINT_CYCLE.length];
      if (i >= 0) c.points.splice(i, 1);
      if (nx) c.points.push({ pos, side: nx[0], size: nx[1] });
      ui.edFocus = pos;
      ui.selPt = nx ? pos : null;
      rerender();
    } : null });
  g = prev;
  const rerender = () => { const y = window.scrollY; const wrap = document.querySelector('.boardwrap'); const sx = wrap?.scrollLeft, sy = wrap?.scrollTop; renderEditor(); window.scrollTo(0, y); const w2 = document.querySelector('.boardwrap'); if (w2 && mode === 'points' && ui.edMode === 'points') w2.scrollTo(sx, sy); };
  const shiftPoints = (fromSq, delta) => {
    c.points = c.points.filter((p) => delta >= 0 || p.pos < fromSq || p.pos >= fromSq - delta).map((p) => (p.pos >= fromSq ? { ...p, pos: p.pos + delta } : p));
    if (c.refreshAt >= fromSq) c.refreshAt = Math.max(fromSq, c.refreshAt + delta);
  };
  document.getElementById('cname').oninput = (e) => { c.name = e.target.value; };
  document.getElementById('cext').onchange = (e) => { c.extended = e.target.checked; rerender(); };
  document.getElementById('csr').onchange = (e) => { c.stageRace = e.target.checked; rerender(); };
  const slot = document.getElementById('cslot');
  if (slot) slot.onchange = () => { const v = Math.floor(+slot.value); c.slot = slot.value !== '' && v >= 1 && v <= 21 ? v : undefined; slot.value = c.slot ?? ''; };
  app.querySelectorAll('[data-pt]').forEach((el) => el.addEventListener('click', () => { const pos = +el.dataset.pt; ui.selPt = ui.selPt === pos ? null : pos; ui.edFocus = pos; rerender(); }));
  if (selPt) {
    const setPts = (v) => { if (E.validPts(v) && v.join() !== E.DEFAULT_PTS[selPt.size === 'major' ? 'major' : 'minor'].join()) selPt.pts = v; else delete selPt.pts; rerender(); };
    app.querySelectorAll('[data-pv]').forEach((el) => el.addEventListener('change', () => { const v = E.pilePoints(selPt); v[+el.dataset.pv] = Math.max(0, Math.min(50, Math.floor(+el.value) || 0)); setPts(v); }));
    document.getElementById('ptDouble').onclick = () => setPts(E.pilePoints(selPt).map((x) => Math.min(50, x * 2)));
    document.getElementById('ptNormal').onclick = () => setPts(null);
    document.getElementById('ptMore').onclick = () => { const v = E.pilePoints(selPt); setPts([...v, Math.max(0, (v.at(-1) || 1) - 1)].slice(0, 5)); };
    document.getElementById('ptLess').onclick = () => setPts(E.pilePoints(selPt).slice(0, -1));
  }
  const up = document.getElementById('usePts');
  if (up) up.onclick = () => { c.points = autoPts.map((p) => ({ pos: p.pos, side: p.side, size: p.size })); rerender(); };
  const fs = document.getElementById('finSwap');
  if (fs) fs.onclick = () => { const list = codes.slice(); list[list.length - 1] = finSwap; try { setCodes(list); rerender(); } catch (err) { document.getElementById('edMsg').textContent = err.message; } };
  app.querySelectorAll('[data-mode]').forEach((el) => el.addEventListener('click', () => { ui.edMode = el.dataset.mode; ui.pick = null; ui.selPt = null; rerender(); }));
  app.querySelectorAll('[data-tile]').forEach((el) => el.addEventListener('click', () => { ui.selTile = +el.dataset.tile === sel ? null : +el.dataset.tile; rerender(); }));
  app.querySelectorAll('[data-side]').forEach((el) => el.addEventListener('click', (e) => { e.stopPropagation(); const t = tiles[+el.dataset.side]; t.side = t.side === 'A' ? 'B' : 'A'; ui.selTile = +el.dataset.side; rerender(); }));
  app.querySelectorAll('[data-turn]').forEach((el) => el.addEventListener('click', (e) => { e.stopPropagation(); const t = tiles[+el.dataset.turn]; E.setTurn(t, t.turn === 'L' ? 'R' : 'L'); ui.selTile = +el.dataset.turn; rerender(); }));
  app.querySelectorAll('[data-mv]').forEach((el) => el.addEventListener('click', (e) => {
    e.stopPropagation();
    const [i, d] = el.dataset.mv.split(':').map(Number);
    [tiles[i], tiles[i + d]] = [tiles[i + d], tiles[i]];
    ui.selTile = i + d;
    rerender();
  }));
  app.querySelectorAll('[data-del]').forEach((el) => el.addEventListener('click', (e) => {
    e.stopPropagation();
    const i = +el.dataset.del;
    const sqs = tileSquares(i);
    shiftPoints(sqs[0], -sqs.length);
    tiles.splice(i, 1);
    ui.selTile = null;
    rerender();
  }));
  app.querySelectorAll('[data-fin]').forEach((el) => el.addEventListener('click', () => { tiles[tiles.findIndex((t) => t.k === 'finish')].t = [el.dataset.fin]; rerender(); }));
  app.querySelectorAll('[data-add]').forEach((el) => el.addEventListener('click', () => { ui.pick = el.dataset.add; rerender(); }));
  app.querySelectorAll('[data-pick]').forEach((el) => el.addEventListener('click', () => {
    const [pc, side] = el.dataset.pick.split(':');
    const f = tiles.findIndex((t) => t.k === 'finish');
    const at = sel != null && sel < f ? sel + 1 : f < 0 ? tiles.length : f;
    const t = E.boxTile(+pc, side, 'L');
    const isRa = E.BOX[+pc - 1].s === 'O';
    const startSq = at < tiles.length && tiles[at].k !== 'finish' ? tileSquares(at)[0] : (at > 0 ? tileSquares(at - 1).at(-1) + 1 : E.START_ZONE);
    shiftPoints(startSq, E.tileInfo(t).ter.length);
    tiles.splice(at, 0, t);
    // Pick the turn that keeps the road clear, if one does.
    if (!isRa && E.SHAPES[E.tileInfo(t).s].deg && E.checkCourse(tiles, c.extended).clashTile >= 0) { t.turn = 'R'; if (E.checkCourse(tiles, c.extended).clashTile >= 0) t.turn = 'L'; }
    ui.selTile = at;
    ui.pick = null;
    rerender();
  }));
  app.querySelectorAll('[data-flip]').forEach((el) => el.addEventListener('click', (e) => {
    e.stopPropagation();
    const i = +el.dataset.flip;
    const sides = E.tileSides(codes[i]);
    const list = codes.slice(); list[i] = sides[(sides.indexOf(codes[i]) + 1) % sides.length];
    try { setCodes(list); ui.selTile = i; rerender(); } catch (err) { document.getElementById('edMsg').textContent = err.message; }
  }));
  app.querySelectorAll('[data-tcpick]').forEach((el) => el.addEventListener('click', () => {
    const code = el.dataset.tcpick; const d = E.TILESET[code];
    if (!d) return;
    const list = codes.slice();
    const hasStart = list.length && E.TILESET[list[0]].s === 'start';
    let at;
    if (d.s === 'start') { if (hasStart) list[0] = code; else list.unshift(code); at = 0; }
    else if (d.s === 'finish') { list[list.length - 1] = code; at = list.length - 1; }
    else {
      at = sel != null && sel < list.length - 1 ? sel + 1 : list.length - 1;
      if (hasStart && at < 1) at = 1;
      const startSq = at < list.length - 1 ? tileSquares(at)[0] : (at > 0 ? tileSquares(at - 1).at(-1) + 1 : E.START_ZONE);
      shiftPoints(startSq, d.ter.length);
      list.splice(at, 0, code);
    }
    try { setCodes(list); ui.selTile = at; ui.pick = null; rerender(); } catch (err) { document.getElementById('edMsg').textContent = err.message; }
  }));
  const pc = document.getElementById('pickClose');
  if (pc) pc.onclick = () => { ui.pick = null; rerender(); };
  const cp = document.getElementById('clearPts');
  if (cp) cp.onclick = () => { c.points = []; rerender(); };
  const tcb = document.getElementById('tcRebuild');
  if (tcb) tcb.onclick = () => {
    try { c.tiles = E.parseTileCodes(document.getElementById('tcEdit').value); c.points = []; ui.selTile = null; rerender(); }
    catch (err) { document.getElementById('edMsg').textContent = err.message; }
  };
  const un = document.getElementById('untangle');
  if (un) un.onclick = () => {
    const laid = E.autoTurns(tiles, Math.random, { maxW: 26, maxH: 20 }) || E.autoTurns(tiles, Math.random, { maxW: 40, maxH: 30, budget: 80000 });
    if (laid) { c.tiles = tcMode ? E.parseTileCodes(E.tileCodesOf(laid)) : laid; rerender(); }
    else document.getElementById('edMsg').textContent = 'No layout without crossings was found for these pieces. Try moving a straight or adding a curve.';
  };
  const finish = (selectIt) => {
    const list = myCourses().filter((x) => x.id !== c.id);
    const clean = { id: c.id, name: (c.name || '').trim() || 'My course', blurb: c.blurb || 'Custom course.', tiles: c.tiles, extended: !!c.extended, ...(c.points.length ? { points: c.points } : {}),
      ...(c.tt ? { tt: c.tt } : {}), ...(c.extended && c.refreshAt >= 0 ? { refreshAt: c.refreshAt } : {}), ...(c.stageRace ? { stageRace: true, ...(Number.isInteger(c.slot) ? { slot: c.slot } : {}) } : {}) };
    if (selectIt) { list.push(clean); saveCourses(list); ui.setup.trackId = clean.id; }
    else saveCourses(list);
    if (!selectIt && ui.setup.trackId === c.id) ui.setup.trackId = 'riverside';
    saveSetup(ui.setup);
    leaveEditor();
  };
  document.getElementById('saveC').onclick = () => finish(true);
  document.getElementById('shareC').onclick = () => showCode({ ...c, name: c.name || 'My course' }, document.getElementById('codeBox'));
  document.getElementById('backC').onclick = leaveEditor;
  const del = document.getElementById('delC');
  if (del) del.onclick = () => { if (del.dataset.armed) finish(false); else { del.dataset.armed = '1'; del.textContent = 'Tap again to delete'; } };
}

// Back to wherever the editor was opened from (the course picker or the workshop).
function leaveEditor() {
  const r = ui.ret || { screen: 'setup', step: 2 };
  if (r.screen === 'courses') go('courses', { setup: ui.setup, ret: r.ret });
  else go('setup', { setup: ui.setup, step: r.step });
}

function tileSquares(i) {
  const tiles = ui.course.tiles;
  let start = E.START_ZONE;
  for (let k = 0; k < i; k++) start += tiles[k].k === 'finish' ? 0 : E.tileInfo(tiles[k]).ter.length;
  return [...E.tileInfo(tiles[i]).ter].map((_, j) => start + j);
}

window.addEventListener('resize', () => { if (document.getElementById('board') && ui.screen !== 'reveal' && ui.screen !== 'editor') render(); });
if ('serviceWorker' in navigator) {
  // When an update has been downloaded and takes over, reload once so the new version shows straight away (not mid-race).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !g) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('./sw.js').then((reg) => reg.update()).catch(() => {});
}

render();
onlineFromPage();
