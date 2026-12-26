// Seguridad de Tonea: lo que protege las cuentas aunque alguien consiga copiar la carpeta data/ (que puede estar
// sincronizada con OneDrive) o intente entrar por Internet a través del túnel.
//
// - Secreto local: 32 bytes aleatorios guardados FUERA de la carpeta del proyecto (%LOCALAPPDATA%\Tonea en Windows,
//   ~/.config/tonea en Linux/macOS). Nunca se sincroniza ni se sube a GitHub.
// - PIN: scrypt (lento a propósito) sobre el PIN mezclado antes con el secreto («pimienta»). Con solo profiles.json no
//   se pueden probar los PIN por fuerza bruta: hace falta también el secreto, que vive en otro sitio.
// - Tokens de Google: cifrados con AES-256-GCM. Las sesiones se guardan como huella (SHA-256), no como la cookie.
// - Límites por dirección: muchos fallos de clave o de PIN seguidos bloquean esa dirección un rato.
// - Registro: data/security.log guarda los intentos fallidos, los bloqueos y las entradas desde fuera del PC.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const SECRET_DIR = path.resolve(process.env.TONEA_SECRET_DIR || (process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Tonea')
  : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'tonea')));
const SECRET_FILE = path.join(SECRET_DIR, 'secret.key');

function readOrCreate(file, make) {
  try { const v = fs.readFileSync(file, 'utf8').trim(); if (v) return v; } catch { /* primera vez */ }
  const v = make();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, v, { mode: 0o600 });
  return v;
}
// En la app de escritorio el secreto se guarda además protegido con el cifrado del sistema (DPAPI en Windows, vía
// safeStorage de Electron): solo tu usuario, en este equipo, puede abrirlo; una copia de la carpeta no sirve en otro PC.
// El archivo sin proteger se borra en cuanto existe la versión protegida.
const PROTECTED_FILE = path.join(SECRET_DIR, 'secret.key.protegido');
function systemVault() {
  try {
    if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) return null;
    const { safeStorage } = require('electron');
    return safeStorage && safeStorage.isEncryptionAvailable() ? safeStorage : null;
  } catch { return null; }
}
function loadSecret() {
  const vault = systemVault();
  if (vault && fs.existsSync(PROTECTED_FILE)) {
    try { const v = vault.decryptString(fs.readFileSync(PROTECTED_FILE)).trim(); if (v) return v; } catch { /* otro usuario u otro equipo */ }
  }
  const plain = readOrCreate(SECRET_FILE, () => crypto.randomBytes(32).toString('base64'));
  if (vault) {
    try {
      fs.writeFileSync(PROTECTED_FILE, vault.encryptString(plain), { mode: 0o600 });
      if (vault.decryptString(fs.readFileSync(PROTECTED_FILE)).trim() === plain) fs.rmSync(SECRET_FILE, { force: true });
    } catch { /* sin protección del sistema: se queda el archivo normal */ }
  }
  return plain;
}
const SECRET = Buffer.from(loadSecret(), 'base64');
const PROTECTED = fs.existsSync(PROTECTED_FILE) && !fs.existsSync(SECRET_FILE);
const derive = label => Buffer.from(crypto.hkdfSync('sha256', SECRET, Buffer.alloc(0), Buffer.from('tonea:' + label), 32));
const PEPPER = derive('pin'), ENC_KEY = derive('enc'), FILE_KEY = derive('files');
// Firma de los enlaces de descarga (dice de qué perfil es el archivo y hasta cuándo vale el enlace)
const fileSig = (owner, name, exp) => crypto.createHmac('sha256', FILE_KEY).update(owner + '\n' + name + '\n' + exp).digest('base64url');
// Huella corta del secreto: dice con qué secreto se creó un PIN (si cambia el PC o se pierde el secreto, se nota).
const KEY_ID = crypto.createHash('sha256').update(SECRET).digest('hex').slice(0, 12);

// ---------- PIN ----------
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const pinHashV2 = (pin, salt) => crypto.scryptSync(crypto.createHmac('sha256', PEPPER).update(String(pin)).digest(), salt, 32, SCRYPT).toString('hex');
const pinHashV1 = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');   // los PIN de antes
function makePin(pin) {
  const salt = crypto.randomBytes(16).toString('base64url');
  return { v: 2, k: KEY_ID, len: String(pin).length, salt, hash: pinHashV2(pin, salt) };
}
// true/false; 'otra-clave' si el PIN se creó con otro secreto (otro PC o secreto perdido) y ya no se puede comprobar.
function verifyPin(rec, pin) {
  if (rec.v === 2 && rec.k !== KEY_ID) return 'otra-clave';
  const got = Buffer.from(rec.v === 2 ? pinHashV2(pin, rec.salt) : pinHashV1(pin, rec.salt), 'hex'), want = Buffer.from(rec.hash, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

// ---------- cifrado de datos guardados (tokens de Google) ----------
function seal(obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}
function unseal(s) {
  try {
    const b = Buffer.from(String(s).slice(3), 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
  } catch { return null; }   // otro secreto o datos alterados
}

// ---------- sesiones ----------
const sidKey = sid => crypto.createHash('sha256').update(String(sid)).digest('hex');
const isSidKey = k => /^[0-9a-f]{64}$/.test(k);

// ---------- de dónde viene cada petición ----------
// Por el túnel de Cloudflare las peticiones llegan desde este mismo PC (127.0.0.1), pero con las cabeceras que añade
// Cloudflare. Solo es «el PC» lo que llega por la interfaz local y sin ninguna cabecera de proxy.
const LOOP = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const PROXY_HEADERS = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded'];
const fromLoopback = req => LOOP.includes(req.socket.remoteAddress);
const viaProxy = req => PROXY_HEADERS.some(h => req.headers[h] !== undefined);
const isPc = req => fromLoopback(req) && !viaProxy(req);
const viaTunnel = req => fromLoopback(req) && viaProxy(req);
// la dirección real del visitante (por el túnel, la que da Cloudflare; si no, la del socket)
function clientIp(req) {
  if (viaTunnel(req)) return String(req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0]).trim() || 'túnel';
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
const isHttps = req => viaTunnel(req) && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
const where = req => (isPc(req) ? 'pc' : viaTunnel(req) ? 'internet' : 'wifi');

// ---------- límites de intentos por dirección ----------
// Ventana deslizante en memoria: más de `max` fallos en `win` ms bloquean esa dirección durante `block` ms.
function limiter({ max, win, block }) {
  const m = new Map();
  const get = ip => { const now = Date.now(), e = m.get(ip) || { hits: [], until: 0 }; e.hits = e.hits.filter(t => now - t < win); m.set(ip, e); return e; };
  setInterval(() => { const now = Date.now(); for (const [k, e] of m) if (e.until < now && !e.hits.some(t => now - t < win)) m.delete(k); }, 10 * 60 * 1000).unref();
  return {
    blocked: ip => { const e = get(ip); return e.until > Date.now() ? Math.ceil((e.until - Date.now()) / 1000) : 0; },
    fail: ip => { const e = get(ip); e.hits.push(Date.now()); if (e.hits.length >= max) { e.until = Date.now() + block; e.hits = []; return true; } return false; },
    clear: ip => m.delete(ip)
  };
}

// ---------- registro de seguridad ----------
let LOG = null;
function setLogDir(dir) { LOG = path.join(dir, 'security.log'); }
function logEvent(ev, req, extra = {}) {
  if (!LOG) return;
  const line = JSON.stringify({ t: new Date().toISOString(), ev, ip: req ? clientIp(req) : '', via: req ? where(req) : '', ...extra }) + '\n';
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 1024 * 1024) fs.renameSync(LOG, LOG + '.1');   // máximo ~2 MB en total
    fs.appendFileSync(LOG, line);
  } catch { /* sin disco */ }
}
function readLog(n = 40) {
  try { return fs.readFileSync(LOG, 'utf8').trim().split('\n').slice(-n).reverse().map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); }
  catch { return []; }
}

// ---------- cabeceras de seguridad ----------
function headers(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');            // la clave ?t= nunca se va en el Referer a otras webs
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');             // nadie puede meter Tonea en un marco para engañar clics
  res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'");
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=(), payment=()');
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
}
// Peticiones que cambian algo (POST, PATCH, DELETE) solo desde la propia Tonea: otra web abierta en el mismo navegador
// no puede borrar archivos ni perfiles en tu nombre.
function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const o = req.headers.origin;
  if (!o) return next();
  let host = '';
  try { host = new URL(o).host; } catch { /* origen raro */ }
  if (host && host === req.headers.host) return next();
  logEvent('origen-bloqueado', req, { origin: String(o).slice(0, 80), path: req.path });
  res.status(403).json({ error: 'Petición bloqueada: no viene de Tonea.' });
}
// Atributos de las cookies: «Secure» cuando se entra por HTTPS (túnel), para que nunca viajen sin cifrar.
const cookieAttrs = req => 'HttpOnly; SameSite=Lax; Path=/' + (isHttps(req) ? '; Secure' : '');

module.exports = {
  SECRET_DIR, KEY_ID, PROTECTED, fileSig, makePin, verifyPin, seal, unseal, sidKey, isSidKey,
  isPc, viaTunnel, clientIp, isHttps, where, limiter, setLogDir, logEvent, readLog, headers, sameOrigin, cookieAttrs, readOrCreate
};
