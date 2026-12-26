const express = require('express');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const QR = require('qrcode');
const ytm = require('./music');
const { findLyrics, romanize, setSubtitleSource } = require('./lyrics');
const S = require('./security');
const tunnel = require('./tunnel');

const ROOT = __dirname;
const BIN = process.env.TONEA_BIN ? path.resolve(process.env.TONEA_BIN) : path.join(ROOT, 'bin');   // instalada: junto al programa
// TONEA_DOWNLOADS y TONEA_DATA permiten usar otras carpetas (p. ej. para pruebas).
const DL = path.resolve(process.env.TONEA_DOWNLOADS || path.join(ROOT, 'downloads'));
const DATA = path.resolve(process.env.TONEA_DATA || path.join(ROOT, 'data'));

// Carga opcional de variables desde .env (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PORT, HOST…)
try {
  const envFile = [path.join(ROOT, '.env'), path.join(ROOT, 'env.produccion')].find(f => fs.existsSync(f)) || path.join(ROOT, '.env');
  for (const l of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* sin .env */ }

const EXE = process.platform === 'win32' ? '.exe' : '';
// En la app de Android (android.js), yt-dlp es el de la librería youtubedl-android: se ejecuta con su Python
// (TONEA_YTDLP = { cmd, pre, env }), con QuickJS como intérprete de JavaScript y con su ffmpeg. Las fichas, carátulas
// y letras van a TONEA_META_DIR para no llenar de .json y .jpg la carpeta de música del teléfono.
const YT_ANDROID = process.env.TONEA_YTDLP ? JSON.parse(process.env.TONEA_YTDLP) : null;
// En Windows se prefiere yt-dlp «sin empaquetar» (bin/yt-dlp/yt-dlp.exe): el de un solo archivo se descomprime entero
// cada vez que se ejecuta y tarda ~1,9 s en arrancar; este, ~0,7 s. Si no está, se usa bin/yt-dlp.exe.
const YTDLP_DIR = path.join(BIN, 'yt-dlp');
const ytdlpPath = () => (YT_ANDROID ? YT_ANDROID.pre[YT_ANDROID.pre.length - 1]
  : EXE && fs.existsSync(path.join(YTDLP_DIR, 'yt-dlp.exe')) ? path.join(YTDLP_DIR, 'yt-dlp.exe') : path.join(BIN, 'yt-dlp' + EXE));
let YTDLP = ytdlpPath();
const ytdlpIsDir = () => !YT_ANDROID && YTDLP.startsWith(YTDLP_DIR + path.sep);
const FFMPEG_DIR = process.env.TONEA_FFMPEG_DIR || BIN;
const META = process.env.TONEA_META_DIR ? path.resolve(process.env.TONEA_META_DIR) : '';
if (META) fs.mkdirSync(META, { recursive: true });
// orden, argumentos y entorno para ejecutar yt-dlp
const ytExec = args => (YT_ANDROID ? [YT_ANDROID.cmd, [...YT_ANDROID.pre, ...args], { ...process.env, ...YT_ANDROID.env }] : [YTDLP, args, process.env]);
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_PARALLEL = 2;

fs.mkdirSync(DL, { recursive: true });
S.setLogDir(DATA);

const app = express();
app.disable('x-powered-by');
app.use(S.headers);
app.use(S.sameOrigin);
app.use(express.json({ limit: '300kb' })); // las listas envían hasta 200 elementos

// ---------- sesiones (qué perfil está abierto en cada navegador) ----------
// Google solo se usa para poner nombre y foto en un perfil, con el flujo de dispositivo (ver «Vincular Google» más abajo).
const G = { id: process.env.GOOGLE_CLIENT_ID || '', secret: process.env.GOOGLE_CLIENT_SECRET || '' };
const SESS_FILE = path.join(DATA, 'sessions.json');
const SESSION_TTL = 30 * 24 * 3600 * 1000;
const b64u = b => Buffer.from(b).toString('base64url');
let sessions = {};
try { sessions = JSON.parse(fs.readFileSync(SESS_FILE, 'utf8')); } catch { /* primera vez */ }
const saveSessions = () => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(SESS_FILE, JSON.stringify(sessions)); } catch { /* sin disco */ } };
// Las sesiones se guardan por la huella de la cookie, no por la cookie: quien copie sessions.json no puede usarlas.
// (Las de antes, guardadas con la cookie tal cual, se convierten al arrancar.)
if (Object.keys(sessions).some(k => !S.isSidKey(k))) {
  for (const k of Object.keys(sessions)) if (!S.isSidKey(k)) { sessions[S.sidKey(k)] = sessions[k]; delete sessions[k]; }
  saveSessions();
}

function readCookie(req, name) {
  const c = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(name + '='));
  return c ? decodeURIComponent(c.slice(name.length + 1)) : null;
}
// ---------- perfiles locales ----------
// Cada perfil tiene nombre, color, PIN opcional y su propia carpeta. El primero que se crea se queda con la biblioteca
// que ya había (la carpeta común); los demás usan downloads/u_<id>. Con perfiles creados, el invitado usa downloads/u_guest.
const PROF_FILE = path.join(DATA, 'profiles.json');
let profiles = { list: [], lastId: null };
try { profiles = { list: [], lastId: null, ...JSON.parse(fs.readFileSync(PROF_FILE, 'utf8')) }; } catch { /* ninguno todavía */ }
const saveProfiles = () => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(PROF_FILE, JSON.stringify(profiles, null, 1)); } catch { /* sin disco */ } };
// Los tokens de YouTube de cada perfil se guardan cifrados (los de antes, en claro, se cifran al arrancar).
if (profiles.list.some(p => p.google && p.google.yt && p.google.yt.refresh)) {
  for (const p of profiles.list) { const y = p.google && p.google.yt; if (y && y.refresh) p.google.yt = { enc: S.seal({ refresh: y.refresh, access: y.access }), exp: y.exp }; }
  saveProfiles();
}
const profileById = id => profiles.list.find(p => p.id === id);
const profileDir = p => (p.dir ? path.join(DL, p.dir) : DL);
// Foto del perfil: la que se subió (data/avatars/<id>.jpg) o, si no hay, la de Google.
const AVATARS = path.join(DATA, 'avatars');
const avatarFile = p => path.join(AVATARS, p.id + '.jpg');
const pictureOf = p => (p.photo ? '/api/profiles/' + p.id + '/photo?v=' + p.photo : (p.google && p.google.picture) || '');

function getUser(req) {
  const sid = readCookie(req, 'tonea_sid'), key = sid && S.sidKey(sid), s = key && sessions[key];
  if (!s) return null;
  if (Date.now() - s.created > SESSION_TTL) { delete sessions[key]; saveSessions(); return null; }
  if (s.profile) {
    const p = profileById(s.profile);
    return p ? { id: p.id, name: p.name, color: p.color, picture: pictureOf(p), email: (p.google && p.google.email) || '', profile: true } : null;
  }
  return null;
}
// Cada perfil tiene su propia carpeta; sin perfil abierto se usa la carpeta de invitado.
function userDir(req) {
  const u = getUser(req);
  const d = u ? profileDir(profileById(u.id)) : profiles.list.length ? path.join(DL, 'u_guest') : DL;
  fs.mkdirSync(d, { recursive: true });
  return d;
}
const ownerOf = req => { const u = getUser(req); return u ? u.id : 'guest'; };
const htmlEsc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const msgPage = (title, msg) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${htmlEsc(title)}</title><body style="font-family:system-ui,sans-serif;background:#191829;color:#f2eef6;display:grid;place-items:center;min-height:100vh;margin:0"><div style="max-width:420px;padding:24px;text-align:center"><h1 style="margin:0 0 8px">${htmlEsc(title)}</h1><p style="color:#aeabc6;line-height:1.5">${htmlEsc(msg)}</p></div></body>`;

// ---------- acceso desde la red ----------
// Con HOST distinto de localhost (p. ej. 0.0.0.0 para el móvil), quien no venga de este PC necesita la clave de acceso.
// La clave sale de TONEA_TOKEN o se genera una vez y se guarda en data/token.txt. Se entrega con ?t=CLAVE y queda en una cookie.
const LOOPBACK = ['127.0.0.1', '::1', 'localhost'];
const EXPOSED = !LOOPBACK.includes(HOST);
// Túnel de Cloudflare (acceso por Internet con HTTPS): TONEA_TUNNEL=1 o --tunnel; con CLOUDFLARE_TUNNEL_TOKEN, túnel fijo.
const TUNNEL = /^(1|true|si|sí)$/i.test(process.env.TONEA_TUNNEL || '') || !!process.env.CLOUDFLARE_TUNNEL_TOKEN || !!process.env.CLOUDFLARE_TUNNEL_ID;
// La clave vive en la carpeta privada del usuario (fuera de data/, que puede ir a OneDrive). La de antes se mueve allí.
const TOKEN_FILE = path.join(S.SECRET_DIR, 'token.txt'), OLD_TOKEN_FILE = path.join(DATA, 'token.txt');
function loadToken() {
  if (process.env.TONEA_TOKEN) return process.env.TONEA_TOKEN;
  try {
    const old = fs.readFileSync(OLD_TOKEN_FILE, 'utf8').trim();
    if (old) { fs.mkdirSync(S.SECRET_DIR, { recursive: true }); fs.writeFileSync(TOKEN_FILE, old, { mode: 0o600 }); }
    fs.unlinkSync(OLD_TOKEN_FILE);
  } catch { /* no había clave antigua */ }
  return S.readOrCreate(TOKEN_FILE, () => b64u(crypto.randomBytes(24)));
}
let TOKEN = loadToken();
const sameToken = v => { const a = Buffer.from(String(v || '')), b = Buffer.from(TOKEN); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const isLocal = S.isPc;   // solo lo que llega del propio PC (lo que entra por el túnel también llega por 127.0.0.1, pero no cuenta)
const PUBLIC_PATHS = /^\/(manifest\.webmanifest|icon[^/]*)$/;
// 20 claves incorrectas en 15 minutos bloquean esa dirección 15 minutos (adivinar la clave es imposible en la práctica:
// tiene 32 caracteres aleatorios, pero así ni se intenta).
const badKey = S.limiter({ max: 20, win: 15 * 60000, block: 15 * 60000 });
app.use((req, res, next) => {
  if (isLocal(req) || PUBLIC_PATHS.test(req.path)) return next();
  const ip = S.clientIp(req), wait = badKey.blocked(ip);
  if (wait) { res.setHeader('Retry-After', String(wait)); return res.status(429).send(msgPage('Demasiados intentos', 'Este dispositivo usó muchas claves incorrectas. Espera unos minutos y vuelve a escanear el código del PC.')); }
  if (sameToken(readCookie(req, 'tonea_key'))) return next();
  if (sameToken(req.query.t)) {
    res.setHeader('Set-Cookie', `tonea_key=${encodeURIComponent(TOKEN)}; ${S.cookieAttrs(req)}; Max-Age=31536000`);
    S.logEvent('dispositivo-nuevo', req, { ua: String(req.headers['user-agent'] || '').slice(0, 120) });
    if (req.method !== 'GET' || /^\/(api|files)\//.test(req.path)) return next();
    const q = new URLSearchParams(req.query); q.delete('t');   // se quita la clave de la dirección (y se conserva lo demás)
    return res.redirect(req.path + (q.toString() ? '?' + q : ''));
  }
  if (req.query.t || readCookie(req, 'tonea_key')) S.logEvent(badKey.fail(ip) ? 'bloqueo-clave' : 'clave-incorrecta', req, { path: req.path.slice(0, 60) });
  if (req.path.startsWith('/api/') || req.path.startsWith('/files/')) return res.status(401).json({ error: 'Falta la clave de acceso de Tonea.' });
  res.status(401).send(msgPage('Acceso protegido', 'Abre Tonea con el enlace o el código QR que muestra el PC (npm run qr), o añade ?t=TU_CLAVE a la dirección.'));
});

// ---------- enlace para el teléfono ----------
// Direcciones de este PC en la red local. Primero la Wi-Fi/Ethernet real; al final los adaptadores virtuales (WSL, Docker…).
function lanAddresses() {
  const score = n => (/vethernet|virtual|wsl|docker|vmware|hyper-v|bluetooth|loopback/i.test(n) ? -1 : /wi-?fi|wlan|ethernet/i.test(n) ? 1 : 0);
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list || []).filter(a => a.family === 'IPv4' && !a.internal).map(a => ({ name, ip: a.address })))
    .sort((a, b) => score(b.name) - score(a.name));
}
// Solo responde en el propio PC: los enlaces llevan la clave de acceso.
app.get('/api/lan', async (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: 'Solo disponible en el PC.' });
  if (YT_ANDROID) return res.status(404).json({ error: 'Tonea ya está en este teléfono.' });   // sin QR ni enlaces
  const links = !EXPOSED ? [] : await Promise.all(lanAddresses().map(async a => {
    const url = `http://${a.ip}:${PORT}/?t=${TOKEN}`;
    return { name: a.name, url, svg: await QR.toString(url, { type: 'svg', margin: 1, width: 200 }) };
  }));
  let internet = null;
  if (TUNNEL) {
    const t = tunnel.state, url = t.url ? t.url + '/?t=' + TOKEN : '';
    internet = { status: t.status, mode: t.mode, error: t.error, url, svg: url ? await QR.toString(url, { type: 'svg', margin: 1, width: 200 }) : '' };
  }
  res.json({ exposed: EXPOSED, links, internet });
});

// ---------- seguridad (solo desde el propio PC) ----------
// Qué ha pasado (intentos fallidos, bloqueos, dispositivos nuevos), qué sesiones hay abiertas y botones de emergencia.
app.get('/api/security', (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: 'Solo disponible en el PC.' });
  const list = Object.values(sessions).filter(x => Date.now() - x.created < SESSION_TTL)
    .map(x => ({ profile: (profileById(x.profile) || {}).name || '', via: x.via || 'pc', ip: x.ip || '', created: x.created }))
    .sort((a, b) => b.created - a.created);
  res.json({ log: S.readLog(30), sessions: list, noPin: profiles.list.filter(p => !p.pin).map(p => p.name), tunnel: TUNNEL, exposed: EXPOSED, fixedKey: !!process.env.TONEA_TOKEN });
});
// Cierra las sesiones de los demás dispositivos (la de este PC sigue abierta).
app.post('/api/security/logout-others', (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: 'Solo disponible en el PC.' });
  const mine = readCookie(req, 'tonea_sid'), keep = mine && S.sidKey(mine);
  let n = 0;
  for (const k of Object.keys(sessions)) if (k !== keep && sessions[k].via && sessions[k].via !== 'pc') { delete sessions[k]; n++; }
  saveSessions(); S.logEvent('sesiones-cerradas', req, { n });
  res.json({ closed: n });
});
// Cambia la clave de acceso: los teléfonos que tenían la anterior dejan de entrar y hay que volver a escanear el código.
app.post('/api/security/new-key', (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: 'Solo disponible en el PC.' });
  if (process.env.TONEA_TOKEN) return res.status(400).json({ error: 'La clave está fijada con TONEA_TOKEN en .env: cámbiala allí.' });
  TOKEN = b64u(crypto.randomBytes(24));
  try { fs.mkdirSync(S.SECRET_DIR, { recursive: true }); fs.writeFileSync(TOKEN_FILE, TOKEN, { mode: 0o600 }); } catch { /* dura hasta reiniciar */ }
  for (const k of Object.keys(sessions)) if (sessions[k].via && sessions[k].via !== 'pc') delete sessions[k];
  saveSessions(); S.logEvent('clave-cambiada', req);
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  const sid = readCookie(req, 'tonea_sid'), key = sid && S.sidKey(sid);
  if (key && sessions[key]) { delete sessions[key]; saveSessions(); }
  res.setHeader('Set-Cookie', `tonea_sid=; ${S.cookieAttrs(req)}; Max-Age=0`);
  res.json({ ok: true });
});

const COLORS = ['coral', 'violet', 'teal', 'amber', 'blue', 'green'];
const songsIn = dir => { try { return fs.readdirSync(dir).filter(n => AUDIO_EXT.includes(path.extname(n).slice(1).toLowerCase())).length; } catch { return 0; } };
const publicProfile = p => ({
  id: p.id, name: p.name, color: p.color, locked: !!p.pin, pinLen: p.pin ? p.pin.len || 4 : 0, google: !!p.google, youtube: !!(p.google && p.google.yt), ytm: !!p.ytm, picture: pictureOf(p),
  songs: songsIn(profileDir(p)),
  last: p.last && fs.existsSync(path.join(profileDir(p), p.last.file))
    ? { ...p.last, cover: fs.existsSync(sidecar(path.join(profileDir(p), p.last.file), '.jpg')) ? '/api/profiles/' + p.id + '/last-cover?v=' + (p.last.at || 0) : '' } : null
});
function startSession(req, res, p) {
  const sid = b64u(crypto.randomBytes(32));
  sessions[S.sidKey(sid)] = { profile: p.id, created: Date.now(), via: S.where(req), ip: S.clientIp(req) }; saveSessions();
  p.lastUsed = Date.now(); profiles.lastId = p.id; saveProfiles();
  if (!isLocal(req)) S.logEvent('entrada', req, { perfil: p.name });
  res.setHeader('Set-Cookie', `tonea_sid=${sid}; ${S.cookieAttrs(req)}; Max-Age=${SESSION_TTL / 1000}`);
}
// Comprueba el PIN de un perfil.
// - Cada 5 fallos seguidos el perfil se bloquea, y cada bloqueo dura el doble que el anterior: 30 s, 1 min, 2 min…
//   hasta 1 hora. Un acierto lo deja a cero. (Probar los 10 000 PIN de 4 cifras llevaría meses.)
// - Además, 10 fallos en 15 minutos desde un mismo dispositivo lo bloquean 15 minutos, pruebe el perfil que pruebe.
const pinByIp = S.limiter({ max: 10, win: 15 * 60000, block: 15 * 60000 });
const waitText = s => (s < 90 ? s + ' s' : Math.ceil(s / 60) + ' min');
function checkPin(p, pin, req) {
  if (!p.pin) return null;
  const now = Date.now(), ip = S.clientIp(req), byIp = pinByIp.blocked(ip);
  if (byIp) return `Demasiados intentos desde este dispositivo. Espera ${waitText(byIp)}.`;
  if (p.lockUntil && now < p.lockUntil) return `Demasiados intentos. Espera ${waitText(Math.ceil((p.lockUntil - now) / 1000))}.`;
  const ok = /^\d{4,8}$/.test(String(pin || '')) && S.verifyPin(p.pin, String(pin));
  if (ok === 'otra-clave') return isLocal(req) ? null : 'Este PIN se creó con la clave secreta de otro equipo. Entra desde el propio PC y vuelve a ponerlo en «Editar perfil».';
  if (ok) {
    p.fails = 0; p.lockLevel = 0;
    if (p.pin.v !== 2) { p.pin = S.makePin(String(pin)); saveProfiles(); }   // los PIN de antes pasan al formato nuevo
    return null;
  }
  p.fails = (p.fails || 0) + 1;
  S.logEvent('pin-incorrecto', req, { perfil: p.name });
  if (pinByIp.fail(ip)) S.logEvent('bloqueo-dispositivo', req, { perfil: p.name });
  if (p.fails >= 5) {
    p.fails = 0; p.lockLevel = Math.min((p.lockLevel || 0) + 1, 8);
    const secs = Math.min(3600, 30 * 2 ** (p.lockLevel - 1)); p.lockUntil = now + secs * 1000;
    S.logEvent('bloqueo-perfil', req, { perfil: p.name, segundos: secs });
  }
  return 'PIN incorrecto.';
}
function readProfileFields(b, p) {
  const name = String(b.name || '').trim().slice(0, 24);
  if (b.name !== undefined && !name) return 'Escribe un nombre.';
  if (name && profiles.list.some(x => x !== p && x.name.toLowerCase() === name.toLowerCase())) return 'Ya hay un perfil con ese nombre.';
  if (b.newPin !== undefined && b.newPin !== null && !/^\d{4,8}$/.test(String(b.newPin))) return 'El PIN debe tener de 4 a 8 cifras.';
  let photo;
  if (b.photo !== undefined && b.photo !== null) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.photo));
    photo = m && Buffer.from(m[1], 'base64');
    if (!photo || photo.length > 200000 || photo[0] !== 0xFF || photo[1] !== 0xD8) return 'La foto no es válida.';
  }
  if (name) p.name = name;
  if (photo) {
    try { fs.mkdirSync(AVATARS, { recursive: true }); fs.writeFileSync(avatarFile(p), photo); p.photo = Date.now(); } catch { return 'No se pudo guardar la foto.'; }
  } else if (b.photo === null && p.photo) { try { fs.unlinkSync(avatarFile(p)); } catch { /* ya no estaba */ } p.photo = 0; }
  if (COLORS.includes(b.color)) p.color = b.color;
  if (b.newPin === null) p.pin = null;
  else if (b.newPin !== undefined) p.pin = S.makePin(String(b.newPin));
  return null;
}

app.get('/api/profiles', (req, res) => {
  const u = getUser(req);
  res.json({ profiles: profiles.list.map(publicProfile), current: u && u.profile ? u.id : null, lastId: profiles.lastId, google: !!G.id,
    guestSongs: songsIn(profiles.list.length ? path.join(DL, 'u_guest') : DL) });
});
app.post('/api/profiles', (req, res) => {
  if (profiles.list.length >= 12) return res.status(400).json({ error: 'Ya hay 12 perfiles, el máximo.' });
  const p = { id: b64u(crypto.randomBytes(6)), name: '', color: 'coral', pin: null, google: null, dir: '', created: Date.now(), lastUsed: 0, last: null };
  const err = readProfileFields({ ...req.body, name: (req.body && req.body.name) || '' }, p);
  if (err) return res.status(400).json({ error: err });
  p.dir = profiles.list.length ? 'u_' + p.id : '';   // el primero adopta la biblioteca que ya había
  profiles.list.push(p);
  startSession(req, res, p);
  res.status(201).json(publicProfile(p));
});
app.post('/api/profiles/:id/login', (req, res) => {
  const p = profileById(req.params.id);
  if (!p) return res.status(404).json({ error: 'Ese perfil ya no existe.' });
  const err = checkPin(p, req.body && req.body.pin, req);
  if (err) { saveProfiles(); return res.status(403).json({ error: err }); }
  startSession(req, res, p);
  res.json(publicProfile(p));
});
// Editar o borrar un perfil pide su PIN (si lo tiene), aunque sea el perfil abierto.
app.patch('/api/profiles/:id', (req, res) => {
  const p = profileById(req.params.id), b = req.body || {};
  if (!p) return res.status(404).json({ error: 'Ese perfil ya no existe.' });
  const bad = checkPin(p, b.pin, req);
  if (bad) { saveProfiles(); return res.status(403).json({ error: bad }); }
  const err = readProfileFields(b, p);
  if (err) return res.status(400).json({ error: err });
  // con PIN nuevo (o sin PIN), se cierran las sesiones de ese perfil en los demás dispositivos
  if (b.newPin !== undefined) {
    const mine = readCookie(req, 'tonea_sid'), keep = mine && S.sidKey(mine);
    for (const [k, x] of Object.entries(sessions)) if (x.profile === p.id && k !== keep) delete sessions[k];
    saveSessions(); S.logEvent('pin-cambiado', req, { perfil: p.name });
  }
  if (b.google === false) { revokeGoogle(p.google); p.google = null; S.logEvent('google-desvinculado', req, { perfil: p.name }); }
  saveProfiles();
  res.json(publicProfile(p));
});
// Retira en Google el permiso que dio el perfil (se hace en segundo plano; si falla, se puede retirar a mano en
// myaccount.google.com/permissions). Al retirar el permiso de larga duración, Google invalida también los demás.
function revokeGoogle(g) {
  const t = g && g.yt && g.yt.enc ? S.unseal(g.yt.enc) : null;
  const token = t && (t.refresh || t.access);
  if (!token) return;
  fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10000) })
    .then(r => console.log('Google: permiso retirado (' + r.status + ')'), e => console.warn('Google: no se pudo retirar el permiso:', e.message));
}
// Borrar un perfil no borra sus canciones: la carpeta se queda en el disco.
app.delete('/api/profiles/:id', (req, res) => {
  const p = profileById(req.params.id), b = req.body || {};
  if (!p) return res.status(404).json({ error: 'Ese perfil ya no existe.' });
  const bad = checkPin(p, b.pin, req);
  if (bad) { saveProfiles(); return res.status(403).json({ error: bad }); }
  S.logEvent('perfil-borrado', req, { perfil: p.name });
  revokeGoogle(p.google);
  profiles.list = profiles.list.filter(x => x !== p);
  try { fs.unlinkSync(avatarFile(p)); } catch { /* no tenía foto */ }
  if (profiles.lastId === p.id) profiles.lastId = null;
  for (const [k, s] of Object.entries(sessions)) if (s.profile === p.id) delete sessions[k];
  saveProfiles(); saveSessions();
  res.json({ ok: true });
});
app.get('/api/profiles/:id/photo', (req, res) => {
  const p = profileById(req.params.id);
  if (!p || !p.photo || !fs.existsSync(avatarFile(p))) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');   // la URL cambia (?v=) cada vez que se sube otra
  res.type('jpeg').sendFile(avatarFile(p));
});
// Carátula de lo último que sonó (la pantalla de perfiles la muestra en «Seguir escuchando»).
app.get('/api/profiles/:id/last-cover', (req, res) => {
  const p = profileById(req.params.id), f = p && p.last && sidecar(path.join(profileDir(p), p.last.file), '.jpg');
  if (!f || !fs.existsSync(f)) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.type('jpeg').sendFile(f);
});
// Lo último que sonó, para «Seguir escuchando».
app.post('/api/profiles/me/last', (req, res) => {
  const u = getUser(req), b = req.body || {};
  if (!u || !u.profile) return res.json({ ok: false });
  const p = profileById(u.id), file = path.basename(String(b.file || ''));
  if (!file || !fs.existsSync(path.join(profileDir(p), file))) return res.status(400).json({ error: 'Archivo no encontrado.' });
  p.last = { file, title: String(b.title || '').slice(0, 200), artist: String(b.artist || '').slice(0, 200), pos: Math.max(0, +b.pos || 0), duration: Math.max(0, +b.duration || 0), at: Date.now() };
  saveProfiles();
  res.json({ ok: true });
});

// Vincular Google a un perfil con un código (google.com/device): funciona también desde el teléfono, sin redirecciones.
const links = new Map();
const YT_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';   // handle -> { profile, device, interval, expires, status, error }
app.post('/api/profiles/me/google', async (req, res) => {
  const u = getUser(req);
  if (!u || !u.profile) return res.status(401).json({ error: 'Abre primero tu perfil.' });
  if (!G.id) return res.status(503).json({ error: 'Falta configurar GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET (mira el README).' });
  try {
    const r = await fetch('https://oauth2.googleapis.com/device/code', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      // youtube.readonly: solo lectura de tus suscripciones, para «Tendencias para ti»
      body: new URLSearchParams({ client_id: G.id, scope: 'openid email profile ' + YT_SCOPE }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error_description || d.error || 'Google no dio un código.');
    const handle = b64u(crypto.randomBytes(12));
    const l = { profile: u.id, device: d.device_code, interval: (d.interval || 5) * 1000, expires: Date.now() + d.expires_in * 1000, status: 'waiting', error: '' };
    links.set(handle, l);
    pollGoogle(handle);
    res.json({ handle, code: d.user_code, url: d.verification_url || 'https://www.google.com/device', expires: l.expires });
  } catch (e) { res.status(502).json({ error: e.message }); }
});
async function pollGoogle(handle) {
  const l = links.get(handle);
  if (!l || l.status !== 'waiting') return;
  if (Date.now() > l.expires) { l.status = 'error'; l.error = 'El código caducó. Pide otro.'; return; }
  await new Promise(r => setTimeout(r, l.interval));
  try {
    const body = new URLSearchParams({ client_id: G.id, device_code: l.device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
    if (G.secret) body.set('client_secret', G.secret);
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    const t = await r.json();
    if (t.error === 'authorization_pending') return pollGoogle(handle);
    if (t.error === 'slow_down') { l.interval += 5000; return pollGoogle(handle); }
    if (!r.ok || !t.id_token) throw new Error(t.error === 'access_denied' ? 'Cancelaste la vinculación.' : t.error_description || t.error || 'Google rechazó la vinculación.');
    const c = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString());
    if (c.aud !== G.id || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss)) throw new Error('La respuesta de Google no es válida.');
    const p = profileById(l.profile);
    if (!p) throw new Error('El perfil ya no existe.');
    p.google = { name: c.name || '', email: c.email || '', picture: c.picture || '' };
    // permiso de solo lectura de YouTube (si se concedió): para leer tus suscripciones. Se queda en este PC.
    if (t.refresh_token && String(t.scope || '').includes(YT_SCOPE)) p.google.yt = { enc: S.seal({ refresh: t.refresh_token, access: t.access_token }), exp: Date.now() + (t.expires_in || 3600) * 1000 };
    saveProfiles();
    l.status = 'done';
  } catch (e) { l.status = 'error'; l.error = e.message; }
}
// Sesión de YouTube Music del perfil: la cookie de music.youtube.com que la app del teléfono obtiene al iniciar sesión
// ahí. Da acceso a tu cuenta, así que se guarda cifrada y solo sirve para pedir tu página de inicio y tus mixes.
const ytmCookie = req => {
  const u = getUser(req), p = u && profileById(u.id);
  if (!p || !p.ytm) return '';
  const v = S.unseal(p.ytm.enc);
  if (!v || !v.cookie) { delete p.ytm; saveProfiles(); return ''; }
  return v.cookie;
};
app.post('/api/profiles/me/ytm', async (req, res) => {
  const u = getUser(req), p = u && profileById(u.id);
  if (!p) return res.status(401).json({ error: 'Abre primero tu perfil.' });
  const cookie = String((req.body || {}).cookie || '').replace(/[\r\n]/g, '').slice(0, 16384);
  if (!/(^|;\s*)(__Secure-3PAPISID|SAPISID)=/.test(cookie)) return res.status(400).json({ error: 'No se recibió la sesión de YouTube Music. Inicia sesión de nuevo.' });
  try {
    const sections = await ytm.home(cookie);
    if (p.ytm) ytm.forget(S.unseal(p.ytm.enc)?.cookie);
    p.ytm = { enc: S.seal({ cookie }), at: Date.now() };
    saveProfiles();
    S.logEvent('ytm-conectado', req, { perfil: p.name });
    res.json({ ok: true, sections: sections.length });
  } catch (e) { console.warn('YouTube Music (sesión):', e.message); res.status(502).json({ error: 'YouTube Music no aceptó la sesión. Inténtalo de nuevo.' }); }
});
app.delete('/api/profiles/me/ytm', (req, res) => {
  const u = getUser(req), p = u && profileById(u.id);
  if (!p) return res.status(401).json({ error: 'Abre primero tu perfil.' });
  if (p.ytm) { ytm.forget(S.unseal(p.ytm.enc)?.cookie); delete p.ytm; saveProfiles(); }
  res.json({ ok: true });
});
app.get('/api/profiles/me/google/:handle', (req, res) => {
  const l = links.get(req.params.handle), u = getUser(req);
  if (!l || !u || l.profile !== u.id) return res.status(404).json({ error: 'No existe esa vinculación.' });
  if (l.status !== 'waiting') links.delete(req.params.handle);
  res.json({ status: l.status, error: l.error, profile: l.status === 'done' ? publicProfile(profileById(l.profile)) : null });
});

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of links) if (now > v.expires + 60000) links.delete(k);
}, 60000).unref();

// ---------- utilidades ----------
const AUDIO_EXT = ['mp3', 'm4a', 'opus', 'wav', 'ogg', 'aac', 'flac'];
const VIDEO_EXT = ['mp4', 'webm', 'mkv', 'mov'];

function parseUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch { return null; }
}

// Traduce los errores de yt-dlp a mensajes comprensibles; si no reconoce el error, conserva el original.
const ERRORS = [
  [/Requested format is not available/i, 'Esa calidad o formato no está disponible para este enlace. Prueba con otra calidad.'],
  [/HTTP Error 404/i, 'No se encontró el contenido (error 404). Revisa el enlace.'],
  [/Unsupported URL/i, 'Este enlace o sitio no está soportado.'],
  [/Private video/i, 'El video es privado.'],
  [/Video unavailable|This video is (?:not available|unavailable)|has been removed/i, 'El video no está disponible.'],
  [/not available in your country|geo.?restrict/i, 'El contenido no está disponible en tu país.'],
  [/Sign in to confirm|confirm your age|age.?restricted|\blog ?in\b|login required/i, 'El sitio exige iniciar sesión o verificar la edad.'],
  [/HTTP Error 403/i, 'El sitio rechazó la descarga (error 403). Prueba más tarde.'],
  [/HTTP Error 429|Too Many Requests/i, 'Demasiadas solicitudes al sitio: espera unos minutos.'],
  [/Unable to download webpage|getaddrinfo|Temporary failure|timed out|Network is unreachable|Connection (?:refused|reset)/i, 'No se pudo conectar con el sitio. Revisa tu conexión.'],
  [/while decompressing data|IncompleteRead|Connection broken/i, 'Se cortó la conexión durante la descarga. Pulsa Reintentar.'],
  [/ffmpeg|ffprobe|Postprocessing/i, 'Falló la conversión del archivo (ffmpeg).'],
  [/live event|is live|will begin in/i, 'Es una transmisión en vivo y todavía no se puede descargar.']
];
function friendlyError(raw) {
  const msg = String(raw || '').replace(/^ERROR:\s*/, '').replace(/^\[[^\]]+\]\s*/, '').trim();
  const hit = ERRORS.find(([re]) => re.test(raw));
  return hit ? hit[1] : (msg ? 'No se pudo completar: ' + msg.slice(0, 160) : 'No se pudo completar la descarga.');
}

// ---------- yt-dlp: intérprete de JavaScript, cookies y actualización ----------
// YouTube exige un intérprete de JavaScript para descifrar sus enlaces (sin él faltan formatos). Se usa Node.js.
// En Electron, process.execPath es electron.exe: hace de Node (ELECTRON_RUN_AS_NODE) mientras se busca, sin bloquear el
// arranque, el Node del sistema, que arranca más rápido.
const JS = process.env.JS_RUNTIME ? { path: process.env.JS_RUNTIME, env: {} }
  : !process.versions.electron ? { path: process.execPath, env: {} }
  : { path: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } };
if (process.versions.electron && !process.env.JS_RUNTIME) {
  try {
    const w = spawn(process.platform === 'win32' ? 'where' : 'which', ['node'], { windowsHide: true });
    let out = ''; w.stdout.on('data', d => (out += d)); w.on('error', () => {});
    w.on('close', () => { const found = out.split(/\r?\n/).map(l => l.trim()).find(Boolean); if (found) Object.assign(JS, { path: found, env: {} }); });
  } catch { /* sin «where»: se queda Electron */ }
}

// Cookies (opcionales, para sitios que exigen sesión como Instagram): data/cookies.txt o COOKIES_FROM_BROWSER=firefox|edge|chrome.
const COOKIES_FILE = path.join(DATA, 'cookies.txt');
function cookieArgs() {
  if (fs.existsSync(COOKIES_FILE)) return ['--cookies', COOKIES_FILE];
  if (process.env.COOKIES_FROM_BROWSER) return ['--cookies-from-browser', process.env.COOKIES_FROM_BROWSER];
  return [];
}
const cookieSource = () => (fs.existsSync(COOKIES_FILE) ? 'archivo' : process.env.COOKIES_FROM_BROWSER ? 'navegador: ' + process.env.COOKIES_FROM_BROWSER : '');
// UTF-8 en la salida: en Windows, sin esto, los títulos en japonés, con emojis, etc. llegan rotos (y no se encuentra el archivo).
const spawnYtdlp = args => {
  const [cmd, all, env] = ytExec(['--encoding', 'utf-8', '--js-runtimes', process.env.TONEA_JS_RUNTIMES || 'node:' + JS.path, ...cookieArgs(), ...args]);
  const p = spawn(cmd, all, { windowsHide: true, env: { ...env, ...JS.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');   // sin partir caracteres entre trozos
  return p;
};
// Subtítulos que el autor subió a un video de YouTube (la letra con tiempos cuando LRCLib no la tiene).
setSubtitleSource(id => new Promise(resolve => {
  if (!/^[\w-]{11}$/.test(id)) return resolve(null);
  const p = spawnYtdlp(['-J', '--skip-download', '--no-warnings', '--no-playlist', 'https://www.youtube.com/watch?v=' + id]);
  let out = ''; p.stdout.on('data', d => { out += d; });
  const t = setTimeout(() => p.kill(), 60000);
  p.on('error', () => resolve(null));
  p.on('close', () => {
    clearTimeout(t);
    try {
      const i = JSON.parse(out);
      // De los automáticos solo sirven los del idioma original (los demás son traducciones, sin el tiempo de cada palabra).
      const automatic = Object.fromEntries(Object.entries(i.automatic_captions || {}).filter(([k]) => k.endsWith('-orig') || (i.language && k === i.language)));
      resolve({ language: i.language || '', description: i.description || '', subtitles: i.subtitles || {}, automatic });
    } catch { resolve(null); }
  });
}));

// La versión se lee en segundo plano: antes se esperaba al arrancar y la ventana tardaba ~2 s más en salir.
function ytdlpVersion() {
  return new Promise(resolve => {
    if (!fs.existsSync(YTDLP)) return resolve('');
    const [cmd, all, env] = ytExec(['--version']);
    let out = '';
    try {
      const p = spawn(cmd, all, { windowsHide: true, env });
      const t = setTimeout(() => p.kill(), 20000);
      p.stdout.on('data', d => (out += d)); p.on('error', () => { clearTimeout(t); resolve(''); });
      p.on('close', () => { clearTimeout(t); resolve(out.trim()); });
    } catch { resolve(''); }
  });
}
let YTDLP_VERSION = '';
const versionReady = ytdlpVersion().then(v => { YTDLP_VERSION = v; return v; });

// Actualización de yt-dlp «sin empaquetar» (él no sabe actualizarse solo): se mira la última versión publicada,
// se descarga el .zip, se descomprime al lado y se cambia la carpeta. Si yt-dlp está en uso, se deja para luego.
const YT_LATEST = 'https://github.com/yt-dlp/yt-dlp/releases/latest';
async function updateYtdlpDir(before) {
  const r = await fetch(YT_LATEST, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  const tag = ((r.headers.get('location') || '').match(/\/tag\/([^/?#]+)/) || [])[1];
  if (!tag) throw new Error('no se pudo consultar la última versión');
  if (tag === before) return { ok: true, changed: false, version: before, message: 'yt-dlp ya está al día (' + before + ')' };
  if (running > 0) return { ok: false, changed: false, version: before, message: 'Hay descargas en curso: yt-dlp se actualizará más tarde.' };
  const zip = path.join(BIN, 'yt-dlp-nuevo.zip'), fresh = path.join(BIN, 'yt-dlp.nuevo'), old = path.join(BIN, 'yt-dlp.viejo');
  const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/download/' + tag + '/yt-dlp_win.zip', { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error('no se pudo descargar (' + res.status + ')');
  fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
  try {
    fs.rmSync(fresh, { recursive: true, force: true }); fs.mkdirSync(fresh, { recursive: true });
    await unzip(zip, fresh);
    if (!fs.existsSync(path.join(fresh, 'yt-dlp.exe'))) throw new Error('el .zip no trae yt-dlp.exe');
    fs.rmSync(old, { recursive: true, force: true });
    fs.renameSync(YTDLP_DIR, old);   // falla si yt-dlp se está ejecutando: se reintenta otro día
    try { fs.renameSync(fresh, YTDLP_DIR); } catch (e) { fs.renameSync(old, YTDLP_DIR); throw e; }
    fs.rm(old, { recursive: true, force: true }, () => {});
  } finally {
    fs.rm(zip, { force: true }, () => {}); fs.rm(fresh, { recursive: true, force: true }, () => {});
  }
  YTDLP = ytdlpPath();
  const version = (await ytdlpVersion()) || tag;
  return { ok: true, changed: version !== before, version, message: 'yt-dlp actualizado a ' + version };
}
// Descomprime con el tar.exe de Windows (viene con Windows 10 y 11) o, si no está, con PowerShell.
function unzip(zip, dest) {
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  const [cmd, args] = fs.existsSync(tar) ? [tar, ['-xf', zip, '-C', dest]]
    : ['powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:Z -DestinationPath $env:D -Force']];
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, env: { ...process.env, Z: zip, D: dest } });
    p.on('error', reject);
    p.on('close', code => (code === 0 ? resolve() : reject(new Error('no se pudo descomprimir (' + code + ')'))));
  });
}

// Los sitios cambian a menudo y yt-dlp se queda viejo: se actualiza solo (una vez al día al arrancar, y cuando una descarga
// falla con un error típico de versión antigua). Una sola actualización a la vez.
const UPDATE_STAMP = path.join(DATA, 'ytdlp-update.json');
let updating = null;
function updateYtdlp() {
  if (updating) return updating;
  if (ytdlpIsDir()) {
    updating = versionReady.then(before => updateYtdlpDir(YTDLP_VERSION || before))
      .then(r => { YTDLP_VERSION = r.version || YTDLP_VERSION; if (r.ok) stampUpdate(); return r; },
        e => ({ ok: false, changed: false, version: YTDLP_VERSION, message: 'No se pudo actualizar yt-dlp: ' + e.message }))
      .finally(() => { updating = null; });
    return updating;
  }
  updating = new Promise(resolve => {
    if (!fs.existsSync(YTDLP)) return resolve({ ok: false, changed: false, version: '', message: 'Falta yt-dlp. Ejecuta "npm run setup".' });
    const before = YTDLP_VERSION;
    const [cmd, all, env] = ytExec(['-U']);
    const p = spawn(cmd, all, { windowsHide: true, env });
    let out = '';
    p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
    p.on('error', e => resolve({ ok: false, changed: false, version: before, message: e.message }));
    p.on('close', async code => {
      YTDLP_VERSION = (await ytdlpVersion()) || before;
      stampUpdate();
      const changed = !!YTDLP_VERSION && YTDLP_VERSION !== before;
      resolve({ ok: code === 0, changed, version: YTDLP_VERSION, message: changed ? 'yt-dlp actualizado a ' + YTDLP_VERSION : code === 0 ? 'yt-dlp ya está al día (' + YTDLP_VERSION + ')' : 'No se pudo actualizar: ' + out.trim().split('\n').pop() });
    });
  }).finally(() => { updating = null; });
  return updating;
}
function stampUpdate() { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(UPDATE_STAMP, JSON.stringify({ checked: Date.now() })); } catch { /* sin disco */ } }
function autoUpdateDaily() {
  if (process.env.TONEA_NO_AUTOUPDATE) return;
  let last = 0;
  try { last = JSON.parse(fs.readFileSync(UPDATE_STAMP, 'utf8')).checked || 0; } catch { /* nunca */ }
  if (Date.now() - last > 24 * 3600 * 1000) updateYtdlp().then(r => console.log(r.message));
}
// Errores que suelen arreglarse actualizando yt-dlp (no los de enlace roto, privado o sin conexión).
const OUTDATED = /Unable to extract|nsig|n challenge|signature|Requested format is not available|HTTP Error 403|please report this issue/i;

// Listas de reproducción: se leen sin abrir cada video (rápido) y como máximo PLAYLIST_MAX elementos.
const PLAYLIST_MAX = 200;
const isPlaylistUrl = u => /[?&]list=/.test(u) || /\/playlist\b/.test(u);
const isPlaylistOnly = u => isPlaylistUrl(u) && !/[?&]v=/.test(u) && !/youtu\.be\/[\w-]+/.test(u);
function summarizePlaylist(p) {
  if (!p || !Array.isArray(p.entries)) return null;
  const entries = p.entries.filter(e => e && e.id).map(e => ({
    url: e.url && /^https?:/.test(e.url) ? e.url : 'https://www.youtube.com/watch?v=' + e.id,
    title: e.title || e.id, duration: e.duration || 0,
    thumbnail: (e.thumbnails && e.thumbnails.length ? e.thumbnails[e.thumbnails.length - 1].url : '') || ''
  }));
  return entries.length ? { id: p.id || '', title: p.title || 'Lista', channel: p.uploader || p.channel || '', count: entries.length, entries } : null;
}

function runJson(args, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(YTDLP)) return reject(new Error('Falta yt-dlp. Ejecuta "npm run setup".'));
    const p = spawnYtdlp(args);
    let out = '', err = '';
    const timer = setTimeout(() => { p.kill(); reject(new Error('Tiempo de espera agotado analizando el enlace.')); }, timeoutMs);
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (err += d));
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) {
        const line = err.trim().split('\n').filter(Boolean).pop() || 'No se pudo leer ese enlace.';
        return reject(new Error(friendlyError(line)));
      }
      try { resolve(JSON.parse(out)); } catch { reject(new Error('Respuesta inesperada de yt-dlp.')); }
    });
  });
}

function killTree(p) {
  if (!p || p.killed) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
  else p.kill('SIGTERM');
}

// ---------- vista directa ----------
// El enlace directo de un video se pide desde aquí, con las cabeceras que yt-dlp indica (YouTube rechaza el enlace si no
// llega con el mismo User-Agent con que se obtuvo). Así también funciona desde el teléfono. La página solo ve /api/stream/CLAVE.
const streams = new Map(), STREAM_TTL = 5 * 3600 * 1000;
function streamFor(f) {
  const key = crypto.randomBytes(12).toString('base64url');
  streams.set(key, { url: f.url, headers: f.http_headers || {}, at: Date.now() });
  for (const [k, v] of streams) if (Date.now() - v.at > STREAM_TTL || streams.size > 300) streams.delete(k); else break;
  return { url: '/api/stream/' + key, height: f.height || 0 };
}
app.get('/api/stream/:key', async (req, res) => {
  const s = streams.get(req.params.key);
  if (!s) return res.status(404).end();
  const ctrl = new AbortController();
  req.on('close', () => ctrl.abort());
  try {
    const headers = { ...s.headers };
    delete headers['Accept-Encoding'];
    if (req.headers.range) headers.Range = req.headers.range;
    const r = await fetch(s.url, { headers, signal: ctrl.signal });
    res.status(r.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) { const v = r.headers.get(h); if (v) res.setHeader(h, v); }
    if (!r.body) return res.end();
    require('stream').Readable.fromWeb(r.body).on('error', () => res.end()).pipe(res);
  } catch { if (!res.headersSent) res.status(502).end(); else res.end(); }
});

// ---------- calidades: video y audio por separado, unidos con ffmpeg mientras se ve ----------
// YouTube solo da video y audio juntos hasta 360p; para 480p…1440p se toman por separado y ffmpeg los une al vuelo
// (sin recodificar). H.264 + AAC en MP4 si existe esa calidad; si no (1440p suele ser solo VP9), VP9 + Opus en WebM.
const muxes = new Map(), QUALITIES = [144, 240, 360, 480, 720, 1080, 1440];
function muxFor(d) {
  const fm = (d.formats || []).filter(f => f.url && /^https?$/.test(f.protocol || '') && !(f.http_headers && f.http_headers.Cookie));
  const best = list => list.sort((a, b) => (b.tbr || 0) - (a.tbr || 0))[0];
  const audio = re => best(fm.filter(f => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none') && re.test(f.acodec)));
  const aac = audio(/^mp4a/), opus = audio(/opus/);
  const byQ = {};
  for (const q of QUALITIES) {
    // la calidad es el lado corto (un Short de 1080×1920 es 1080p)
    const cand = fm.filter(f => f.vcodec && f.vcodec !== 'none' && (!f.acodec || f.acodec === 'none') && f.height && Math.min(f.width || f.height, f.height) === q);
    const avc = best(cand.filter(f => /^avc1/.test(f.vcodec) && f.ext === 'mp4')), vp9 = best(cand.filter(f => /^vp0?9/.test(f.vcodec) && f.ext === 'webm'));
    if (avc && aac) byQ[q] = { v: avc, a: aac, fmt: 'mp4' };
    else if (vp9 && opus) byQ[q] = { v: vp9, a: opus, fmt: 'webm' };
  }
  const qs = Object.keys(byQ).map(Number);
  if (!qs.length) return null;
  const key = crypto.randomBytes(12).toString('base64url');
  muxes.set(key, { byQ, at: Date.now() });
  for (const [k, v] of muxes) if (Date.now() - v.at > STREAM_TTL || muxes.size > 100) muxes.delete(k); else break;
  return { key, heights: qs };
}
app.get('/api/mux/:key', (req, res) => {
  const m = muxes.get(req.params.key), e = m && m.byQ[+req.query.h];
  if (!e) return res.status(404).end();
  const t = Math.max(0, Math.min(+req.query.t || 0, 86400));
  const input = f => {
    const h = f.http_headers || {}, extra = Object.entries(h).filter(([k]) => !/^(user-agent|accept-encoding)$/i.test(k)).map(([k, v]) => k + ': ' + v + '\r\n').join('');
    return [...(h['User-Agent'] ? ['-user_agent', h['User-Agent']] : []), ...(extra ? ['-headers', extra] : []), ...(t ? ['-ss', String(t)] : []), '-i', f.url];
  };
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...input(e.v), ...input(e.a), '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy',
    ...(e.fmt === 'mp4' ? ['-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof'] : ['-f', 'webm']), 'pipe:1'];
  const ff = spawn(path.join(FFMPEG_DIR, 'ffmpeg' + EXE), args, { windowsHide: true, env: YT_ANDROID ? { ...process.env, ...YT_ANDROID.env } : process.env });
  res.setHeader('Content-Type', e.fmt === 'mp4' ? 'video/mp4' : 'video/webm');
  res.setHeader('Cache-Control', 'no-store');
  ff.stdout.pipe(res);
  let err = '';
  ff.stderr.on('data', b => { if (err.length < 2000) err += b; });
  ff.on('error', x => { console.warn('ffmpeg (calidad):', x.message); if (!res.headersSent) res.status(500); res.end(); });
  ff.on('close', code => { if (code && err) console.warn('ffmpeg (calidad):', err.trim().split('\n').pop()); res.end(); });
  req.on('close', () => { try { ff.kill('SIGKILL'); } catch { /* ya terminó */ } });
});

// ---------- subtítulos (para la vista directa; en el reproductor de YouTube los pone el propio YouTube) ----------
const caps = new Map();
function captionsFor(d) {
  const out = [], seen = new Set();
  const add = (lang, list, auto) => {
    const v = (list || []).find(x => x.ext === 'vtt' && x.url), base = lang.replace(/-orig$/, '');
    if (!v || seen.has(base + auto) || out.length >= 12) return;
    seen.add(base + auto);
    const key = crypto.randomBytes(9).toString('base64url');
    caps.set(key, { url: v.url, at: Date.now() });
    out.push({ lang: lang.replace(/-orig$/, ''), name: (v.name || lang) + (auto ? ' (automáticos)' : ''), auto, url: '/api/caption/' + key });
  };
  for (const [l, list] of Object.entries(d.subtitles || {})) if (!/live_chat/i.test(l)) add(l, list, false);
  const ac = d.automatic_captions || {};
  for (const l of [...Object.keys(ac).filter(k => /-orig$/.test(k)), 'es', 'en']) if (ac[l]) add(l, ac[l], true);
  for (const [k, v] of caps) if (Date.now() - v.at > STREAM_TTL || caps.size > 500) caps.delete(k); else break;
  return out;
}
app.get('/api/caption/:key', async (req, res) => {
  const c = caps.get(req.params.key);
  if (!c) return res.status(404).end();
  try {
    const r = await fetch(c.url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return res.status(502).end();
    res.type('text/vtt').send(await r.text());
  } catch { res.status(502).end(); }
});

// Comentarios de YouTube del video (los más destacados)
app.get('/api/comments/:id', async (req, res) => {
  const id = String(req.params.id);
  if (!/^[\w-]{11}$/.test(id)) return res.status(400).json({ error: 'id no válido' });
  try { res.json(await ytm.comments(id)); } catch (e) { console.warn('Comentarios:', e.message); res.status(502).json({ error: 'No se pudieron cargar los comentarios.' }); }
});

// Shorts. /api/shorts?q=: el estante (con la sesión de YouTube, primero los shorts de tu inicio; después los del
// buscador de YouTube con el filtro «Shorts»). /api/shorts/seq?id= o ?next=: la cadena de shorts relacionados del visor.
// Con mine=1 son los tuyos: los de tu inicio de YouTube (sesión de YouTube Music) y los últimos de cada canal al que
// estás suscrito (Google vinculado, en el orden de tu cuenta) o que sigues en Tonea (subs=url|url). Solo si no hay
// nada tuyo se usan los del buscador. source: 'home' | 'subs' | 'search'; linked: si el perfil tiene tu cuenta.
app.get('/api/shorts', async (req, res) => {
  const q = String(req.query.q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const cookie = ytmCookie(req), u = getUser(req), p = u && profileById(u.id);
  const google = !!(p && p.google && p.google.yt);
  const items = [], seen = new Set(), add = v => { if (v && v.id && !seen.has(v.id)) { seen.add(v.id); items.push(v); } };
  let source = 'search';
  if (req.query.mine) {
    if (cookie) { try { (await ytm.ytFeed(cookie)).home.filter(v => v.short).forEach(add); if (items.length) source = 'home'; } catch (e) { console.warn('Shorts (inicio):', e.message); } }
    const channels = [], urls = new Set(), addCh = c => { if (c && c.url && !urls.has(c.url)) { urls.add(c.url); channels.push(c); } };
    if (google) { try { (await googleSubs(p)).forEach(addCh); } catch (e) { console.warn('Shorts (suscripciones):', e.message); } }
    for (const s of String(req.query.subs || '').split('|').slice(0, 20)) if (CHANNEL_URL.test(s)) addCh({ url: s, name: '' });
    if (channels.length) {
      const per = await eachLimit(channels.slice(0, 18), 4, c => ytm.channelShorts(c).catch(() => []));
      const before = items.length;
      // se intercalan: el más nuevo de cada canal primero, en el orden de tus suscripciones
      for (let k = 0; k < 6; k++) for (const list of per) if (list && list[k]) add(list[k]);
      if (items.length > before && source === 'search') source = 'subs';
    }
  }
  if (!items.length) {
    try { (await ytm.shortsSearch(q || 'shorts', cookie)).forEach(add); }
    catch (e) { console.warn('Shorts:', e.message); return res.status(502).json({ error: 'No se pudieron cargar los Shorts.' }); }
  }
  res.json({ items: items.slice(0, 60), source, linked: google || !!cookie });
});
app.get('/api/shorts/seq', async (req, res) => {
  const id = /^[\w-]{11}$/.test(req.query.id || '') ? req.query.id : '', next = String(req.query.next || '').slice(0, 6000);
  if (!id && !next) return res.status(400).json({ error: 'Falta el short.' });
  try { res.json(await ytm.shortsSeq(id, next, ytmCookie(req))); }
  catch (e) { console.warn('Shorts (siguientes):', e.message); res.status(502).json({ error: 'No se pudieron cargar más Shorts.' }); }
});
app.get('/api/shorts/one/:id', async (req, res) => {
  const id = String(req.params.id);
  if (!/^[\w-]{11}$/.test(id)) return res.status(400).json({ error: 'id no válido' });
  const v = await ytm.shortInfo(id).catch(() => null);
  v ? res.json(v) : res.status(404).json({ error: 'Este short no se puede ver aquí.' });
});

// el video musical de una canción para la carátula del reproductor
app.get('/api/music/mv', async (req, res) => {
  const id = /^[\w-]{11}$/.test(String(req.query.id || '')) ? String(req.query.id) : '';
  const title = String(req.query.title || '').slice(0, 200), artist = String(req.query.artist || '').slice(0, 200);
  if (!id && !title) return res.status(400).json({ error: 'Falta la canción.' });
  const v = await ytm.musicVideo({ id, title, artist }).catch(() => null);
  v ? res.json(v) : res.status(404).json({ error: 'Esta canción no tiene videoclip oficial.' });
});

// ---------- análisis y búsqueda ----------
app.get('/api/info', async (req, res) => {
  const url = parseUrl(req.query.url);
  if (!url) return res.status(400).json({ error: 'Pega un enlace válido (http o https).' });
  try {
    const plPromise = isPlaylistUrl(url)
      ? runJson(['-J', '--flat-playlist', '--yes-playlist', '--no-warnings', '--playlist-end', String(PLAYLIST_MAX), '--', url], 120000).then(summarizePlaylist).catch(() => null)
      : Promise.resolve(null);
    if (isPlaylistOnly(url)) {
      const pl = await plPromise;
      if (!pl) return res.status(422).json({ error: 'No se pudo leer esa lista de reproducción (puede ser privada).' });
      return res.json({
        url, id: pl.id, title: pl.title, channel: pl.channel, duration: pl.entries.reduce((t, e) => t + (e.duration || 0), 0),
        thumbnail: pl.entries[0].thumbnail, site: 'Lista', heights: [144, 240, 360, 480, 720, 1080], sizes: {}, hasVideo: true,
        isLive: false, playlist: pl, playlistOnly: true
      });
    }
    const d = await runJson(['-J', '--no-playlist', '--no-warnings', '--', url]);
    const formats = d.formats || [];
    const bestAudio = formats.filter(f => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none'))
      .reduce((m, f) => Math.max(m, f.filesize || f.filesize_approx || 0), 0);
    const sizes = {};
    for (const f of formats) {
      if (!f.vcodec || f.vcodec === 'none' || !f.height) continue;
      const size = (f.filesize || f.filesize_approx || 0) + (f.acodec && f.acodec !== 'none' ? 0 : bestAudio);
      if (!sizes[f.height] || (size && size > sizes[f.height])) sizes[f.height] = size || sizes[f.height] || 0;
    }
    const heights = Object.keys(sizes).map(Number).filter(h => h >= 144).sort((a, b) => a - b);
    // Enlace directo con video y audio juntos (en YouTube, el de 360p): la página lo usa cuando YouTube no deja
    // ver el video incrustado, y para la vista previa de otros sitios. Caduca en unas horas.
    const playable = formats.filter(f => f.url && /^https?$/.test(f.protocol || 'https') && f.vcodec !== 'none' && f.acodec !== 'none' && (f.vcodec || f.acodec) && ['mp4', 'webm'].includes(f.ext) && !f.http_headers?.Cookie)
      .sort((a, b) => (Math.min(b.height || 0, 721) - Math.min(a.height || 0, 721)) || ((b.tbr || 0) - (a.tbr || 0)));
    const direct = playable.find(f => (f.height || 0) <= 720) || playable[0];
    res.json({
      url: d.webpage_url || url,
      id: d.id,
      title: d.title,
      channel: d.uploader || d.channel || '',
      duration: d.duration || 0,
      thumbnail: d.thumbnail || '',
      // proporción del video (ancho/alto): los temas «- Topic» son la carátula cuadrada (1) y los Shorts, verticales
      aspect: d.width && d.height ? Math.round(d.width / d.height * 1000) / 1000 : 0,
      site: d.extractor_key || '',
      heights,
      sizes,
      hasVideo: heights.length > 0 || formats.some(f => f.vcodec !== 'none' && VIDEO_EXT.includes(f.ext)), // enlaces directos sin altura declarada
      isLive: !!d.is_live,
      // datos de la página del video (la pantalla de ver video los muestra)
      description: String(d.description || '').slice(0, 5000),
      likes: d.like_count || 0, views: d.view_count || 0, followers: d.channel_follower_count || 0,
      channelUrl: d.channel_url || d.uploader_url || '', uploadDate: d.upload_date || '',
      stream: direct ? streamFor(direct) : (d.url && d.vcodec !== 'none' && /^https?:/.test(d.url) && VIDEO_EXT.includes(d.ext) ? streamFor(d) : null),
      mux: d.is_live ? null : muxFor(d),          // calidades de 144p a 1440p (unidas con ffmpeg)
      captions: captionsFor(d),                    // subtítulos para la vista directa
      playlist: await plPromise
    });
  } catch (e) { res.status(422).json({ error: e.message }); }
});

const isoSecs = s => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || '') || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
async function ytApiSearch(q) {
  const key = encodeURIComponent(process.env.YOUTUBE_API_KEY);
  const get = async u => { const r = await fetch(u); const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status); return j; };
  const s = await get(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=12&q=${encodeURIComponent(q)}&key=${key}`);
  const ids = s.items.map(i => i.id.videoId).filter(Boolean);
  if (!ids.length) return [];
  const v = await get(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids.join(',')}&key=${key}`);
  const dur = Object.fromEntries(v.items.map(i => [i.id, isoSecs(i.contentDetails.duration)]));
  return s.items.filter(i => i.id.videoId).map(i => ({
    id: i.id.videoId, title: i.snippet.title.replace(/&amp;|&#39;|&quot;/g, m => ({ '&amp;': '&', '&#39;': "'", '&quot;': '"' }[m])),
    channel: i.snippet.channelTitle, channelUrl: i.snippet.channelId ? 'https://www.youtube.com/channel/' + i.snippet.channelId : '', duration: dur[i.id.videoId] || 0,
    thumbnail: 'https://i.ytimg.com/vi/' + i.id.videoId + '/mqdefault.jpg', url: 'https://www.youtube.com/watch?v=' + i.id.videoId
  }));
}
// Las categorías del inicio repiten las mismas búsquedas: se guardan 15 minutos.
const searchCache = new Map(), SEARCH_TTL = 15 * 60 * 1000;
app.get('/api/search', async (req, res) => {
  // sin emojis ni símbolos: en Windows yt-dlp no los recibe bien y la búsqueda falla
  const q = String(req.query.q || '').replace(/[^\p{L}\p{N}\p{P}\s]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!q) return res.status(400).json({ error: 'Escribe qué quieres buscar.' });
  const hit = searchCache.get(q.toLowerCase());
  if (hit && Date.now() - hit.at < SEARCH_TTL) return res.json(hit.data);
  const send = data => { searchCache.set(q.toLowerCase(), { at: Date.now(), data }); if (searchCache.size > 100) searchCache.delete(searchCache.keys().next().value); res.json(data); };
  try {
    // primero youtubei.js (lo más rápido); si falla, la API oficial (si hay clave) y por último yt-dlp
    try { const results = await ytm.videoSearch(q, 12); if (results.length) return send({ results, source: 'yti' }); } catch (e) { console.warn('búsqueda youtubei:', e.message); }
    if (process.env.YOUTUBE_API_KEY) { // API oficial de YouTube si hay clave; si falla, se usa yt-dlp
      try { return send({ results: await ytApiSearch(q), source: 'api' }); } catch (e) { console.warn('YouTube API:', e.message); }
    }
    const d = await runJson(['--flat-playlist', '-J', '--no-warnings', 'ytsearch12:' + q]);
    const results = (d.entries || []).filter(e => e && e.id).map(e => ({
      id: e.id,
      title: e.title,
      channel: e.channel || e.uploader || '',
      channelUrl: e.channel_url || (e.channel_id ? 'https://www.youtube.com/channel/' + e.channel_id : '') || e.uploader_url || '',
      duration: e.duration || 0,
      views: e.view_count || 0,
      thumbnail: (e.thumbnails && e.thumbnails.length ? e.thumbnails[e.thumbnails.length - 1].url : '') || 'https://i.ytimg.com/vi/' + e.id + '/mqdefault.jpg',
      url: e.url && /^https?:/.test(e.url) ? e.url : 'https://www.youtube.com/watch?v=' + e.id
    }));
    send({ results });
  } catch (e) { res.status(422).json({ error: e.message }); }
});

// Sugerencias mientras se escribe en la barra de búsqueda: las mismas que da el buscador de YouTube
// (si ese servicio falla, las de youtubei.js). Se guardan 10 minutos.
const suggestCache = new Map();
app.get('/api/suggest', async (req, res) => {
  const q = String(req.query.q || '').replace(/\s+/g, ' ').trimStart().slice(0, 100);
  if (!q.trim()) return res.json({ suggestions: [] });
  const key = q.toLowerCase(), hit = suggestCache.get(key);
  if (hit && Date.now() - hit.at < 600000) return res.json({ suggestions: hit.list });
  let list = [];
  try {
    const r = await fetch('https://suggestqueries.google.com/complete/search?' + new URLSearchParams({ client: 'firefox', ds: 'yt', hl: 'es', gl: process.env.TONEA_COUNTRY || 'CO', ie: 'utf-8', oe: 'utf-8', q }), { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    list = (JSON.parse(new TextDecoder('utf-8').decode(await r.arrayBuffer()))[1] || []).map(String);
  } catch {
    try { list = (await ytm.suggestions(q)).map(String); } catch { return res.json({ suggestions: [] }); }
  }
  list = [...new Set(list.map(s => s.trim()).filter(Boolean))].slice(0, 10);
  suggestCache.set(key, { at: Date.now(), list });
  if (suggestCache.size > 500) suggestCache.delete(suggestCache.keys().next().value);
  res.json({ suggestions: list });
});

// Foto del canal: la página del canal de YouTube la publica en og:image. Se guarda un día por canal.
// Si la página no responde se lanza un error, para no guardar un fallo pasajero como «sin foto».
const avatarCache = new Map(), AVATAR_TTL = 24 * 3600 * 1000;
const CHANNEL_URL = /^https:\/\/(www\.|m\.)?youtube\.com\/(channel\/[\w-]+|@[^/?#]+|c\/[^/?#]+|user\/[^/?#]+)\/?$/;
async function channelAvatar(url) {
  const hit = avatarCache.get(url);
  if (hit && Date.now() - hit.at < AVATAR_TTL) return hit.avatar;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept-Language': 'es' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const m = /<meta property="og:image" content="(https:\/\/yt3\.(?:googleusercontent|ggpht)\.com\/[^"]+)"/.exec(await r.text());
  const avatar = m ? m[1].replace(/=s\d+-/, '=s176-') : '';
  avatarCache.set(url, { at: Date.now(), avatar });
  return avatar;
}
app.get('/api/avatar', async (req, res) => {
  const url = String(req.query.url || '');
  if (!CHANNEL_URL.test(url)) return res.status(400).json({ error: 'Enlace de canal no válido.' });
  try { res.json({ avatar: await channelAvatar(url) }); } catch { res.json({ avatar: '', retry: true }); }
});

// Foto de un artista o canal por su nombre (los artistas de la biblioteca no traen enlace de canal):
// 1) el canal de YouTube que se llama igual (su foto original), 2) el artista de YouTube Music con ese nombre y
// 3) si YouTube rechaza esas búsquedas, el canal que encuentre yt-dlp. Solo vale un nombre que coincida: mejor las
// iniciales que la foto de otro. Si alguna búsqueda falló y no se encontró nada, se responde «retry» y no se guarda.
const photoCache = new Map();
const TOPIC = /\s*-\s*(topic|tema|tópico|thema|sujet|argomento|テーマ)$/i;
const plainName = s => String(s || '').toLowerCase().replace(TOPIC, '').normalize('NFKC').replace(/[\s\p{P}]+/gu, '');
const pickByName = (list, key, field = 'thumbnail') => list.filter(a => a[field]).find(a => plainName(a.name) === key) ||
  (key.length >= 4 ? list.filter(a => a[field]).find(a => { const k = plainName(a.name); return k.length >= 4 && (k.startsWith(key) || key.startsWith(k)); }) : null);
async function photoByName(name, key) {
  let failed = false;
  const tryIt = p => p.catch(() => { failed = true; return []; });
  const chans = await tryIt(ytm.channels(name));
  let best = pickByName(chans.filter(c => !TOPIC.test(c.name || '')), key) || pickByName(chans, key);
  if (best) return { avatar: best.thumbnail.replace(/=s\d+-/, '=s176-') };
  best = pickByName(await tryIt(ytm.search(name, 'artist')), key);
  if (best) return { avatar: best.thumbnail.replace(/=w\d+-h\d+/, '=w176-h176') };
  // yt-dlp: entre los primeros resultados están el propio canal y videos suyos, con el enlace del canal
  const d = await tryIt(runJson(['--flat-playlist', '-J', '--no-warnings', 'ytsearch6:' + name]).then(x => x.entries || []));
  const found = d.filter(Boolean).map(e => e.ie_key === 'YoutubeTab' ? { name: e.title || e.channel, url: e.channel_url || e.url } : { name: e.channel || e.uploader, url: e.channel_url });
  best = pickByName(found.filter(c => c.url && CHANNEL_URL.test(c.url)), key, 'url');
  if (best) { try { return { avatar: await channelAvatar(best.url) }; } catch { failed = true; } }
  return { avatar: '', retry: failed };
}
app.get('/api/channel-photo', async (req, res) => {
  const name = String(req.query.name || '').replace(/\s*-\s*topic$/i, '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Falta el nombre.' });
  const key = plainName(name), hit = photoCache.get(key);
  if (hit && Date.now() - hit.at < AVATAR_TTL) return res.json({ avatar: hit.avatar });
  const r = await photoByName(name, key);
  if (!r.retry) {
    photoCache.set(key, { at: Date.now(), avatar: r.avatar });
    if (photoCache.size > 500) photoCache.delete(photoCache.keys().next().value);
  }
  res.json(r);
});

// ---------- «Tendencias para ti» ----------
// Lo nuevo de los canales que te importan, de más a menos fuerte: tus suscripciones de YouTube si el perfil tiene
// Google vinculado (en el orden de relevancia que da el propio YouTube), los canales que sigues en Tonea y los
// artistas de tu biblioteca. De cada canal, sus últimos videos (con la API de YouTube si hay permiso; si no, yt-dlp).
const uploadsCache = new Map(), UPLOADS_TTL = 30 * 60 * 1000, gsubsCache = new Map(), chanByName = new Map();
// token de YouTube del perfil (se renueva solo); null si no hay permiso
async function ytToken(p) {
  const y = p && p.google && p.google.yt;
  if (!y || !G.id) return null;
  const v = S.unseal(y.enc);
  if (!v) { delete p.google.yt; saveProfiles(); return null; }   // cifrado con otro secreto: hay que volver a dar permiso
  if (v.access && Date.now() < y.exp - 60000) return v.access;
  const body = new URLSearchParams({ client_id: G.id, grant_type: 'refresh_token', refresh_token: v.refresh });
  if (G.secret) body.set('client_secret', G.secret);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(10000) });
  const t = await r.json();
  if (!r.ok || !t.access_token) { if (t.error === 'invalid_grant') { delete p.google.yt; saveProfiles(); } throw new Error(t.error || 'Google no renovó el permiso'); }
  y.enc = S.seal({ refresh: t.refresh_token || v.refresh, access: t.access_token }); y.exp = Date.now() + (t.expires_in || 3600) * 1000; saveProfiles();
  return t.access_token;
}
const ytData = (path, token) => fetch('https://www.googleapis.com/youtube/v3/' + path, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(12000) })
  .then(async r => { const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'YouTube ' + r.status); return j; });
// tus suscripciones, ordenadas por relevancia (el orden del algoritmo de YouTube); una hora en caché
async function googleSubs(p) {
  const hit = gsubsCache.get(p.id);
  if (hit && Date.now() - hit.at < 3600000) return hit.list;
  const token = await ytToken(p); if (!token) return [];
  const j = await ytData('subscriptions?part=snippet&mine=true&maxResults=50&order=relevance', token);
  const list = (j.items || []).map(i => ({ name: i.snippet.title, url: 'https://www.youtube.com/channel/' + i.snippet.resourceId.channelId, id: i.snippet.resourceId.channelId }));
  gsubsCache.set(p.id, { at: Date.now(), list });
  return list;
}
// El canal de YouTube de un artista de la biblioteca (por su nombre exacto, sin los canales automáticos «- Topic»,
// que no tienen videos propios). Si la búsqueda de canales no lo encuentra (el canal puede llamarse en otro alfabeto,
// p. ej. «柊マグネタイト»), se mira a quién pertenecen los videos que encuentra yt-dlp con ese nombre.
async function channelUrlByName(name) {
  const key = plainName(name);
  if (chanByName.has(key)) return chanByName.get(key);
  let failed = false;
  const own = list => list.filter(c => c.url && !TOPIC.test(c.name || ''));
  let c = pickByName(own(await ytm.channels(name).catch(() => { failed = true; return []; })), key, 'url');
  if (!c) {
    const d = await runJson(['--flat-playlist', '-J', '--no-warnings', 'ytsearch6:' + name]).then(x => x.entries || []).catch(() => { failed = true; return []; });
    c = pickByName(own(d.filter(Boolean).map(e => e.ie_key === 'YoutubeTab' ? { name: e.title || e.channel, url: e.channel_url || e.url } : { name: e.channel || e.uploader, url: e.channel_url })).filter(x => CHANNEL_URL.test(x.url || '')), key, 'url');
  }
  const url = c ? c.url : '';
  if (c || !failed) { chanByName.set(key, url); if (chanByName.size > 300) chanByName.delete(chanByName.keys().next().value); }
  return url;
}
const isoToSecs = d => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || ''); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
// últimos videos de un canal (30 min en caché)
async function channelUploads(ch, token) {
  const hit = uploadsCache.get(ch.url);
  if (hit && Date.now() - hit.at < (hit.list.length ? UPLOADS_TTL : 10 * 60000)) return hit.list;
  return channelUploadsFresh(ch, token).catch(e => { uploadsCache.set(ch.url, { at: Date.now(), list: [] }); throw e; });
}
async function channelUploadsFresh(ch, token) {
  let list = [];
  const id = (/\/channel\/(UC[\w-]+)/.exec(ch.url) || [])[1];
  if (token && id) {   // con permiso de YouTube: la lista de subidas del canal (rápido y barato)
    const pl = await ytData('playlistItems?part=snippet,contentDetails&maxResults=6&playlistId=UU' + id.slice(2), token);
    const ids = (pl.items || []).map(i => i.contentDetails.videoId);
    const v = ids.length ? await ytData('videos?part=contentDetails,statistics&id=' + ids.join(','), token) : { items: [] };
    const extra = Object.fromEntries((v.items || []).map(i => [i.id, i]));
    list = (pl.items || []).map(i => ({
      id: i.contentDetails.videoId, title: i.snippet.title, channel: i.snippet.channelTitle || ch.name, channelUrl: ch.url,
      duration: isoToSecs(extra[i.contentDetails.videoId]?.contentDetails?.duration), views: +(extra[i.contentDetails.videoId]?.statistics?.viewCount || 0),
      at: Date.parse(i.contentDetails.videoPublishedAt || i.snippet.publishedAt) || 0,
      thumbnail: 'https://i.ytimg.com/vi/' + i.contentDetails.videoId + '/mqdefault.jpg', url: 'https://www.youtube.com/watch?v=' + i.contentDetails.videoId
    }));
  } else {
    const d = await runJson(['--flat-playlist', '-J', '--no-warnings', '--playlist-end', '6', ch.url.replace(/\/$/, '') + '/videos'], 45000);
    list = (d.entries || []).filter(e => e && e.id && e.live_status !== 'is_upcoming').map(e => ({
      id: e.id, title: e.title, channel: d.channel || d.uploader || ch.name, channelUrl: ch.url, duration: e.duration || 0, views: e.view_count || 0, at: (e.timestamp || 0) * 1000,
      thumbnail: 'https://i.ytimg.com/vi/' + e.id + '/mqdefault.jpg', url: 'https://www.youtube.com/watch?v=' + e.id
    }));
  }
  uploadsCache.set(ch.url, { at: Date.now(), list });
  if (uploadsCache.size > 200) uploadsCache.delete(uploadsCache.keys().next().value);
  return list;
}
// Recorre la lista con como mucho n tareas a la vez.
async function eachLimit(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch(() => null); } }));
  return out;
}
// body: { subs: [{ name, url }], artists: [nombres] } (los canales que sigues en Tonea y los artistas de tu biblioteca)
app.post('/api/foryou', async (req, res) => {
  const u = getUser(req), p = u && profileById(u.id), b = req.body || {};
  // Con la sesión de YouTube (la de YouTube Music): tu inicio de YouTube tal cual y tu historial para «Seguir viendo».
  const cookie = ytmCookie(req);
  if (cookie) {
    try {
      const f = await ytm.ytFeed(cookie);
      if (f.home.length) return res.json({ results: f.home, history: f.history, source: 'youtube', channels: 0 });
    } catch (e) { console.warn('YouTube (inicio con sesión):', e.message); }
  }
  let source = 'tonea', channels = [], token = null;
  if (p && p.google && p.google.yt) {
    try { token = await ytToken(p); channels = await googleSubs(p); if (channels.length) source = 'google'; } catch (e) { console.warn('YouTube (suscripciones):', e.message); }
  }
  const seen = new Set(channels.map(c => c.url));
  const add = c => { if (c && c.url && CHANNEL_URL.test(c.url) && !seen.has(c.url)) { seen.add(c.url); channels.push(c); } };
  for (const s of (Array.isArray(b.subs) ? b.subs : []).slice(0, 30)) add({ name: String(s.name || '').slice(0, 80), url: String(s.url || '') });
  // artistas de la biblioteca: los primeros que tengan canal propio
  const artists = (Array.isArray(b.artists) ? b.artists : []).map(a => String(a || '').trim().slice(0, 80)).filter(Boolean).slice(0, 8);
  if (channels.length < 12) for (const [i, url] of (await eachLimit(artists, 3, channelUrlByName)).entries()) add(url && { name: artists[i], url });
  channels = channels.slice(0, 12);
  if (!channels.length) return res.json({ results: [], source: 'none', channels: 0 });
  const per = await eachLimit(channels, 4, c => channelUploads(c, token));
  // Se intercalan: lo más nuevo de cada canal primero, en el orden de las fuentes (las suscripciones más relevantes antes).
  const results = [], ids = new Set();
  for (let k = 0; k < 6; k++) for (const list of per) { const v = list && list[k]; if (v && !ids.has(v.id)) { ids.add(v.id); results.push(v); } }
  res.json({ results: results.slice(0, 36), source, channels: per.filter(l => l && l.length).length });
});

// Carátula de respaldo: la de iTunes (gratis, sin clave) para esa canción o álbum, cuando la de YouTube no carga.
// Solo vale si el título coincide y, si se sabe, el artista. Se guarda un día (los fallos de red no se guardan).
const coverCache = new Map();
const bareTitle = s => String(s || '').replace(/【[^】]*】|\[[^\]]*\]|\([^)]*\)|（[^）]*）/g, ' ').replace(/\s(ft|feat)\.?\s.*$/i, '').split(/\s[-–—|]\s|\s*[／⧸]\s*/)[0].trim();
app.get('/api/cover', async (req, res) => {
  const type = req.query.type === 'album' ? 'album' : 'song';
  const title = bareTitle(String(req.query.title || '').slice(0, 160)), artist = String(req.query.artist || '').replace(/\s*-\s*topic$/i, '').trim().slice(0, 80);
  if (!title) return res.status(400).json({ error: 'Falta el título.' });
  const key = type + ':' + plainName(title) + ':' + plainName(artist), hit = coverCache.get(key);
  if (hit && Date.now() - hit.at < AVATAR_TTL) return res.json({ cover: hit.cover });
  const t = plainName(title), a = plainName(artist);
  const okTitle = n => { const k = plainName(n); return k && (k === t || (Math.min(k.length, t.length) >= 3 && (k.startsWith(t) || t.startsWith(k)))); };
  const okArtist = n => !a || (k => k && (k.includes(a) || a.includes(k)))(plainName(n));
  // tiendas: la japonesa primero si el título está en japonés, coreano o chino
  const stores = /[぀-ヿ㐀-鿿가-힯]/.test(title) ? ['JP', 'US'] : [process.env.TONEA_COUNTRY || 'CO', 'US'];
  try {
    let cover = '';
    for (const country of stores) {
      const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: (title + ' ' + artist).trim(), media: 'music', entity: type, limit: '15', country }), { signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error('iTunes ' + r.status);
      const hitItem = ((await r.json()).results || []).find(x => okTitle(type === 'album' ? x.collectionName : x.trackName) && okArtist(x.artistName) && x.artworkUrl100);
      if (hitItem) { cover = hitItem.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.'); break; }
    }
    coverCache.set(key, { at: Date.now(), cover });
    if (coverCache.size > 500) coverCache.delete(coverCache.keys().next().value);
    res.json({ cover });
  } catch { res.json({ cover: '', retry: true }); }
});

// ---------- YouTube Music y letras ----------
const musicRoute = fn => async (req, res) => {
  try { res.json(await fn(req)); } catch (e) { console.warn('YouTube Music:', e.message); res.status(502).json({ error: 'YouTube Music no respondió. Inténtalo de nuevo en un momento.' }); }
};
app.get('/api/music/search', musicRoute(req => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (!q) throw new Error('vacío');
  return ytm.search(q, String(req.query.type || 'song')).then(results => ({ results }));
}));
// Álbumes (MPRE…) o listas y mixes de YouTube Music (con tu sesión, si la hay: tus mixes personales)
app.get('/api/music/album/:id', musicRoute(req => {
  const id = String(req.params.id).slice(0, 80);
  if (!/^[\w-]+$/.test(id)) throw new Error('id no válido');
  return /^MPRE/.test(id) ? ytm.getAlbum(id) : ytm.getList(id, ytmCookie(req));
}));
// Tu página de inicio de YouTube Music (necesita haber iniciado sesión en YouTube Music desde la app del teléfono)
app.get('/api/music/home', musicRoute(async req => {
  const cookie = ytmCookie(req);
  if (!cookie) return { login: false, sections: [] };
  try { const [sections, library] = await Promise.all([ytm.home(cookie), ytm.library(cookie).catch(() => [])]); return { login: true, sections, library }; }
  catch (e) { console.warn('YouTube Music (inicio):', e.message); return { login: true, error: 'YouTube Music no respondió con tu sesión. Si sigue pasando, vuelve a iniciar sesión.', sections: [] }; }
}));
app.get('/api/music/artist/:id', musicRoute(req => ytm.getArtist(String(req.params.id).slice(0, 64))));
app.get('/api/music/explore', musicRoute(() => ytm.explore()));
// La grabación de álbum de un videoclip (para descargar la canción sin intros ni escenas).
app.get('/api/music/match', async (req, res) => {
  try { res.json({ song: await ytm.matchSong({ title: String(req.query.title || ''), channel: String(req.query.channel || ''), duration: Number(req.query.duration) || 0 }) }); }
  catch { res.json({ song: null }); }
});
// Letra de un archivo de la biblioteca (.lrc guardado o se busca y se guarda) o de una canción cualquiera.
// Si la letra guardada no tiene tiempos, se busca otra vez la sincronizada (una vez por archivo cada vez que se abre Tonea).
const relooked = new Set();
// Añade la pronunciación si la letra está en japonés, coreano o chino ({ roman: { "línea": "romaji" } }).
async function withRoman(l) {
  if (!l || !(l.synced || l.plain)) return l || { synced: '', plain: '', source: '' };
  try { return { ...l, roman: await romanize(l.synced || l.plain) }; } catch (e) { console.warn('romaji:', e.message); return l; }
}
app.get('/api/lyrics', async (req, res) => {
  const f = req.query.file ? safeName(req, req.query.file) : null;
  if (f) {
    // offset: el ajuste fino que el usuario hizo a mano en esta canción (segundos; positivo = la letra va más tarde)
    const send = async l => res.json({ ...(await withRoman(l)), offset: +readMeta(f.full).lyricsOffset || 0 });
    const lrc = sidecar(f.full, '.lrc');
    const had = fs.existsSync(lrc) ? fs.readFileSync(lrc, 'utf8') : '', hadSynced = /^\[\d+:\d/m.test(had);
    const stored = had ? (hadSynced ? { synced: had, plain: '', source: 'archivo' } : { synced: '', plain: had, source: 'archivo' }) : null;
    // «Buscar otra vez» (refresh=1): se busca de nuevo aunque ya haya letra; si sale algo, sustituye a la guardada
    // y el ajuste a mano se pone a cero (era para la letra anterior).
    if (req.query.refresh) {
      relooked.add(f.full);
      const l = await findLyrics(readMeta(f.full)).catch(() => null);
      if (l && (l.synced || (l.plain && !hadSynced))) { saveLyrics(f.full, l); setLyricsOffset(f.full, 0); return send(l); }
      return send(stored);
    }
    if (stored && (hadSynced || relooked.has(f.full))) return send(stored);
    relooked.add(f.full);
    const l = await findLyrics(readMeta(f.full)).catch(() => null);
    if (l && (l.synced || !stored)) { saveLyrics(f.full, l); return send(l); }
    return send(stored);
  }
  const l = await findLyrics({ artist: String(req.query.artist || ''), title: String(req.query.title || ''), duration: Number(req.query.duration) || 0, videoId: String(req.query.id || '') }).catch(() => null);
  res.json(await withRoman(l));
});

// Ajuste fino de la letra de un archivo (se guarda en su ficha .json y vale para siempre en esa canción).
function setLyricsOffset(full, offset) {
  const file = sidecar(full, '.json'), m = readMeta(full);
  if (offset) m.lyricsOffset = Math.round(offset * 100) / 100; else delete m.lyricsOffset;
  try { fs.writeFileSync(file, JSON.stringify(m)); } catch { /* sin disco */ }
}
app.post('/api/lyrics/offset', (req, res) => {
  const b = req.body || {}, f = safeName(req, b.file), offset = Number(b.offset);
  if (!f) return res.status(404).json({ error: 'Archivo no encontrado.' });
  if (!Number.isFinite(offset) || Math.abs(offset) > 30) return res.status(400).json({ error: 'Ajuste no válido.' });
  setLyricsOffset(f.full, offset);
  res.json({ ok: true, offset });
});

// ---------- descargas ----------
const jobs = new Map();
const queue = [];
let running = 0;

// Junto a cada archivo: NOMBRE.json (título, artista, portada…), NOMBRE.lrc (letra) y NOMBRE.jpg (portada).
// (En Android van a la carpeta de fichas, TONEA_META_DIR.)
const sidecar = (full, ext) => {
  const f = ext === '.json' ? full + '.json' : full.replace(/\.[^.\\/]+$/, '') + ext;
  return META ? path.join(META, path.basename(f)) : f;
};
function readMeta(full) {
  try { return JSON.parse(fs.readFileSync(sidecar(full, '.json'), 'utf8')); } catch { return { title: cleanTitle(path.basename(full)), artist: '' }; }
}
const cleanTitle = n => n.replace(/\.[^.]+$/, '').replace(/\s\[[\w-]{6,}\](\s\([^)]*\))?$/, '');
// Nombre con el que se guarda un archivo en el equipo (botón «Guardar»): «Canción - Autor.ext», sin el id del video
// ni la calidad, aunque el archivo de la biblioteca sea de antes y aún los lleve.
function saveAsName(full) {
  const m = readMeta(full), ext = path.extname(full);
  const title = String(m.title || cleanTitle(path.basename(full))).trim();
  const artist = String(m.artist || '').replace(/\s*-\s*topic\b/gi, '').trim();
  const name = artist && !title.toLowerCase().includes(artist.toLowerCase()) ? title + ' - ' + artist : title;
  // caracteres que Windows no admite en un nombre de archivo
  return (name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Tonea') + ext;
}
function saveLyrics(full, l) {
  const text = l.synced || l.plain;
  if (text) try { fs.writeFileSync(sidecar(full, '.lrc'), text); } catch { /* sin disco */ }
  markLyricsRetry(full, l.retry);
}
// Si YouTube no respondió al buscar o ajustar la letra, se anota en la ficha para que el repaso lo vuelva a intentar.
function markLyricsRetry(full, retry) {
  const file = sidecar(full, '.json');
  if (!fs.existsSync(file)) return;
  const m = readMeta(full);
  if (!!m.lyricsRetry === !!retry) return;
  if (retry) m.lyricsRetry = true; else delete m.lyricsRetry;
  try { fs.writeFileSync(file, JSON.stringify(m)); } catch { /* sin disco */ }
}

const SB_REMOVE = 'sponsor,selfpromo,interaction,music_offtopic';
function buildArgs(job) {
  const base = [
    '--no-playlist', '--no-warnings', '--color', 'never', '--newline', '--progress',
    '--progress-template', 'download:TNP|%(info.format_id)s|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
    '--progress-template', 'postprocess:TNPP|%(progress.status)s',
    // Nombre del archivo: «Canción - Autor», sin el id del video ni la calidad. El autor es el primero de la lista de
    // artistas (YouTube repite a veces el mismo: "A, A, A") o, si no hay, el canal.
    '--ffmpeg-location', FFMPEG_DIR, '-P', job.dir, ...(process.env.TONEA_TEMP ? ['-P', 'temp:' + process.env.TONEA_TEMP] : []), '-o', '%(track,title).100B - %(artists.0,artist,creator,uploader,channel).60B.%(ext)s',
    // los canales automáticos de YouTube Music se llaman «Artista - Topic»: en el nombre y en los datos va solo el artista
    '--replace-in-metadata', 'artist,creator,uploader,channel', '\\s*-\\s*Topic$', '',
    '--windows-filenames', '--no-mtime', '--embed-metadata',
    // separado por tabuladores: los títulos llevan a veces "|"
    '--print', 'after_move:TNM\t%(artist,creator,uploader,channel|)s\t%(track,title|)s\t%(album|)s\t%(duration|0)s\t%(id)s',
    '--print', 'after_move:filepath'
  ];
  // Portada: se guarda al lado (para la biblioteca) y, donde el formato lo admite, dentro del archivo.
  const canEmbed = job.kind === 'audio' ? job.format !== 'wav' : job.format !== 'webm';
  if (job.cover) {
    base.push('--write-thumbnail', '--convert-thumbnails', 'jpg');
    if (canEmbed) base.push('--embed-thumbnail');
    // En la música, la portada se recorta cuadrada como la de un disco.
    if (canEmbed && job.kind === 'audio') base.push('--ppa', `EmbedThumbnail+ffmpeg_o:-c:v mjpeg -vf crop="'if(gt(ih,iw),iw,ih)':'if(gt(iw,ih),ih,iw)'"`);
  }
  // SponsorBlock: quita patrocinios, autopromoción y, en los videoclips, las partes sin música.
  // Se anotan los trozos quitados para adelantar la letra lo mismo.
  if (job.sponsor) base.push('--sponsorblock-remove', SB_REMOVE, '--print', 'after_move:TNS\t%(sponsorblock_chapters)j');
  if (job.kind === 'audio') {
    // "original": el audio de YouTube tal cual (Opus o AAC), sin volver a comprimirlo.
    const args = job.format === 'original' ? ['-f', 'ba', '-x'] : ['-x', '--audio-format', job.format];
    if (job.format === 'mp3' || job.format === 'm4a' || job.format === 'opus') args.push('--audio-quality', job.quality + 'K');
    return [...base, ...args, '--', job.url];
  }
  const h = job.quality === 'best' ? '' : '[height<=?' + job.quality + ']'; // "<=?" tolera sitios que no declaran la altura
  let f;
  if (job.format === 'mp4') f = `bv*${h}[vcodec^=avc1]+ba[acodec^=mp4a]/bv*${h}+ba/b${h}`;
  else if (job.format === 'webm') f = `bv*${h}[ext=webm]+ba[ext=webm]/bv*${h}+ba/b${h}`;
  else f = `bv*${h}+ba/b${h}`;
  // subtítulos (español e inglés, también los automáticos) dentro del video
  if (job.subs) base.push('--write-subs', '--write-auto-subs', '--sub-langs', 'es,es-419,en', '--embed-subs');
  // --remux-video también cubre los archivos que ya vienen en un solo flujo (no pasan por la mezcla de video y audio)
  const remux = job.format === 'mp4' || job.format === 'mkv' ? ['--remux-video', job.format] : [];
  return [...base, '-f', f, '--merge-output-format', job.format, ...remux, '--', job.url];
}

// Ajustes del equipo (los guarda la pantalla «Ajustes»): cuántas descargas van a la vez.
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const settings = { parallel: MAX_PARALLEL };
try { Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch { /* por defecto */ }
// Red del teléfono (la avisa la app de Android): con «solo con Wi-Fi», las descargas esperan en la cola.
const netState = { wifi: true, metered: false, at: 0 };
const waitingWifi = () => !!(YT_ANDROID && settings.wifiOnly && netState.wifi === false);
function pump() {
  if (waitingWifi()) return;
  while (running < (settings.parallel || MAX_PARALLEL) && queue.length) {
    const job = queue.shift();
    if (job.status === 'canceled') continue;
    running++;
    runJob(job).finally(() => { running--; pump(); });
  }
}

function runJob(job) {
  return new Promise(resolve => {
    if (!fs.existsSync(YTDLP)) { job.status = 'error'; job.error = 'Falta yt-dlp. Ejecuta "npm run setup".'; return resolve(); }
    job.status = 'downloading';
    const p = spawnYtdlp(buildArgs(job));
    job.proc = p;
    let buf = '', errTail = '';
    const onLine = raw => {
      const line = raw.trim();
      if (!line) return;
      if (line.startsWith('TNM\t')) {
        const [, artist, title, album, duration, id] = line.split('\t');
        // YouTube Music repite a veces el mismo artista: "A, A, A"
        job.meta = { artist: [...new Set(artist.split(/\s*,\s*/).filter(Boolean))].join(', '), title, album, duration: Number(duration) || 0, id };
      } else if (line.startsWith('TNS\t')) {
        try {
          const cut = JSON.parse(line.slice(4)).filter(c => SB_REMOVE.split(',').includes(c.category)).map(c => [+c.start_time, +c.end_time]).sort((a, b) => a[0] - b[0]);
          if (cut.length) job.cut = cut;
        } catch { /* sin trozos ("NA") */ }
      } else if (line.startsWith('TNPP|')) {
        if (line.includes('started')) { job.status = 'converting'; job.percent = 99; job.speed = ''; job.eta = ''; }
      } else if (line.startsWith('TNP|')) {
        // yt-dlp informa cada flujo (video y audio) por separado: se combinan en un solo porcentaje.
        const [, fid, pct, speed, eta] = line.split('|');
        if (fid !== job.fid) { if (job.fid && job.streamMax >= 90) job.stream++; job.fid = fid; job.streamMax = 0; }
        const n = parseFloat(pct);
        if (!Number.isNaN(n) && (n < 100 || job.streamMax > 0)) job.streamMax = Math.max(job.streamMax, n);
        const total = job.kind === 'video' ? 2 : 1;
        if (job.status === 'downloading') job.percent = Math.min(99, ((job.stream + job.streamMax / 100) / total) * 100);
        job.speed = (speed || '').trim().replace(/^Unknown.*/, '');
        job.eta = (eta || '').trim().replace(/^Unknown.*/, '');
      } else if (fs.existsSync(line)) {
        job.file = path.basename(line);
      }
    };
    p.stdout.on('data', d => { buf += d; const parts = buf.split(/\r?\n/); buf = parts.pop(); parts.forEach(onLine); });
    // el progreso de la conversión (TNPP) llega por stderr cuando se usa --print
    let ebuf = '';
    p.stderr.on('data', d => {
      ebuf += d; const parts = ebuf.split(/\r?\n/); ebuf = parts.pop();
      for (const l of parts) { if (/^TNPP?\|/.test(l.trim())) onLine(l); else if (l.trim()) errTail = (errTail + l + '\n').slice(-600); }
    });
    p.on('error', e => { job.status = 'error'; job.error = e.message; resolve(); });
    p.on('close', code => {
      if (buf) onLine(buf);
      job.proc = null;
      if (job.status === 'canceled' || job.status === 'paused') return resolve();
      if (code === 0 && job.file) { job.status = 'done'; job.percent = 100; job.speed = ''; job.eta = ''; finishJob(job); }
      else if (job.subs) {
        // YouTube limita a veces los subtítulos automáticos («demasiadas solicitudes»): se baja sin ellos
        console.warn('Subtítulos: se reintenta sin ellos:', errTail.trim().split('\n').filter(Boolean).pop());
        Object.assign(job, { subs: false, status: 'queued', percent: 0, speed: '', eta: '', file: null, error: null, fid: null, stream: 0, streamMax: 0 });
        queue.push(job);
      } else {
        const last = errTail.trim().split('\n').filter(Boolean).pop() || 'La descarga falló.';
        job.error = friendlyError(last);
        if (!job.autoUpdated && OUTDATED.test(errTail)) {
          // Puede ser que el sitio cambió: se actualiza yt-dlp y, si había versión nueva, se reintenta una vez.
          job.autoUpdated = true; job.status = 'updating';
          updateYtdlp().then(r => {
            if (!jobs.has(job.id) || job.status !== 'updating') return;
            if (r.changed) { Object.assign(job, { status: 'queued', percent: 0, speed: '', eta: '', file: null, error: null, fid: null, stream: 0, streamMax: 0 }); queue.push(job); pump(); }
            else job.status = 'error';
          });
        } else job.status = 'error';
      }
      resolve();
    });
  });
}

// Al terminar: ficha con los datos de la canción y, si se pidió, la letra.
function finishJob(job) {
  const full = path.join(job.dir, job.file), m = job.meta || {};
  const jpg = sidecar(full, '.jpg');
  if (META) {   // yt-dlp deja la portada al lado del archivo: se pasa a la carpeta de fichas
    const near = full.replace(/\.[^.\\/]+$/, '') + '.jpg';
    try { if (fs.existsSync(near)) { fs.copyFileSync(near, jpg); fs.unlinkSync(near); } } catch { /* se queda donde está */ }
  }
  const meta = {
    title: m.title || job.title, artist: m.artist || '', album: m.album || '', duration: m.duration || 0, id: m.id || '',
    url: job.url, thumbnail: job.thumbnail, cover: fs.existsSync(jpg) ? path.basename(jpg) : '', ...(job.lyrics ? {} : { noLyrics: true }), ...(job.cut ? { cut: job.cut } : {})
  };
  try { fs.writeFileSync(sidecar(full, '.json'), JSON.stringify(meta)); } catch { /* sin disco */ }
  if (job.syncId) markSynced(job.syncId, idOfUrl(job.url));
  if (job.lyrics && job.kind === 'audio') findLyrics(meta).then(l => { if (l) saveLyrics(full, l); }).catch(() => {});
}

// Repaso de letras: las canciones de la biblioteca sin letra, o con la letra sin tiempos, se vuelven a buscar solas
// (al abrir Tonea y cada 6 horas), por si la búsqueda falló al descargar (LRCLib caído, título raro…).
// Cada archivo se intenta una vez por sesión, de uno en uno para no saturar LRCLib ni YouTube.
let sweeping = false;
async function lyricsSweep() {
  if (sweeping) return;
  sweeping = true;
  let fixed = 0;
  try {
    const dirs = [DL, ...fs.readdirSync(DL).filter(n => n.startsWith('u_')).map(n => path.join(DL, n))];
    for (const dir of dirs) {
      for (const n of fs.readdirSync(dir)) {
        const full = path.join(dir, n);
        if (!AUDIO_EXT.includes(path.extname(n).slice(1).toLowerCase()) || !fs.existsSync(sidecar(full, '.json'))) continue;
        const m = readMeta(full), lrc = sidecar(full, '.lrc');
        const had = fs.existsSync(lrc) ? fs.readFileSync(lrc, 'utf8') : '';
        // Las pendientes de YouTube se reintentan en cada repaso; las demás, una vez por sesión.
        if (m.noLyrics || (!m.lyricsRetry && (relooked.has(full) || /^\[\d+:\d/m.test(had)))) continue;
        relooked.add(full);
        const l = await findLyrics(m).catch(() => null);
        if (l && (l.synced || (l.plain && !had))) { saveLyrics(full, l); fixed++; }
        else if (l) markLyricsRetry(full, l.retry);
      }
    }
  } catch (e) { console.warn('letras:', e.message); }
  sweeping = false;
  if (fixed) console.log(`Letras: ${fixed} canción(es) completada(s).`);
}

const FORMATS = { video: ['mp4', 'webm', 'mkv'], audio: ['mp3', 'm4a', 'opus', 'wav', 'original'] };
// Valida las opciones de descarga que envía la página (las mismas para una descarga suelta, una lista o una lista sincronizada).
function readOptions(b) {
  const kind = b.kind === 'audio' ? 'audio' : 'video';
  const format = String(b.format || '').toLowerCase();
  if (!FORMATS[kind].includes(format)) return null;
  let quality;
  if (kind === 'audio') quality = [128, 192, 256, 320].includes(Number(b.quality)) ? Number(b.quality) : 192;
  else quality = b.quality === 'best' ? 'best' : [144, 240, 360, 480, 720, 1080, 1440, 2160].includes(Number(b.quality)) ? Number(b.quality) : 720;
  return { kind, format, quality, sponsor: !!b.sponsor, lyrics: b.lyrics !== false, cover: b.cover !== false, subs: kind === 'video' && !!b.subs };
}
function addJob(it, opts, owner, dir, created, syncId) {
  const job = {
    id: crypto.randomUUID(), url: it.url, ...opts,
    title: String(it.title || it.url).slice(0, 200), thumbnail: String(it.thumbnail || ''),
    status: 'queued', percent: 0, speed: '', eta: '', file: null, error: null, created, proc: null,
    fid: null, stream: 0, streamMax: 0, owner, dir, syncId: syncId || null, meta: null
  };
  jobs.set(job.id, job);
  queue.push(job);
  return job;
}

app.post('/api/download', (req, res) => {
  const b = req.body || {};
  // Un solo enlace ({ url, title, thumbnail }) o varios a la vez ({ items: [...] }, p. ej. una lista de reproducción).
  const many = Array.isArray(b.items);
  const list = (many ? b.items.slice(0, PLAYLIST_MAX) : [b]).map(it => ({ url: parseUrl(it && it.url), title: it && it.title, thumbnail: it && it.thumbnail })).filter(it => it.url);
  const opts = readOptions(b);
  if (!list.length) return res.status(400).json({ error: 'Enlace no válido.' });
  if (!opts) return res.status(400).json({ error: 'Formato no permitido.' });
  const owner = ownerOf(req), dir = userDir(req), now = Date.now();
  const created = list.map((it, i) => addJob(it, opts, owner, dir, now - i)); // -i: conserva el orden de la lista
  pump();
  res.status(201).json(many ? created.map(publicJob) : publicJob(created[0]));
});

// ---------- listas que se mantienen descargadas ----------
// Se revisan al arrancar y cada 6 horas; lo que se añadió a la lista desde la última vez se descarga con las mismas opciones.
const SYNC_FILE = path.join(DATA, 'synced.json');
let synced = [];
try { synced = JSON.parse(fs.readFileSync(SYNC_FILE, 'utf8')); } catch { /* ninguna */ }
const saveSynced = () => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(SYNC_FILE, JSON.stringify(synced, null, 1)); } catch { /* sin disco */ } };
function markSynced(syncId, videoId) {
  const s = synced.find(x => x.id === syncId);
  if (s && videoId && !s.done.includes(videoId)) { s.done.push(videoId); saveSynced(); }
}
const idOfUrl = u => (/[?&]v=([\w-]{11})/.exec(u) || /youtu\.be\/([\w-]{11})/.exec(u) || [])[1] || u;
async function syncOne(s) {
  const pl = await runJson(['-J', '--flat-playlist', '--yes-playlist', '--no-warnings', '--playlist-end', String(PLAYLIST_MAX), '--', s.url], 120000).then(summarizePlaylist);
  if (!pl) throw new Error('No se pudo leer la lista.');
  const busy = new Set([...jobs.values()].filter(j => j.syncId === s.id && j.status !== 'error' && j.status !== 'canceled').map(j => idOfUrl(j.url)));
  const missing = pl.entries.filter(e => !s.done.includes(idOfUrl(e.url)) && !busy.has(idOfUrl(e.url)));
  const now = Date.now();
  missing.forEach((e, i) => addJob(e, s.opts, s.owner, s.dir, now - i, s.id));
  Object.assign(s, { title: pl.title || s.title, count: pl.count, lastSync: now, error: '' });
  saveSynced(); pump();
  return missing.length;
}
async function syncAll() {
  for (const s of synced) { try { await syncOne(s); } catch (e) { s.error = e.message; saveSynced(); } }
}
const publicSync = s => ({ id: s.id, title: s.title, url: s.url, count: s.count || 0, done: s.done.length, lastSync: s.lastSync || 0, error: s.error || '', format: s.opts.format });
app.get('/api/synced', (req, res) => { const me = ownerOf(req); res.json(synced.filter(s => s.owner === me).map(publicSync)); });
app.post('/api/synced', async (req, res) => {
  const b = req.body || {}, url = parseUrl(b.url), opts = readOptions(b);
  if (!url || !isPlaylistUrl(url)) return res.status(400).json({ error: 'Ese enlace no es una lista de reproducción.' });
  if (!opts) return res.status(400).json({ error: 'Formato no permitido.' });
  const owner = ownerOf(req);
  let s = synced.find(x => x.owner === owner && x.url === url);
  if (!s) { s = { id: crypto.randomUUID(), url, title: String(b.title || 'Lista').slice(0, 200), owner, dir: userDir(req), opts, done: [], added: Date.now() }; synced.push(s); }
  else s.opts = opts;
  saveSynced();
  try { const added = await syncOne(s); res.status(201).json({ ...publicSync(s), added }); }
  catch (e) { res.status(422).json({ error: e.message }); }
});
app.post('/api/synced/:id/run', async (req, res) => {
  const s = synced.find(x => x.id === req.params.id && x.owner === ownerOf(req));
  if (!s) return res.status(404).json({ error: 'No existe esa lista.' });
  try { res.json({ ...publicSync(s), added: await syncOne(s) }); } catch (e) { res.status(422).json({ error: e.message }); }
});
app.delete('/api/synced/:id', (req, res) => {
  const i = synced.findIndex(x => x.id === req.params.id && x.owner === ownerOf(req));
  if (i < 0) return res.status(404).json({ error: 'No existe esa lista.' });
  synced.splice(i, 1); saveSynced();
  res.json({ ok: true });
});

const publicJob = j => ({ id: j.id, title: j.title, thumbnail: j.thumbnail, kind: j.kind, format: j.format, quality: j.quality, status: j.status, percent: j.percent, speed: j.speed, eta: j.eta, file: j.file, dl: j.file ? dlLink(j.owner, j.file) : '', error: j.error, created: j.created, waiting: j.status === 'queued' && waitingWifi() ? 'wifi' : '' });

// Para la app de Android: todas las descargas (de cualquier perfil), para la notificación de progreso y la de
// «descarga completada». Solo existe en el teléfono y solo responde al propio teléfono.
app.get('/api/android/jobs', (req, res) => {
  if (!YT_ANDROID || !isLocal(req)) return res.status(404).end();
  res.json([...jobs.values()].sort((a, b) => a.created - b.created).map(j => ({ id: j.id, title: j.title, kind: j.kind, status: j.status, percent: j.percent || 0, error: j.error || '' })));
});
app.get('/api/jobs', (req, res) => {
  const me = ownerOf(req);
  res.json([...jobs.values()].filter(j => j.owner === me).sort((a, b) => b.created - a.created).map(publicJob));
});

app.post('/api/jobs/:id/retry', (req, res) => {
  const j = jobs.get(req.params.id);
  if (!j || j.owner !== ownerOf(req)) return res.status(404).json({ error: 'No existe esa descarga.' });
  if (j.status !== 'error') return res.status(409).json({ error: 'Solo se pueden reintentar las descargas con error.' });
  Object.assign(j, { status: 'queued', percent: 0, speed: '', eta: '', file: null, error: null, fid: null, stream: 0, streamMax: 0, created: Date.now() });
  queue.push(j);
  pump();
  res.json(publicJob(j));
});

// Pausar: se detiene yt-dlp y el trozo descargado se queda; al reanudar, yt-dlp sigue donde iba.
const ownJob = (req, res) => { const j = jobs.get(req.params.id); if (!j || j.owner !== ownerOf(req)) { res.status(404).json({ error: 'No existe esa descarga.' }); return null; } return j; };
app.post('/api/jobs/:id/pause', (req, res) => {
  const j = ownJob(req, res); if (!j) return;
  if (!['queued', 'downloading'].includes(j.status) || j.convert) return res.status(409).json({ error: 'Solo se pueden pausar las descargas en curso.' });
  const running = j.status === 'downloading';
  Object.assign(j, { status: 'paused', speed: '', eta: '' });
  const qi = queue.indexOf(j); if (qi >= 0) queue.splice(qi, 1);
  if (running) killTree(j.proc);
  res.json(publicJob(j));
});
app.post('/api/jobs/:id/resume', (req, res) => {
  const j = ownJob(req, res); if (!j) return;
  if (j.status !== 'paused') return res.status(409).json({ error: 'Esa descarga no está en pausa.' });
  j.status = 'queued'; queue.push(j); pump();
  res.json(publicJob(j));
});
// Ajustes de escritorio (solo desde el propio PC): carpeta de descargas, teléfono en la misma Wi-Fi y fuera de casa.
// Se aplican al reiniciar Tonea; «restart» dice si hay cambios pendientes.
const DL_DEFAULT = process.env.TONEA_DL_DEFAULT ? path.resolve(process.env.TONEA_DL_DEFAULT) : DL;
function deskSettings() {
  const want = settings.downloadDir ? path.resolve(settings.downloadDir) : DL_DEFAULT;
  return { lan: !!settings.lan, tunnel: !!settings.tunnel, downloadDir: want, defaultDir: DL_DEFAULT, active: { lan: EXPOSED, tunnel: TUNNEL, downloadDir: DL },
    restart: want !== DL || !!settings.lan !== EXPOSED || !!settings.tunnel !== TUNNEL };
}
const publicSettings = req => ({ parallel: settings.parallel, wifiOnly: !!settings.wifiOnly, android: !!YT_ANDROID, wifi: netState.wifi,
  desk: !YT_ANDROID && req && isLocal(req) ? deskSettings() : null });
app.get('/api/settings', (req, res) => res.json(publicSettings(req)));
app.put('/api/settings', (req, res) => {
  const b = req.body || {};
  if (b.parallel !== undefined) {
    const n = Number(b.parallel);
    if (![1, 2, 3, 4].includes(n)) return res.status(400).json({ error: 'Elige de 1 a 4 descargas a la vez.' });
    settings.parallel = n;
  }
  if (b.wifiOnly !== undefined) settings.wifiOnly = !!b.wifiOnly;
  if (b.lan !== undefined || b.tunnel !== undefined || b.downloadDir !== undefined) {
    if (YT_ANDROID || !isLocal(req)) return res.status(403).json({ error: 'Esto solo se puede cambiar desde el propio PC.' });
    if (b.lan !== undefined) settings.lan = !!b.lan;
    if (b.tunnel !== undefined) settings.tunnel = !!b.tunnel;
    if (b.downloadDir !== undefined) {
      const dir = String(b.downloadDir || '').trim();
      if (dir && !path.isAbsolute(dir)) return res.status(400).json({ error: 'Elige una carpeta válida.' });
      if (dir) { try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); } catch { return res.status(400).json({ error: 'No se puede guardar en esa carpeta.' }); } }
      settings.downloadDir = dir && path.resolve(dir) !== DL_DEFAULT ? path.resolve(dir) : '';
    }
  }
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings)); } catch { /* sin disco */ }
  pump();
  res.json(publicSettings(req));
});
// La app de Android avisa aquí cada cambio de red (solo desde el propio teléfono).
app.post('/api/android/net', (req, res) => {
  if (!YT_ANDROID || !isLocal(req)) return res.status(404).end();
  const b = req.body || {}, was = netState.wifi;
  Object.assign(netState, { wifi: !!b.wifi, metered: !!b.metered, at: Date.now() });
  if (netState.wifi && !was) pump();   // volvió el Wi-Fi: siguen las descargas en espera
  res.json({ ok: true });
});

// ---------- estados de WhatsApp (solo en el teléfono, con el permiso de todos los archivos) ----------
const WA_DIRS = [
  '/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/Media/.Statuses',
  '/storage/emulated/0/WhatsApp/Media/.Statuses',
  '/storage/emulated/0/Android/media/com.whatsapp.w4b/WhatsApp Business/Media/.Statuses',
  '/storage/emulated/0/WhatsApp Business/Media/.Statuses'
];
const WA_MEDIA = /\.(jpe?g|png|webp|mp4|3gp|mkv)$/i, WA_VIDEO = /\.(mp4|3gp|mkv)$/i;
app.get('/api/statuses', (req, res) => {
  if (!YT_ANDROID) return res.json({ available: false, items: [] });
  const items = [];
  WA_DIRS.forEach((d, k) => {
    let names = [];
    try { names = fs.readdirSync(d); } catch { return; }
    for (const n of names) {
      if (!WA_MEDIA.test(n)) continue;
      try { const st = fs.statSync(path.join(d, n)); items.push({ d: k, name: n, size: st.size, mtime: st.mtimeMs, kind: WA_VIDEO.test(n) ? 'video' : 'image', src: '/api/statuses/file/' + k + '/' + encodeURIComponent(n) }); } catch { /* se borró */ }
    }
  });
  const saved = path.join(userDir(req), 'Estados de WhatsApp');
  const have = new Set(fs.existsSync(saved) ? fs.readdirSync(saved) : []);
  res.json({ available: WA_DIRS.some(d => fs.existsSync(d)), items: items.sort((a, b) => b.mtime - a.mtime).map(i => ({ ...i, saved: have.has(i.name) })) });
});
const waFile = (d, name) => { const dir = WA_DIRS[Number(d)], n = path.basename(String(name || '')); if (!YT_ANDROID || !dir || !WA_MEDIA.test(n)) return null; const full = path.join(dir, n); return fs.existsSync(full) ? full : null; };
app.get('/api/statuses/file/:d/:name', (req, res) => { const f = waFile(req.params.d, req.params.name); f ? res.sendFile(f) : res.status(404).end(); });
// Se guardan en «Estados de WhatsApp» dentro de la carpeta de descargas: la app los avisa a la galería.
app.post('/api/statuses/save', (req, res) => {
  const list = Array.isArray((req.body || {}).items) ? req.body.items.slice(0, 200) : [];
  const dest = path.join(userDir(req), 'Estados de WhatsApp');
  try { fs.mkdirSync(dest, { recursive: true }); } catch (e) { return res.status(500).json({ error: 'No se pudo crear la carpeta: ' + e.message }); }
  let saved = 0;
  for (const it of list) {
    const f = waFile(it && it.d, it && it.name);
    if (!f) continue;
    const to = path.join(dest, path.basename(f));
    try { if (!fs.existsSync(to)) fs.copyFileSync(f, to); saved++; } catch { /* sin espacio */ }
  }
  res.json({ saved, folder: dest });
});
// Espacio libre en el disco (o la memoria del teléfono) donde se guardan las descargas.
app.get('/api/storage', (req, res) => {
  const dir = userDir(req);
  let free = 0, total = 0;
  try { const st = fs.statfsSync(dir); free = st.bavail * st.bsize; total = st.blocks * st.bsize; } catch { /* sistema sin statfs */ }
  res.json({ free, total, dir });
});

app.delete('/api/jobs/:id', (req, res) => {
  const j = jobs.get(req.params.id);
  if (!j || j.owner !== ownerOf(req)) return res.status(404).json({ error: 'No existe esa descarga.' });
  if (['queued', 'downloading', 'converting', 'updating'].includes(j.status)) { j.status = 'canceled'; killTree(j.proc); }
  else jobs.delete(j.id);
  res.json({ ok: true });
});

// ---------- biblioteca ----------
// Enlace de descarga firmado: la app del teléfono descarga el archivo con otra conexión, sin la sesión del perfil,
// así que el enlace dice de qué perfil es, hasta cuándo vale (24 h) y lleva la firma del PC. Sin la clave de acceso no sirve.
function dlLink(owner, name) {
  const e = Math.floor(Date.now() / 1000) + 24 * 3600;
  return `/files/${encodeURIComponent(name)}?dl=1&o=${encodeURIComponent(owner)}&e=${e}&s=${S.fileSig(owner, name, e)}`;
}
function signedDir(req, n) {
  const { o, e, s } = req.query;
  if (!o || !e || !s || Number(e) < Date.now() / 1000) return null;
  const good = Buffer.from(S.fileSig(String(o), n, String(e))), got = Buffer.from(String(s));
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  if (o === 'guest') return profiles.list.length ? path.join(DL, 'u_guest') : DL;
  const p = profileById(String(o));
  return p ? profileDir(p) : null;
}
function safeName(req, name) {
  const n = path.basename(String(name || ''));
  const dir = signedDir(req, n) || userDir(req), pv = pvDir(req);
  // en Android, las portadas y las letras están en la carpeta de fichas; con la carpeta privada abierta, también allí
  for (const d of [dir, ...(pv ? [pv] : []), ...(META && /\.(jpg|lrc)$/i.test(n) ? [META] : [])]) {
    const full = path.join(d, n);
    if (n && full.startsWith(d + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile()) return { n, full };
  }
  return null;
}

function listFiles(dir) {
  return fs.readdirSync(dir).filter(f => !/\.(part|ytdl|temp)$/i.test(f) && !f.includes('.part-') && fs.statSync(path.join(dir, f)).isFile()).map(f => {
    const st = fs.statSync(path.join(dir, f));
    const ext = path.extname(f).slice(1).toLowerCase();
    return { name: f, ext, size: st.size, mtime: st.mtimeMs, kind: AUDIO_EXT.includes(ext) ? 'audio' : VIDEO_EXT.includes(ext) ? 'video' : 'other' };
  }).filter(f => f.kind !== 'other').sort((a, b) => b.mtime - a.mtime).map(f => {
    // datos de la ficha (si la descarga es de antes, solo hay el nombre)
    const full = path.join(dir, f.name), m = readMeta(full);
    return { ...f, title: m.title, artist: m.artist || '', album: m.album || '', duration: m.duration || 0, url: m.url || '', thumbnail: m.thumbnail || '',
      cover: m.cover && fs.existsSync(META ? sidecar(full, '.jpg') : path.join(dir, m.cover)) ? m.cover : '', lyrics: fs.existsSync(sidecar(full, '.lrc')) };
  });
}
app.get('/api/files', (req, res) => {
  const me = ownerOf(req);
  if (req.query.pv) {   // la carpeta privada, con el PIN ya puesto
    const pv = pvDir(req);
    if (!pv) return res.status(401).json({ error: 'La carpeta privada está cerrada. Vuelve a poner tu PIN.' });
    return res.json(listFiles(pv).map(x => ({ ...x, private: true, dl: '/files/' + encodeURIComponent(x.name) + '?dl=1&pv=' + encodeURIComponent(String(req.query.pv)) })));
  }
  res.json(listFiles(userDir(req)).map(x => ({ ...x, dl: dlLink(me, x.name) })));
});

// ---------- renombrar, convertir a MP3 y carpeta privada ----------
// La portada y la letra se comparten si está el mismo tema en otro formato (p. ej. el MP3 y el M4A): entonces se copian.
const MEDIA_RE = /\.(mp3|m4a|opus|wav|ogg|aac|flac|mp4|webm|mkv|mov)$/i;
const hasTwin = full => { const base = full.replace(/\.[^.\\/]+$/, ''), d = path.dirname(full); return fs.readdirSync(d).some(n => path.join(d, n) !== full && path.join(d, n).replace(/\.[^.\\/]+$/, '') === base && MEDIA_RE.test(n)); };
function moveMedia(from, to) {
  const twin = hasTwin(from);
  fs.renameSync(from, to);
  for (const ext of ['.json', '.jpg', '.lrc']) {
    const a = sidecar(from, ext), b = sidecar(to, ext);
    if (a === b || !fs.existsSync(a) || fs.existsSync(b)) continue;
    try { if (twin && ext !== '.json') fs.copyFileSync(a, b); else fs.renameSync(a, b); } catch { /* se queda */ }
  }
  try {   // la ficha dice cómo se llama la portada
    const mj = sidecar(to, '.json'), m = JSON.parse(fs.readFileSync(mj, 'utf8'));
    if (m.cover) { m.cover = path.basename(sidecar(to, '.jpg')); fs.writeFileSync(mj, JSON.stringify(m)); }
  } catch { /* sin ficha */ }
}
app.post('/api/files/:name/rename', (req, res) => {
  const f = safeName(req, req.params.name);
  if (!f) return res.status(404).json({ error: 'Archivo no encontrado.' });
  const base = String((req.body || {}).name || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 150);
  if (!base) return res.status(400).json({ error: 'Escribe un nombre.' });
  const dest = path.join(path.dirname(f.full), base + path.extname(f.full));
  if (dest !== f.full) {
    if (fs.existsSync(dest)) return res.status(409).json({ error: 'Ya hay un archivo con ese nombre.' });
    try { moveMedia(f.full, dest); } catch (e) { return res.status(500).json({ error: 'No se pudo renombrar: ' + e.message }); }
  }
  try { const mj = sidecar(dest, '.json'), m = fs.existsSync(mj) ? JSON.parse(fs.readFileSync(mj, 'utf8')) : {}; m.title = base; fs.writeFileSync(mj, JSON.stringify(m)); } catch { /* sin disco */ }
  res.json({ ok: true, name: path.basename(dest) });
});
// Video → MP3 (192 kbps, con la portada y los datos): aparece en Descargas con su avance.
app.post('/api/files/:name/mp3', (req, res) => {
  const f = safeName(req, req.params.name);
  if (!f) return res.status(404).json({ error: 'Archivo no encontrado.' });
  if (!VIDEO_EXT.includes(path.extname(f.full).slice(1).toLowerCase())) return res.status(400).json({ error: 'Solo se pueden convertir videos.' });
  const dest = f.full.replace(/\.[^.\\/]+$/, '') + '.mp3', tmp = f.full.replace(/\.[^.\\/]+$/, '') + '.part-mp3';
  if (fs.existsSync(dest)) return res.status(409).json({ error: 'Ya tienes este audio en MP3.' });
  const m = readMeta(f.full), jpg = sidecar(f.full, '.jpg'), cover = fs.existsSync(jpg);
  const job = { id: crypto.randomUUID(), url: m.url || '', kind: 'audio', format: 'mp3', quality: 192, title: m.title || path.basename(dest, '.mp3'), thumbnail: m.thumbnail || '',
    status: 'converting', percent: 0, speed: '', eta: '', file: null, error: null, created: Date.now(), proc: null, owner: ownerOf(req), dir: path.dirname(f.full), meta: null, convert: true };
  jobs.set(job.id, job);
  const args = ['-hide_banner', '-nostdin', '-y', '-i', f.full, ...(cover ? ['-i', jpg] : []), '-map', '0:a:0',
    ...(cover ? ['-map', '1:0', '-c:v', 'mjpeg', '-disposition:v', 'attached_pic', '-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)'] : []),
    '-map_metadata', '0', '-c:a', 'libmp3lame', '-b:a', '192k', '-id3v2_version', '3', '-f', 'mp3', tmp];
  const ff = spawn(path.join(FFMPEG_DIR, 'ffmpeg' + EXE), args, { windowsHide: true, env: YT_ANDROID ? { ...process.env, ...YT_ANDROID.env } : process.env });
  job.proc = ff;
  let dur = m.duration || 0, tail = '';
  ff.stderr.on('data', b => {
    const t = String(b); tail = (tail + t).slice(-800);
    const d = /Duration: (\d+):(\d+):(\d+\.?\d*)/.exec(t); if (d && !dur) dur = +d[1] * 3600 + +d[2] * 60 + +d[3];
    const x = /time=(\d+):(\d+):(\d+\.?\d*)/.exec(t); if (x && dur) job.percent = Math.min(99, (+x[1] * 3600 + +x[2] * 60 + +x[3]) / dur * 100);
  });
  ff.on('error', e => { job.status = 'error'; job.error = 'No se pudo convertir: ' + e.message; job.proc = null; });
  ff.on('close', code => {
    job.proc = null;
    if (job.status === 'canceled' || code !== 0) {
      try { fs.unlinkSync(tmp); } catch { /* no había */ }
      if (job.status !== 'canceled') { job.status = 'error'; job.error = 'No se pudo convertir a MP3.'; console.warn('ffmpeg (a MP3):', tail.trim().split('\n').pop()); }
      return;
    }
    try {
      fs.renameSync(tmp, dest);
      fs.writeFileSync(sidecar(dest, '.json'), JSON.stringify({ ...m, cover: cover ? path.basename(jpg) : '' }));
      Object.assign(job, { status: 'done', percent: 100, file: path.basename(dest) });
    } catch (e) { job.status = 'error'; job.error = 'No se pudo guardar el MP3: ' + e.message; }
  });
  res.status(201).json(publicJob(job));
});

// Carpeta privada: los archivos que muevas allí no salen en la biblioteca ni en la galería del teléfono (lleva
// .nomedia) y para verlos hace falta tu PIN. El PIN se guarda cifrado (scrypt) por perfil; al ponerlo bien se da una
// llave que vale 30 minutos.
const PRIV_FILE = path.join(DATA, 'private.json');
let privPins = {};
try { privPins = JSON.parse(fs.readFileSync(PRIV_FILE, 'utf8')); } catch { /* ninguno */ }
const savePriv = () => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(PRIV_FILE, JSON.stringify(privPins)); } catch { /* sin disco */ } };
const pvTokens = new Map(), pvFails = new Map();
const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const pinOk = (owner, pin) => { const p = privPins[owner]; if (!p) return false; const a = Buffer.from(pinHash(pin, p.salt)), b = Buffer.from(p.hash); return a.length === b.length && crypto.timingSafeEqual(a, b); };
function privDir(dir) {
  const d = path.join(dir, '.privado');
  if (!fs.existsSync(d)) {
    fs.mkdirSync(d, { recursive: true });
    try { fs.writeFileSync(path.join(d, '.nomedia'), ''); } catch { /* sin disco */ }
    if (process.platform === 'win32') { try { spawn('attrib', ['+h', d], { windowsHide: true }).on('error', () => {}); } catch { /* sin attrib */ } }
  }
  return d;
}
function pvDir(req) {
  const t = String(req.query.pv || ''), v = t && pvTokens.get(t);
  if (!v || v.exp < Date.now() || v.owner !== ownerOf(req)) return null;
  return privDir(userDir(req));
}
app.get('/api/private', (req, res) => res.json({ hasPin: !!privPins[ownerOf(req)] }));
app.post('/api/private/pin', (req, res) => {
  const me = ownerOf(req), b = req.body || {}, pin = String(b.pin || '');
  if (!/^\d{4,8}$/.test(pin)) return res.status(400).json({ error: 'El PIN debe tener de 4 a 8 números.' });
  if (privPins[me] && !pinOk(me, b.old)) return res.status(403).json({ error: 'El PIN actual no es correcto.' });
  const salt = crypto.randomBytes(16).toString('hex');
  privPins[me] = { salt, hash: pinHash(pin, salt) }; savePriv();
  res.json({ ok: true });
});
app.post('/api/private/unlock', (req, res) => {
  const me = ownerOf(req), f = pvFails.get(me) || { n: 0, until: 0 };
  if (f.until > Date.now()) return res.status(429).json({ error: 'Demasiados intentos. Espera un minuto.' });
  if (!pinOk(me, (req.body || {}).pin)) {
    f.n++; if (f.n >= 5) { f.n = 0; f.until = Date.now() + 60000; } pvFails.set(me, f);
    return res.status(403).json({ error: 'PIN incorrecto.' });
  }
  pvFails.delete(me);
  const token = crypto.randomBytes(18).toString('base64url');
  pvTokens.set(token, { owner: me, exp: Date.now() + 30 * 60000 });
  for (const [k, v] of pvTokens) if (v.exp < Date.now()) pvTokens.delete(k);
  res.json({ token });
});
app.post('/api/files/:name/private', (req, res) => {
  const me = ownerOf(req), hide = !!(req.body || {}).hide, n = path.basename(String(req.params.name || ''));
  const dir = userDir(req);
  if (hide) {
    if (!privPins[me]) return res.status(409).json({ error: 'Primero crea el PIN de tu carpeta privada.' });
    const from = path.join(dir, n);
    if (!n || !from.startsWith(dir + path.sep) || !fs.existsSync(from)) return res.status(404).json({ error: 'Archivo no encontrado.' });
    const to = path.join(privDir(dir), n);
    if (fs.existsSync(to)) return res.status(409).json({ error: 'Ya hay un archivo con ese nombre en la carpeta privada.' });
    try { moveMedia(from, to); } catch (e) { return res.status(500).json({ error: 'No se pudo mover: ' + e.message }); }
    return res.json({ ok: true });
  }
  const pv = pvDir(req);
  if (!pv) return res.status(401).json({ error: 'La carpeta privada está cerrada. Vuelve a poner tu PIN.' });
  const from = path.join(pv, n), to = path.join(dir, n);
  if (!n || !from.startsWith(pv + path.sep) || !fs.existsSync(from)) return res.status(404).json({ error: 'Archivo no encontrado.' });
  if (fs.existsSync(to)) return res.status(409).json({ error: 'Ya hay un archivo con ese nombre en la biblioteca.' });
  try { moveMedia(from, to); } catch (e) { return res.status(500).json({ error: 'No se pudo mover: ' + e.message }); }
  res.json({ ok: true });
});

app.get('/files/:name', (req, res) => {
  const f = safeName(req, req.params.name);
  if (!f) return res.status(404).end();
  if (req.query.dl) return res.download(f.full, saveAsName(f.full));
  res.sendFile(f.full);
});

app.delete('/api/files/:name', (req, res) => {
  const f = safeName(req, req.params.name);
  if (!f) return res.status(404).json({ error: 'Archivo no encontrado.' });
  fs.unlinkSync(f.full);
  // la portada y la letra se comparten si quedó el mismo tema en otro formato (p. ej. el MP3 y el M4A)
  const base = f.full.replace(/\.[^.\\/]+$/, ''), twin = fs.readdirSync(path.dirname(f.full)).some(n => path.join(path.dirname(f.full), n).replace(/\.[^.\\/]+$/, '') === base && /\.(mp3|m4a|opus|wav|ogg|aac|flac|mp4|webm|mkv|mov)$/i.test(n));
  for (const ext of twin ? ['.json'] : ['.json', '.lrc', '.jpg']) { try { fs.unlinkSync(sidecar(f.full, ext)); } catch { /* no había */ } }
  res.json({ ok: true });
});

app.get('/api/health', (req, res) => res.json({
  ytdlp: fs.existsSync(YTDLP), ffmpeg: fs.existsSync(path.join(FFMPEG_DIR, 'ffmpeg' + EXE)), android: !!YT_ANDROID,
  ytdlpVersion: YTDLP_VERSION, jsRuntime: path.basename(JS.path), cookies: cookieSource(), updating: !!updating
}));
app.post('/api/ytdlp/update', async (req, res) => res.json(await updateYtdlp()));

app.use(express.static(path.join(ROOT, 'public')));

// yt-dlp.exe se descomprime en %TEMP%_MEIxxxx cada vez que se ejecuta (unos 25 MB) y, si se detiene a la fuerza
// (cancelar, búsqueda que tarda demasiado), esa carpeta queda abandonada y el disco se llena. Se borran las que tengan
// más de 30 minutos y sean de yt-dlp (las que están en uso no se dejan renombrar y se saltan).
function cleanYtdlpTemp() {
  const tmp = os.tmpdir(), old = Date.now() - 30 * 60000;
  let n = 0;
  try {
    for (const d of fs.readdirSync(tmp)) {
      if (!d.startsWith('_MEI')) continue;
      const full = path.join(tmp, d);
      try {
        if (fs.statSync(full).mtimeMs > old || !fs.existsSync(path.join(full, 'yt_dlp_ejs'))) continue;
        // en Windows no se puede renombrar una carpeta con archivos abiertos: si se renombra, nadie la está usando
        const gone = full + '-borrar'; fs.renameSync(full, gone);
        fs.rmSync(gone, { recursive: true, force: true }); n++;
      } catch { /* en uso */ }
    }
  } catch { /* sin acceso a la carpeta temporal */ }
  if (n) console.log('Carpetas temporales de yt-dlp borradas: ' + n);
}

function start() {
  return new Promise((resolve, reject) => {
    const srv = app.listen(PORT, HOST, () => {
      console.log('Tonea lista en http://localhost:' + PORT + (G.id ? ' (inicio de sesión con Google activo)' : ' (sin Google: define GOOGLE_CLIENT_ID para activarlo)'));
      if (EXPOSED) console.log('Accesible desde tu red local. Clave de acceso (para ?t=): ' + TOKEN);
      if (TUNNEL) {
        console.log('Abriendo el túnel de Cloudflare…');
        tunnel.start({ port: PORT, binDir: BIN, pidFile: path.join(DATA, 'cloudflared.pid'), confDir: S.SECRET_DIR, onUrl: u => console.log('Tonea por Internet (HTTPS): ' + u + '/?t=' + TOKEN) });
      }
      versionReady.then(v => console.log('yt-dlp ' + (v || 'no instalado') + (ytdlpIsDir() ? ' (rápido)' : '') + ' · JavaScript: ' + JS.path + (cookieSource() ? ' · cookies: ' + cookieSource() : '')));
      setTimeout(() => ytm.warm(), 1200).unref();   // prepara la conexión con YouTube: la primera búsqueda ya sale rápida
      setTimeout(autoUpdateDaily, 3000).unref();
      setTimeout(cleanYtdlpTemp, 20000).unref();
      setInterval(cleanYtdlpTemp, 3600 * 1000).unref();
      if (synced.length) setTimeout(syncAll, 60000).unref();
      setInterval(syncAll, 6 * 3600 * 1000).unref();
      setTimeout(lyricsSweep, 90000).unref();
      setInterval(lyricsSweep, 6 * 3600 * 1000).unref();
      resolve(srv);
    });
    srv.on('error', reject);
  });
}
module.exports = { start, PORT, TOKEN, lanAddresses, tunnel };
if (require.main === module) start();
