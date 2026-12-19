// Two-phone link. The phones talk directly over a WebRTC data channel on the same Wi-Fi or phone hotspot.
// Nothing goes through a server: each phone shows its connection details as a QR code and the other scans it.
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

// ---------- Android app: Nearby Connections ----------
// In the Android app the phones find each other over Bluetooth and Wi-Fi Direct (Google Nearby Connections),
// which works in airplane mode with no Wi-Fi network or hotspot. Same message format as the WebRTC link.
const cap = () => window.Capacitor;
export const hasNearby = () => !!(cap()?.isNativePlatform?.() || cap()?.platform === 'android') && typeof cap()?.nativePromise === 'function';

export class NearbyLink extends Link {
  // plugin: 'Nearby' (Bluetooth / Wi-Fi Direct) or 'Lan' (the host runs a hotspot, the guest joins it)
  constructor(role, plugin = 'Nearby') {
    super(role);
    this.plugin = plugin;
    const nb = (method, opts = {}) => cap().nativePromise(plugin, method, opts);
    this.nb = nb;
    this.found = new Map();
    this.onfound = () => {};
    this.onerror = () => {};
    this.subs = [];
    const on = (ev, fn) => this.subs.push(cap().nativeCallback(plugin, 'addListener', { eventName: ev }, (data) => fn(data || {})));
    on('found', (d) => { if (d.id) { this.found.set(d.id, String(d.name || 'Phone')); this.onfound(); } });
    on('lost', (d) => { this.found.delete(d.id); this.onfound(); });
    on('connected', () => {
      this.open = true;
      this.lastHeard = Date.now();
      clearInterval(this.timer);
      this.timer = setInterval(() => {
        if (!this.open) return;
        if (Date.now() - this.lastHeard > 20000) { this._down(); return; }
        this._raw({ t: 'ping' });
      }, 4000);
      this.onstatus('open');
    });
    on('disconnected', () => this._down());
    on('message', (d) => { if (typeof d.data === 'string') this._recv(d.data); });
    on('error', (d) => this.onerror(String(d.message || 'Connection problem')));
  }
  _down() {
    const was = this.open;
    this.open = false;
    clearInterval(this.timer);
    if (was) this.onstatus('closed');
  }
  async start(name) {
    if (this.plugin === 'Lan') { await this.nb(this.role === 'host' ? 'host' : 'join', {}); return; }
    await this.nb('ensurePermissions');
    if (this.role === 'host') await this.nb('host', { name });
    else await this.nb('join');
  }
  async connectTo(id, name) { await this.nb('connect', { id, name }); }
  _raw(obj) {
    if (!this.open) return false;
    this.nb('send', { data: JSON.stringify(obj) }).catch(() => {});
    return true;
  }
  close(quiet = false) {
    const was = this.open;
    this.open = false;
    clearInterval(this.timer);
    this.nb('stop').catch(() => {});
    for (const id of this.subs) { try { cap().nativeCallback(this.plugin, 'removeListener', { callbackId: id, eventName: '' }, () => {}); } catch {} }
    this.subs = [];
    if (was && !quiet) this.onstatus('closed');
  }
}
