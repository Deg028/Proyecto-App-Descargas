// Prepara las herramientas externas: yt-dlp (descarga) y ffmpeg/ffprobe (conversión).
const fs = require('fs');
const path = require('path');

const BIN = path.join(__dirname, 'bin');
const isWin = process.platform === 'win32';
const asset = isWin ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp_linux';
const target = path.join(BIN, isWin ? 'yt-dlp.exe' : 'yt-dlp');
const forceUpdate = process.argv.includes('--update');

async function getYtDlp() {
  if (fs.existsSync(target) && !forceUpdate) return console.log('yt-dlp ya está instalado.');
  const url = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/' + asset;
  console.log('Descargando yt-dlp…');
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error('No se pudo descargar yt-dlp (' + res.status + ')');
  fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  if (!isWin) fs.chmodSync(target, 0o755);
  console.log('yt-dlp listo.');
}

// En Windows, además, yt-dlp «sin empaquetar» (carpeta bin/yt-dlp): arranca ~1 s antes en cada análisis y descarga.
async function getYtDlpDir() {
  if (!isWin) return;
  const dir = path.join(BIN, 'yt-dlp');
  if (fs.existsSync(path.join(dir, 'yt-dlp.exe')) && !forceUpdate) return console.log('yt-dlp (rápido) ya está instalado.');
  console.log('Descargando yt-dlp (rápido)…');
  const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_win.zip', { redirect: 'follow' });
  if (!res.ok) throw new Error('No se pudo descargar yt-dlp_win.zip (' + res.status + ')');
  const zip = path.join(BIN, 'yt-dlp_win.zip');
  fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  const r = require('child_process').spawnSync(tar, ['-xf', zip, '-C', dir], { windowsHide: true });
  fs.rmSync(zip, { force: true });
  if (r.status !== 0 || !fs.existsSync(path.join(dir, 'yt-dlp.exe'))) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error('No se pudo descomprimir yt-dlp_win.zip'); }
  console.log('yt-dlp (rápido) listo.');
}

function copyTool(name, from) {
  const dest = path.join(BIN, isWin ? name + '.exe' : name);
  if (!from || !fs.existsSync(from)) return console.warn('No se encontró ' + name + ' en node_modules.');
  if (!fs.existsSync(dest)) fs.copyFileSync(from, dest);
  if (!isWin) fs.chmodSync(dest, 0o755);
}

(async () => {
  fs.mkdirSync(BIN, { recursive: true });
  fs.mkdirSync(path.join(__dirname, 'downloads'), { recursive: true });
  copyTool('ffmpeg', (() => { try { return require('ffmpeg-static'); } catch { return null; } })());
  copyTool('ffprobe', (() => { try { return require('ffprobe-static').path; } catch { return null; } })());
  try { await getYtDlp(); } catch (e) { console.warn('Aviso: ' + e.message + '. Ejecuta "npm run setup" con conexión a internet.'); }
  try { await getYtDlpDir(); } catch (e) { console.warn('Aviso: ' + e.message + ' (se usará el yt-dlp normal).'); }
})();
