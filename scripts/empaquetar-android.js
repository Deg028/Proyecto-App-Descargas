// Empaqueta el servidor de Tonea para la app de Android: el código, la interfaz (public/) y los módulos de producción,
// sin Electron ni los ffmpeg de Windows (en el teléfono, yt-dlp y ffmpeg los pone youtubedl-android).
//   node scripts/empaquetar-android.js CARPETA_TEMPORAL SALIDA.zip      (necesita JAVA_HOME para usar «jar»)
const fs = require('fs');
const path = require('path');
const { execFileSync, execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const [stage, out] = process.argv.slice(2).map(p => path.resolve(p));
if (!stage || !out) { console.error('Uso: node scripts/empaquetar-android.js CARPETA_TEMPORAL SALIDA.zip'); process.exit(1); }

const FILES = ['android.js', 'server.js', 'security.js', 'music.js', 'lyrics.js', 'tunnel.js', 'package.json'];
const SKIP = /^(electron|ffmpeg-static|ffprobe-static)$/;

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(ROOT, f), path.join(stage, f));
fs.cpSync(path.join(ROOT, 'public'), path.join(stage, 'public'), { recursive: true });
// Claves de Google del .env del PC (vincular Google con un código y la API de YouTube), solo esas. El .env no está en
// git; quedan dentro de la APK, así que la APK es solo para ti (no la compartas).
const KEEP = /^(GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET)$/;   // la clave de la API de YouTube ya no hace falta: no viaja en la APK
try {
  const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/).filter(l => { const m = l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=/); return m && KEEP.test(m[1]); });
  if (env.length) fs.writeFileSync(path.join(stage, '.env'), env.join('\n') + '\n');
  console.log(`Claves del .env incluidas: ${env.map(l => l.split('=')[0].trim()).join(', ') || 'ninguna'}`);
} catch { console.log('Sin .env: la app no podrá vincular Google.'); }

// módulos de producción, según npm (sin las dependencias de desarrollo)
const list = execSync('npm ls --omit=dev --parseable --all', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 })
  .split(/\r?\n/).map(l => l.trim()).filter(l => l && path.resolve(l) !== path.resolve(ROOT));
const top = new Set();
for (const p of list) {
  const rel = path.relative(path.join(ROOT, 'node_modules'), p).split(path.sep);
  if (rel[0] === '..') continue;
  const name = rel[0].startsWith('@') ? rel.slice(0, 2).join('/') : rel[0];
  if (!SKIP.test(name)) top.add(name);
}
for (const name of top) fs.cpSync(path.join(ROOT, 'node_modules', name), path.join(stage, 'node_modules', name), { recursive: true });

// Node.js móvil no trae ICU, así que no entiende \p{…} en las expresiones regulares (ni en Tonea ni en youtubei.js).
// Cada \p{Propiedad} se cambia por sus rangos exactos, calculados aquí con el Node del PC (que sí tiene ICU).
const ranges = new Map();
function propRanges(prop) {
  if (ranges.has(prop)) return ranges.get(prop);
  const re = new RegExp(`^\\p{${prop}}$`, 'u'), hex = n => `\\u{${n.toString(16)}}`, out = [];
  let start = -1;
  for (let cp = 0; cp <= 0x110000; cp++) {
    const ok = cp < 0x110000 && !(cp >= 0xd800 && cp <= 0xdfff) && re.test(String.fromCodePoint(cp));
    if (ok && start < 0) start = cp;
    else if (!ok && start >= 0) { out.push(start === cp - 1 ? hex(start) : `${hex(start)}-${hex(cp - 1)}`); start = -1; }
  }
  ranges.set(prop, out.join(''));
  return ranges.get(prop);
}
// ¿Está la posición i dentro de una clase [...] de la expresión? (se mira hacia atrás en la misma línea)
function insideClass(text, i) {
  let open = -1, close = -1;
  for (let j = i - 1; j >= 0 && text[j] !== '\n'; j--) {
    let bs = 0; for (let k = j - 1; k >= 0 && text[k] === '\\'; k--) bs++;
    if (bs % 2) continue;
    if (text[j] === '[' && open < 0) open = j;
    if (text[j] === ']' && close < 0) close = j;
    if (open >= 0 && close >= 0) break;
  }
  return open > close;
}
let patched = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!/\.(c|m)?js$/.test(e.name)) continue;
    const src = fs.readFileSync(p, 'utf8');
    if (!/\\[pP]\{/.test(src)) continue;
    const out = src.replace(/\\([pP])\{([A-Za-z_=]+)\}/g, (m, kind, prop, i) => {
      if (src[i - 1] === '\\') return m;   // «\\p{…}» dentro de un texto: se deja como está
      // \P{…} (lo contrario) solo se cambia fuera de una clase
      const inClass = insideClass(src, i);
      if (kind === 'P') return inClass ? m : `[^${propRanges(prop)}]`;
      return inClass ? propRanges(prop) : `[${propRanges(prop)}]`;
    });
    if (out !== src) { fs.writeFileSync(p, out); patched++; }
  }
})(stage);
console.log(`Expresiones \\p{…} cambiadas por rangos en ${patched} archivos (${[...ranges.keys()].join(', ')})`);

const jar = path.join(process.env.JAVA_HOME || '', 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar');
fs.rmSync(out, { force: true });
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync(jar, ['cfM', out, '-C', stage, '.'], { stdio: 'inherit' });
console.log(`Servidor empaquetado: ${out} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB, ${top.size} módulos)`);
