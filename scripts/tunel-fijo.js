// Configura la dirección fija de Tonea en tu cuenta de Cloudflare (necesita un dominio añadido a Cloudflare).
//   npm run tunel:fijo            → tonea.<tu dominio>
//   npm run tunel:fijo -- musica  → musica.<tu dominio>
// 1) Si este PC no ha iniciado sesión, abre el navegador para autorizarlo y elegir el dominio (cloudflared tunnel login).
// 2) Crea el túnel «tonea» (o reutiliza el que ya haya) y guarda sus credenciales en %LOCALAPPDATA%\Tonea (fuera de OneDrive).
// 3) Crea el registro DNS del subdominio hacia el túnel (no toca registros que ya existan).
// 4) Escribe en .env CLOUDFLARE_TUNNEL_ID, CLOUDFLARE_TUNNEL_CRED y TONEA_PUBLIC_URL. Desde entonces Tonea abre el
//    túnel fijo cada vez que arranca.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { SECRET_DIR } = require('../security');

const ROOT = path.join(__dirname, '..');
const EXE = path.join(ROOT, 'bin', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const NAME = 'tonea';
const SUB = (process.argv[2] || 'tonea').toLowerCase();
const CERT = path.join(process.env.TUNNEL_ORIGIN_CERT ? path.dirname(process.env.TUNNEL_ORIGIN_CERT) : path.join(os.homedir(), '.cloudflared'), 'cert.pem');
const CRED = path.join(SECRET_DIR, 'cloudflared-tonea.json');

const run = (args, inherit) => {
  const r = spawnSync(EXE, args, { encoding: 'utf8', stdio: inherit ? 'inherit' : 'pipe', windowsHide: true });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};
const fail = msg => { console.error('\n✖ ' + msg); process.exit(1); };

if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(SUB)) fail('El subdominio solo puede tener letras, números y guiones.');
if (!fs.existsSync(EXE)) fail('Falta cloudflared. Abre una vez «Iniciar Tonea internet.cmd» (se descarga solo) y repite.');

// 1) sesión
if (!fs.existsSync(CERT)) {
  console.log('Se abre el navegador: entra en Cloudflare y elige el dominio para Tonea…');
  if (run(['tunnel', 'login'], true).code !== 0 || !fs.existsSync(CERT)) fail('No se completó el inicio de sesión en Cloudflare.');
}

// 2) túnel
fs.mkdirSync(SECRET_DIR, { recursive: true });
const list = run(['tunnel', 'list', '--output', 'json']);
let tunnels = [];
try { tunnels = JSON.parse(list.out.slice(list.out.indexOf('['))); } catch { /* sin túneles */ }
let t = tunnels.find(x => x.name === NAME && !x.deleted_at);
if (t && !fs.existsSync(CRED)) {
  const r = run(['tunnel', 'token', '--cred-file', CRED, NAME]);
  if (r.code !== 0 || !fs.existsSync(CRED)) fail('El túnel «' + NAME + '» ya existe y no se pudieron recuperar sus credenciales:\n' + r.out);
}
if (!t) {
  const r = run(['tunnel', 'create', '--cred-file', CRED, NAME]);
  const id = /with id ([0-9a-f-]{36})/i.exec(r.out);
  if (r.code !== 0 || !id) fail('No se pudo crear el túnel:\n' + r.out);
  t = { id: id[1], name: NAME };
}
console.log('Túnel: ' + t.name + ' (' + t.id + ')');

// 3) DNS (sin --overwrite-dns: si ya hay un registro con ese nombre, se avisa en vez de borrarlo)
const dns = run(['tunnel', 'route', 'dns', t.id, SUB]);
const host = (/(?:CNAME|record for)\s+([a-z0-9.-]+\.[a-z]{2,})/i.exec(dns.out) || /([a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}) is already configured/i.exec(dns.out) || [])[1];
if (!host) fail('No se pudo crear el registro DNS de «' + SUB + '»:\n' + dns.out + '\nSi ya tienes un registro con ese nombre, elige otro: npm run tunel:fijo -- otro-nombre');
const url = 'https://' + host.toLowerCase();
console.log('Dirección: ' + url);

// 4) .env
const ENV = path.join(ROOT, '.env');
const keep = (fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '').split(/\r?\n/)
  .filter(l => !/^\s*#?\s*(CLOUDFLARE_TUNNEL_ID|CLOUDFLARE_TUNNEL_CRED|TONEA_PUBLIC_URL)\s*=/.test(l) && !/^# Dirección fija de Tonea \(npm run tunel:fijo\)/.test(l));
while (keep.length && !keep[keep.length - 1].trim()) keep.pop();
keep.push('', '# Dirección fija de Tonea (npm run tunel:fijo)', 'CLOUDFLARE_TUNNEL_ID=' + t.id, 'CLOUDFLARE_TUNNEL_CRED=' + CRED, 'TONEA_PUBLIC_URL=' + url, '');
fs.writeFileSync(ENV, keep.join('\n'));
console.log('\n✔ Listo. Reinicia Tonea: abrirá ' + url + ' cada vez que arranque.');
