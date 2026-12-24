// Túnel de Cloudflare: da a Tonea una dirección https://… para usarla desde el teléfono fuera de casa y poder
// instalarla como app de verdad (con HTTPS aparece en el menú «Compartir» del teléfono).
// - Sin cuenta («túnel rápido»): dirección *.trycloudflare.com, que cambia cada vez que arranca.
// - Con cuenta de Cloudflare y dominio propio, dirección fija, de dos maneras:
//   · túnel creado desde este PC (npm run tunel:fijo): CLOUDFLARE_TUNNEL_ID + CLOUDFLARE_TUNNEL_CRED + TONEA_PUBLIC_URL;
//   · túnel creado en el panel de Cloudflare: CLOUDFLARE_TUNNEL_TOKEN + TONEA_PUBLIC_URL.
// El PC no abre ningún puerto: cloudflared sale hacia Cloudflare y las visitas llegan por esa conexión. Tonea pide la
// clave de acceso a todo lo que llega por el túnel, y los PIN de los perfiles siguen protegiendo cada cuenta.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const state = { on: false, status: 'off', url: '', error: '', mode: '' };
let child = null, stopping = false, retry = 0;

function assetName() {
  const a = process.arch === 'ia32' ? '386' : process.arch === 'arm64' ? 'arm64' : process.arch === 'arm' ? 'arm' : 'amd64';
  if (process.platform === 'win32') return 'cloudflared-windows-' + (a === 'arm64' ? 'amd64' : a) + '.exe';
  if (process.platform === 'linux') return 'cloudflared-linux-' + a;
  return null;   // macOS: viene comprimido; mejor «brew install cloudflared»
}
async function ensureBinary(binDir) {
  const exe = path.join(binDir, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  if (fs.existsSync(exe)) return exe;
  const asset = assetName();
  if (!asset) return 'cloudflared';   // que esté en el PATH
  const r = await fetch('https://github.com/cloudflare/cloudflared/releases/latest/download/' + asset, { redirect: 'follow', signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('No se pudo descargar cloudflared (' + r.status + ')');
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(exe + '.part', Buffer.from(await r.arrayBuffer()));
  fs.renameSync(exe + '.part', exe);
  if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);
  return exe;
}

// Si Tonea se cerró a la fuerza (sin tiempo para cerrar el túnel), su cloudflared puede seguir abierto: se cierra al
// arrancar. Se comprueba que ese número de proceso siga siendo cloudflared antes de cerrarlo.
function killStale(pidFile) {
  let pid = 0;
  try { pid = Number(fs.readFileSync(pidFile, 'utf8')); } catch { return; }
  try { fs.unlinkSync(pidFile); } catch { /* ya no estaba */ }
  if (!pid) return;
  try {
    const name = process.platform === 'win32'
      ? require('child_process').spawnSync('tasklist', ['/FI', 'PID eq ' + pid, '/NH', '/FO', 'CSV'], { encoding: 'utf8', windowsHide: true }).stdout
      : fs.readFileSync('/proc/' + pid + '/comm', 'utf8');
    if (/cloudflared/i.test(name)) process.kill(pid);
  } catch { /* ya no existe */ }
}

function start({ port, binDir, pidFile, confDir, onUrl = () => {} }) {
  if (state.on) return state;
  if (pidFile) killStale(pidFile);
  const named = process.env.CLOUDFLARE_TUNNEL_TOKEN || '';
  const local = !named && process.env.CLOUDFLARE_TUNNEL_ID ? { id: process.env.CLOUDFLARE_TUNNEL_ID, cred: process.env.CLOUDFLARE_TUNNEL_CRED || '' } : null;
  const fixed = !!(named || local);
  Object.assign(state, { on: true, mode: fixed ? 'fijo' : 'rapido' });
  stopping = false;
  const run = async () => {
    Object.assign(state, { status: 'starting', error: '', url: fixed ? (process.env.TONEA_PUBLIC_URL || '').replace(/\/+$/, '') : '' });
    let exe;
    try { exe = await ensureBinary(binDir); } catch (e) { Object.assign(state, { status: 'error', error: e.message }); return later(); }
    // el token del túnel fijo va por variable de entorno, no en la línea de órdenes (que otros programas pueden leer)
    let args = named ? ['tunnel', '--no-autoupdate', 'run'] : ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + port];
    if (local) {
      // túnel creado desde este PC: las reglas van en un archivo de configuración (todo lo del dominio → Tonea)
      const host = (process.env.TONEA_PUBLIC_URL || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      const yml = path.join(confDir || binDir, 'cloudflared-tonea.yml');
      fs.writeFileSync(yml, [`tunnel: ${local.id}`, `credentials-file: ${JSON.stringify(local.cred)}`, 'ingress:',
        ...(host ? [`  - hostname: ${host}`, `    service: http://127.0.0.1:${port}`] : []), host ? '  - service: http_status:404' : `  - service: http://127.0.0.1:${port}`, ''].join('\n'));
      args = ['tunnel', '--no-autoupdate', '--config', yml, 'run', local.id];
    }
    child = spawn(exe, args, { windowsHide: true, env: { ...process.env, TUNNEL_TOKEN: named } });
    if (pidFile && child.pid) { try { fs.writeFileSync(pidFile, String(child.pid)); } catch { /* sin disco */ } }
    let last = '';
    const read = buf => {
      for (const line of String(buf).split(/\r?\n/)) {
        if (!line.trim()) continue;
        last = line.replace(/^\S+\s+(INF|ERR|WRN)\s+/, '').trim().slice(0, 200);
        const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(line);
        if (m && !fixed && state.url !== m[0]) { state.url = m[0]; state.status = 'on'; retry = 0; onUrl(state.url); }
        if (/Registered tunnel connection/i.test(line) && (fixed ? state.url : true)) { if (state.status !== 'on') { state.status = 'on'; retry = 0; if (state.url) onUrl(state.url); } }
      }
    };
    child.stdout.on('data', read); child.stderr.on('data', read);
    child.on('error', e => { Object.assign(state, { status: 'error', error: e.code === 'ENOENT' ? 'No se encontró cloudflared.' : e.message }); });
    child.on('exit', () => {
      child = null;
      if (stopping) return;
      Object.assign(state, { status: 'error', error: last || 'cloudflared se cerró.' });
      later();
    });
  };
  const later = () => { if (stopping) return; const s = Math.min(60, 5 * 2 ** retry++); setTimeout(run, s * 1000).unref(); };
  run();
  return state;
}
function stop() { stopping = true; Object.assign(state, { on: false, status: 'off', url: '' }); if (child) { try { child.kill(); } catch { /* ya no estaba */ } child = null; } }
process.on('exit', stop);   // al cerrar Tonea se cierra también el túnel

module.exports = { start, stop, state };
