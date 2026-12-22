// Two-phone links. On the same Wi-Fi, the phones talk directly over a WebRTC data channel: nothing goes through
// a server, and each phone shows its connection details as a QR code for the other to scan (Link).
// Anywhere else, they meet through public relays using a short game code (OnlineLink).
import { qrcode } from './qr.js';

// ---------- Pairing codes ----------
// A browser's connection offer is a long block of text. Only a few parts of it matter for a local data
// channel (the ICE login, the certificate fingerprint and the local addresses), so the code carries just
// those and the other phone rebuilds the rest. That keeps the QR code small enough to scan easily.
const CODE_TAG = 'FKL1';

export function packDesc(desc) {
  const sdp = desc.sdp;
  const pick = (re) => (sdp.match(re) || [])[1];
  const ufrag = pick(/^a=ice-ufrag:(\S+)/m);
  const pwd = pick(/^a=ice-pwd:(\S+)/m);
  const fp = pick(/^a=fingerprint:sha-256 (\S+)/m);
  const setup = pick(/^a=setup:(\S+)/m) || (desc.type === 'offer' ? 'actpass' : 'active');
  if (!ufrag || !pwd || !fp) throw new Error('Could not read the connection details');
  const cands = [];
  for (const m of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gm)) {
    const c = `${m[1]} ${m[2]}`;
    if (!cands.includes(c)) cands.push(c);
  }
  const fpHex = fp.replace(/:/g, '');
  return [CODE_TAG, desc.type === 'offer' ? 'o' : 'a', { actpass: 'x', active: 'c', passive: 'p' }[setup] || 'x', ufrag, pwd, fpHex, cands.join(',')].join('|');
}

export function unpackDesc(code) {
  const parts = String(code || '').trim().split('|');
  if (parts.length !== 7 || parts[0] !== CODE_TAG) throw new Error("That isn't a Final Kilometer pairing code");
  const [, t, s, ufrag, pwd, fpHex, cl] = parts;
  if (!/^[A-Za-z0-9+/]{4,256}$/.test(ufrag) || !/^[A-Za-z0-9+/]{22,256}$/.test(pwd) || !/^[0-9A-Fa-f]{64}$/.test(fpHex)) throw new Error('The pairing code is damaged');
  const setup = { x: 'actpass', c: 'active', p: 'passive' }[s];
  if (!setup) throw new Error('The pairing code is damaged');
  const cands = cl ? cl.split(',') : [];
  const lines = [
    'v=0', `o=- ${Date.now()} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  ];
  cands.forEach((c, i) => {
    const [addr, port] = c.split(' ');
    if (!/^[0-9A-Za-z.:%-]{2,80}$/.test(addr) || !/^\d{1,5}$/.test(port)) throw new Error('The pairing code is damaged');
    lines.push(`a=candidate:${i + 1} 1 udp ${2122260223 - i} ${addr} ${port} typ host generation 0`);
  });
  lines.push(`a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, 'a=ice-options:trickle',
    `a=fingerprint:sha-256 ${fpHex.toUpperCase().match(/../g).join(':')}`, `a=setup:${setup}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144');
  return { type: t === 'o' ? 'offer' : 'answer', sdp: `${lines.join('\r\n')}\r\n`, candidates: cands.length };
}

export function qrSvg(text, px = 260) {
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="Pairing code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// ---------- Camera scanning ----------
// Chrome on Android reads QR codes natively (BarcodeDetector), so no scanning library is needed.
export const canScan = () => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

let camStream = null;
// Opening the camera early also matters for the connection: while a page has camera access, Chrome lists the
// phone's real local address instead of a hidden one, which some hotspots can't look up.
export async function openCamera() {
  if (camStream && camStream.active) return camStream;
  camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  return camStream;
}
export function closeCamera() {
  if (camStream) camStream.getTracks().forEach((t) => t.stop());
  camStream = null;
}

// Shows the camera in `video` and resolves with the first pairing code it sees. `stop()` cancels.
export function scanInto(video) {
  let stopped = false;
  const promise = (async () => {
    const stream = await openCamera();
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    video.muted = true;
    await video.play().catch(() => {});
    const det = new window.BarcodeDetector({ formats: ['qr_code'] });
    while (!stopped) {
      try {
        const found = await det.detect(video);
        const hit = found.map((f) => f.rawValue).find((v) => v.startsWith(`${CODE_TAG}|`));
        if (hit) return hit;
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    return null;
  })();
  return { promise, stop: () => { stopped = true; } };
}

// ---------- The link ----------
const CHUNK = 12000;

export class Link {
  constructor(role) {
    this.role = role; // 'host' sets the race up; 'guest' joins it
    this.pc = null;
    this.dc = null;
    this.open = false;
    this.onmessage = () => {};
    this.onstatus = () => {};
    this.parts = new Map();
    this.lastHeard = 0;
    this.timer = null;
  }

  async _gather() {
    const pc = this.pc;
    if (pc.iceGatheringState !== 'complete') {
      await new Promise((res) => {
        const t = setTimeout(res, 4000);
        pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
      });
    }
    return packDesc(pc.localDescription);
  }

  _newPc() {
    this.close(true);
    // No STUN or TURN servers: the phones are on the same local network and may have no internet at all.
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.pc.addEventListener('connectionstatechange', () => {
      const s = this.pc?.connectionState;
      if (s === 'failed' || s === 'closed') this._down();
    });
    this.pc.addEventListener('datachannel', (e) => this._wire(e.channel));
  }

  _wire(dc) {
    this.dc = dc;
    dc.addEventListener('open', () => {
      this.open = true;
      this.lastHeard = Date.now();
      clearInterval(this.timer);
      this.timer = setInterval(() => {
        if (!this.open) return;
        if (Date.now() - this.lastHeard > 15000) { this._down(); return; }
        this._raw({ t: 'ping' });
      }, 3000);
      this.onstatus('open');
    });
    dc.addEventListener('close', () => this._down());
    dc.addEventListener('message', (e) => this._recv(e.data));
  }

  _down() {
    if (!this.open && !this.dc) return;
    const was = this.open;
    this.open = false;
    clearInterval(this.timer);
    this.dc = null;
    if (was) this.onstatus('closed');
  }

  // Host, step 1: make the code the other phone scans.
  async makeOffer() {
    this._newPc();
    this._wire(this.pc.createDataChannel('fk', { ordered: true }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    return this._gather();
  }

  // Guest: read the host's code and make the reply code.
  async acceptOffer(code) {
    const offer = unpackDesc(code);
    if (offer.type !== 'offer') throw new Error("That's a reply code. Scan the code on the host's phone.");
    this._newPc();
    await this.pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    return this._gather();
  }

  // Host, step 2: read the guest's reply. The link opens a moment later.
  async acceptAnswer(code) {
    const ans = unpackDesc(code);
    if (ans.type !== 'answer') throw new Error("That's your own code. Scan the code on the other phone.");
    if (!this.pc || this.pc.signalingState !== 'have-local-offer') throw new Error('Start again: make a new code first');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: ans.sdp });
  }

  _raw(obj) {
    if (!this.dc || this.dc.readyState !== 'open') return false;
    try { this.dc.send(JSON.stringify(obj)); return true; } catch { return false; }
  }

  send(msg) {
    const s = JSON.stringify(msg);
    const id = Math.random().toString(36).slice(2, 9);
    const n = Math.ceil(s.length / CHUNK) || 1;
    for (let i = 0; i < n; i++) if (!this._raw({ t: 'part', id, i, n, d: s.slice(i * CHUNK, (i + 1) * CHUNK) })) return false;
    return true;
  }

  _recv(data) {
    this.lastHeard = Date.now();
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || m.t !== 'part' || typeof m.d !== 'string' || !(m.n >= 1 && m.n <= 500) || !(m.i >= 0 && m.i < m.n)) return;
    if (m.n === 1) { this._deliver(m.d); return; }
    const p = this.parts.get(m.id) || [];
    p[m.i] = m.d;
    this.parts.set(m.id, p);
    if (p.filter((x) => x != null).length === m.n) { this.parts.delete(m.id); this._deliver(p.join('')); }
  }

  _deliver(s) {
    let msg;
    try { msg = JSON.parse(s); } catch { return; }
    if (msg && typeof msg === 'object') this.onmessage(msg);
  }

  close(quiet = false) {
    const was = this.open;
    this.open = false;
    clearInterval(this.timer);
    try { this.dc?.close(); } catch {}
    try { this.pc?.close(); } catch {}
    this.dc = null;
    this.pc = null;
    if (was && !quiet) this.onstatus('closed');
  }
}

// ---------- Online play with a game code ----------
// When the phones aren't on the same Wi-Fi, their moves go through free public message relays (MQTT brokers).
// Mobile networks often block direct phone-to-phone connections, so a relay is the dependable way across.
// Both phones connect to every relay and send everything through each one, so any one of them is enough.
// Relays are public, so everything is encrypted with a key made from the game code before it leaves the phone.
export const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];

// No 0/O, 1/I/L or other look-alikes, and no vowels, so codes are easy to read out and never spell a word.
const CODE_CHARS = '23456789BCDFGHJKMNPQRSTVWXZ';
export const CODE_LEN = 6;
export function newGameCode() {
  let s = '';
  while (s.length < CODE_LEN) {
    const b = crypto.getRandomValues(new Uint8Array(1))[0];
    if (b < 243) s += CODE_CHARS[b % 27]; // 243 = 9 × 27, so every character is equally likely
  }
  return s;
}
// Tidies what was typed or pasted (spaces, dashes, lower case, or a whole join link). Null if it isn't a code.
export function readGameCode(text) {
  const t = String(text || '');
  const s = (t.match(/#join=([^&\s]+)/) || [, t])[1].toUpperCase().replace(/[\s-]/g, '');
  return s.length === CODE_LEN && [...s].every((c) => CODE_CHARS.includes(c)) ? s : null;
}
export const showGameCode = (c) => `${c.slice(0, 3)} ${c.slice(3)}`;

const enc = new TextEncoder();
const dec = new TextDecoder();
const randomId = () => [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(36).padStart(2, '0')).join('');

async function codeKeys(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('final-kilometer-online-1'), iterations: 300000 }, base, 384));
  return {
    key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']),
    room: [...bits.slice(32)].map((b) => b.toString(16).padStart(2, '0')).join(''),
  };
}
const squeeze = async (bytes, Way) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Way('deflate-raw'))).arrayBuffer());

// Just enough of MQTT 3.1.1 to join one topic and send to another.
class Relay {
  constructor(url, sub, onpacket, onstate) {
    Object.assign(this, { url, sub, onpacket, onstate, ready: false, ws: null, wait: 1000, stopped: false });
    this.connect();
  }

  connect() {
    if (this.stopped || this.ws) return;
    clearTimeout(this.retry);
    let ws;
    try { ws = new WebSocket(this.url, 'mqtt'); } catch { return; }
    this.ws = ws;
    this.buf = new Uint8Array(0);
    ws.binaryType = 'arraybuffer';
    this.giveUp = setTimeout(() => this._lost(ws), 10000);
    ws.onopen = () => this._send(0x10, [0, 4, ...enc.encode('MQTT'), 4, 2, 0, 60, ...this._str(`fk${randomId()}`)]);
    ws.onmessage = (e) => { if (this.ws === ws) this._read(new Uint8Array(e.data)); };
    ws.onclose = () => this._lost(ws);
    ws.onerror = () => this._lost(ws);
  }

  _lost(ws) {
    if (this.ws !== ws) return;
    clearTimeout(this.giveUp);
    this.ws = null;
    const was = this.ready;
    this.ready = false;
    try { ws.close(); } catch {}
    if (this.stopped) return;
    this.retry = setTimeout(() => this.connect(), this.wait);
    this.wait = Math.min(this.wait * 2, 30000);
    if (was) this.onstate();
  }

  _str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }

  _send(type, head, payload = new Uint8Array(0)) {
    if (this.ws?.readyState !== 1) return;
    let n = head.length + payload.length;
    const start = [type];
    do { const b = n % 128; n = (n - b) / 128; start.push(n ? b | 128 : b); } while (n);
    const out = new Uint8Array(start.length + head.length + payload.length);
    out.set(start); out.set(head, start.length); out.set(payload, start.length + head.length);
    try { this.ws.send(out); } catch {}
  }

  publish(topic, payload) { if (this.ready) this._send(0x30, this._str(topic), payload); }

  _read(bytes) {
    const all = new Uint8Array(this.buf.length + bytes.length);
    all.set(this.buf); all.set(bytes, this.buf.length);
    let at = 0;
    for (;;) {
      let len = 0, mul = 1, i = at + 1, b = 128;
      while (i < all.length && i < at + 5 && b & 128) { b = all[i++]; len += (b & 127) * mul; mul *= 128; }
      if (b & 128 || i + len > all.length) break;
      this._packet(all[at], all.subarray(i, i + len));
      at = i + len;
    }
    this.buf = all.slice(at);
    if (this.buf.length > 1000000) this._lost(this.ws);
  }

  _packet(type, body) {
    const kind = type >> 4;
    if (kind === 2) {
      if (body[1] !== 0) { this._lost(this.ws); return; }
      this._send(0x82, [0, 1, ...this._str(this.sub), 0]);
    } else if (kind === 9) {
      if (body[2] === 0x80) { this._lost(this.ws); return; }
      clearTimeout(this.giveUp);
      this.ready = true;
      this.wait = 1000;
      this.onstate();
    } else if (kind === 3) {
      this.onpacket(body.slice(2 + (body[0] << 8 | body[1]) + (type & 6 ? 2 : 0)));
    }
  }

  // Android can leave a dead connection looking open after the phone has slept, so start a fresh one.
  refresh() {
    clearTimeout(this.retry);
    this.wait = 1000;
    const ws = this.ws;
    this.ws = null;
    this.ready = false;
    clearTimeout(this.giveUp);
    try { ws?.close(); } catch {}
    this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    clearTimeout(this.giveUp);
    try { this.ws?.close(); } catch {}
  }
}

const BEAT = 5000; // how often each phone says it's still there
const GONE = 17000; // no word for this long: the other phone has dropped out
const RESEND = 3000;

// Same shape as Link (open, send, close, onmessage, onstatus), so the race code doesn't care which it has.
// Messages are numbered, acknowledged and resent until they arrive, so a phone that loses signal or switches
// to another app for a while catches up by itself.
export class OnlineLink {
  constructor(role, code, me, relays = RELAYS) {
    Object.assign(this, { role, code, me, online: true, open: false, relayUp: false, full: false, onmessage: () => {}, onstatus: () => {} });
    this.sid = randomId();
    this.peer = null; // { sid, me } of the other phone
    this.old = new Set(); // sessions the other phone has replaced, so late packets from them are ignored
    this.lastHeard = 0;
    this.out = []; // sent but not yet acknowledged: { n, msg, at }
    this.nextOut = 1;
    this.gotIn = 0;
    this.early = new Map();
    this.inbox = Promise.resolve();
    this.outbox = Promise.resolve();
    this.closed = false;
    this._wake = () => { if (document.visibilityState === 'visible' && !this.closed && Date.now() - this.lastTick > 8000) this.relays?.forEach((r) => r.refresh()); };
    this._net = () => { if (!this.closed) this.relays?.forEach((r) => r.refresh()); };
    this.lastTick = Date.now();
    document.addEventListener('visibilitychange', this._wake);
    window.addEventListener('online', this._net);
    this.started = this._start(relays);
  }

  async _start(relays) {
    this.keys = await codeKeys(this.code);
    if (this.closed) return;
    const topic = (r) => `fk1/${this.keys.room}/${r}`;
    this.toTopic = topic(this.role === 'host' ? 'guest' : 'host');
    this.relays = relays.map((u) => new Relay(u, topic(this.role), (p) => { this.inbox = this.inbox.then(() => this._recv(p)).catch(() => {}); }, () => this._relayState()));
    this.timer = setInterval(() => this._tick(), 1000);
  }

  _relayState() {
    const up = this.relays?.some((r) => r.ready) || false;
    if (up) this._post({ k: 'hi' });
    if (up !== this.relayUp) { this.relayUp = up; this.onstatus('relay'); }
  }

  _tick() {
    const now = Date.now();
    // A long gap between ticks means this phone was asleep: give the other one a chance to be heard again.
    if (now - this.lastTick > 8000) { this.lastTick = now; if (document.visibilityState === 'visible') this._net(); return; }
    this.lastTick = now;
    if (this.open && now - this.lastHeard > GONE) { this.open = false; this.onstatus('closed'); }
    if (now - (this.lastBeat || 0) >= BEAT) this._post({ k: 'hi' });
    if (this.open) for (const o of this.out) if (now - o.at > RESEND) { o.at = now; this._post({ k: 'msg', n: o.n, d: o.msg }); }
  }

  _post(o) {
    if (!this.relays?.some((r) => r.ready)) return this.outbox;
    if (o.k === 'hi') this.lastBeat = Date.now();
    const body = JSON.stringify({ ...o, sid: this.sid, me: this.me, to: o.to || this.peer?.sid || null, ack: this.gotIn });
    this.outbox = this.outbox.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(this.toTopic) }, this.keys.key, await squeeze(enc.encode(body), CompressionStream)));
      const p = new Uint8Array(12 + ct.length);
      p.set(iv); p.set(ct, 12);
      this.relays.forEach((r) => r.publish(this.toTopic, p));
    }).catch(() => {});
    return this.outbox;
  }

  async _recv(p) {
    let m;
    try {
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.slice(0, 12), additionalData: enc.encode(`fk1/${this.keys.room}/${this.role}`) }, this.keys.key, p.slice(12));
      m = JSON.parse(dec.decode(await squeeze(new Uint8Array(pt), DecompressionStream)));
    } catch { return; }
    if (this.closed || !m || typeof m.sid !== 'string' || typeof m.me !== 'string' || this.old.has(m.sid)) return;
    if (m.k === 'full') { if (m.to === this.sid && !this.open) { this.full = true; this.onstatus('full'); } return; }
    if (this.peer?.sid !== m.sid) {
      if (m.k === 'bye') return;
      // Someone new. The same phone reopening the game takes its place back at once; a different phone only gets
      // in when nobody is playing.
      if (this.peer && this.peer.me !== m.me && Date.now() - this.lastHeard < GONE) { if (this.role === 'host') this._post({ k: 'full', to: m.sid }); return; }
      if (this.peer) this.old.add(this.peer.sid);
      this.peer = { sid: m.sid, me: m.me };
      this.out = []; this.nextOut = 1; this.gotIn = 0; this.early.clear();
      this.open = false;
      this.lastHeard = Date.now();
      this._post({ k: 'hi' });
    }
    this.lastHeard = Date.now();
    if (m.k === 'bye') {
      this.old.add(m.sid);
      this.peer = null;
      this.out = [];
      if (this.open) { this.open = false; this.onstatus('closed'); }
      return;
    }
    if (m.to !== this.sid) return; // it hasn't heard this phone yet
    this.full = false;
    this.out = this.out.filter((o) => o.n > m.ack);
    if (!this.open) { this.open = true; this._post({ k: 'hi' }); this.onstatus('open'); }
    if (m.k !== 'msg' || !Number.isInteger(m.n)) return;
    if (m.n > this.gotIn && m.n < this.gotIn + 200) this.early.set(m.n, m.d);
    const ready = [];
    while (this.early.has(this.gotIn + 1)) { this.gotIn += 1; ready.push(this.early.get(this.gotIn)); this.early.delete(this.gotIn); }
    clearTimeout(this.ackSoon);
    this.ackSoon = setTimeout(() => this._post({ k: 'hi' }), 60);
    for (const d of ready) if (d && typeof d === 'object') { try { this.onmessage(d); } catch (e) { console.error(e); } }
  }

  // Works while the other phone is briefly away too: the message waits for it.
  get canQueue() { return !!this.peer && !this.closed; }

  send(msg) {
    if (!this.canQueue) return false;
    const o = { n: this.nextOut++, msg: JSON.parse(JSON.stringify(msg)), at: Date.now() };
    this.out.push(o);
    this._post({ k: 'msg', n: o.n, d: o.msg });
    return true;
  }

  close(quiet = false) {
    if (this.closed) return;
    const was = this.open;
    this.closed = true;
    this.open = false;
    clearInterval(this.timer);
    clearTimeout(this.ackSoon);
    document.removeEventListener('visibilitychange', this._wake);
    window.removeEventListener('online', this._net);
    const stop = () => setTimeout(() => this.relays?.forEach((r) => r.stop()), 300);
    this._post({ k: 'bye' }).then(stop);
    if (was && !quiet) this.onstatus('closed');
  }
}

// Keeps the screen awake during a two-phone race, so neither phone sleeps and drops the link.
let lock = null;
export async function keepAwake(on) {
  try {
    if (on && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}
