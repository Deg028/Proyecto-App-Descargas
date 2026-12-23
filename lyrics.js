// Letras: primero LRCLib (gratis, sin clave; muchas vienen sincronizadas por línea); si no la tiene con tiempos,
// NetEase, luego los subtítulos que el autor subió al video, y si tampoco, la letra sin tiempos de LRCLib o de YouTube Music.
// Las letras en japonés, coreano o chino se acompañan de su pronunciación en letras latinas (en este PC).
const { plainLyrics } = require('./music');
const { pinyin } = require('pinyin-pro');

const UA = 'Tonea (uso personal; https://github.com/Deg028/Proyecto-App-Descargas)';
const clean = s => String(s || '').replace(/\s*[\(\[][^)\]]*(official|oficial|video|audio|lyric|letra|visualizer|remaster)[^)\]]*[\)\]]/gi, '').replace(/\s+/g, ' ').trim();
const KANA = /[぀-ヿ]/, HAN = /[㐀-鿿]/, HANGUL = /[가-힯]/;
const CJK = /[぀-ヿ㐀-鿿가-힯]/;   // kana, kanji/hanzi y hangul

async function lrclib(path) {
  const r = await fetch('https://lrclib.net/api/' + path, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('LRCLib ' + r.status);
  return r.json();
}
const pick = x => (x && (x.syncedLyrics || x.plainLyrics) ? { synced: x.syncedLyrics || '', plain: x.plainLyrics || '', source: 'LRCLib', instrumental: !!x.instrumental } : null);

// Elige entre varias versiones: duración parecida, sincronizada, en el mismo idioma que el título
// (LRCLib también tiene traducciones) y, si coincide, del mismo artista.
function best(list, { title, artist, duration }) {
  const wantCjk = CJK.test(title), a = artist.toLowerCase();
  const score = x => {
    const text = x.syncedLyrics || x.plainLyrics || '';
    if (!text || (duration && x.duration && Math.abs(x.duration - duration) > 4)) return -1;
    if (!duration && a && !String(x.artistName || '').toLowerCase().includes(a)) return -1;   // sin duración, un título suelto no basta
    return (x.syncedLyrics ? 4 : 0) + (wantCjk === CJK.test(text) ? 3 : 0) + (a && String(x.artistName || '').toLowerCase().includes(a) ? 1 : 0) - (duration && x.duration ? Math.abs(x.duration - duration) / 10 : 0);
  };
  return (list || []).map(x => [score(x), x]).filter(([s]) => s >= 0).sort((p, q) => q[0] - p[0])[0]?.[1] || null;
}

// El título de un video casi nunca es el de la canción: "【Official MV】 NO CONTROL ft. 重音テト・初音ミク (…)",
// "[MV] ABM - 'ヤラララ' (YARARARA) feat. 重音テト", "유령열차 (Ghost Train) ⧸ 하츠네 미쿠…". Se prueban varias formas,
// de la más probable a la menos: sin etiquetas ni invitados, sin "Artista - ", sin comillas, y lo que va entre paréntesis.
function titleVariants(title) {
  const out = [], add = s => { s = String(s || '').replace(/^['"‘’“”「『]+|['"‘’“”」』]+$/g, '').replace(/\s+/g, ' ').trim(); if (s.length > 1 && !out.includes(s)) out.push(s); };
  const bare = title.replace(/【[^】]*】|〔[^〕]*〕|\[[^\]]*\]|\([^)]*\)|（[^）]*）/g, ' ').replace(/\s(ft|feat)\.?\s.*$/i, '').trim();
  // "Artista - Canción", pero "Canción / Artista". Las barras anchas (／ ⧸) separan aunque no lleven espacios:
  // "イレギュラーマン／重音テトSV" es la canción y la voz.
  const dash = bare.split(/\s[-–—]\s/).map(s => s.trim()).filter(Boolean), slash = bare.split(/\s[|/]\s|\s*[⧸／]\s*/).map(s => s.trim()).filter(Boolean);
  if (dash.length > 1) { add(dash[dash.length - 1]); add(dash[0]); } else if (slash.length > 1) { add(slash[0]); add(slash[slash.length - 1]); } else add(bare);
  for (const m of title.matchAll(/[(（]([^)）]+)[)）]/g)) if (!/(official|oficial|video|audio|lyric|ver\.|version|remaster|feat|ft\.|prod|cover|mv\b)/i.test(m[1])) add(m[1]);
  add(title);
  return out.slice(0, 4);
}

// ---------- NetEase Cloud Music ----------
// Tiene muchísimas letras con tiempos (pop en inglés, J-pop, K-pop, C-pop, vocaloid). Se usa sin cuenta, como
// YouTube Music: no es una API oficial y puede dejar de funcionar, así que cualquier fallo solo la salta.
const NE = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', Referer: 'https://music.163.com/' };
const ne = path => fetch('https://music.163.com/api/' + path, { headers: NE, signal: AbortSignal.timeout(10000) }).then(r => r.json());
const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// Las primeras líneas suelen ser créditos ("制作人 : Roy Thomas Baker", "作词 : …", "Producer : …").
const CREDIT = /^(作词|作詞|作曲|编曲|編曲|词曲|制作|製作|监制|混音|母带|和声|吉他|贝斯|鼓|弦乐|录音|出品|发行|演唱|原唱|调教|曲绘|视频|策划|统筹|封面|后期|OP|SP|ISRC|producers?|lyrics?( by)?|lyricist|composers?|composed by|written by|arrange[dr]?( by)?|mix(ed|ing)?( by)?|master(ed|ing)?( by)?|vocals?|guitars?|bass|drums|piano|programming|recording|engineer)\b.{0,60}[:：]|^[^:：]{1,24}\s[:：]\s/i;
async function netease({ names, artist, duration }) {
  const tried = new Set();
  for (const n of names.slice(0, 2)) {
    for (const s of [artist && n + ' ' + artist, n].filter(Boolean)) {
      if (tried.has(s)) continue;
      tried.add(s);
      const r = await ne('search/get?' + new URLSearchParams({ s, type: 1, limit: 10 }));
      // Mismo título y misma duración (±4 s: el audio pudo perder la intro con SponsorBlock); sin duración, también el mismo artista.
      const hit = (r && r.result && r.result.songs || []).find(x => {
        const a = norm(x.name), b = norm(n), same = a && b && (a === b || (Math.min(a.length, b.length) > 3 && (a.includes(b) || b.includes(a))));
        const byArtist = (x.artists || []).some(y => { const c = norm(y.name), d = norm(artist); return c && d && (c.includes(d) || d.includes(c)); });
        return same && (duration ? Math.abs(x.duration / 1000 - duration) <= 4 : byArtist);
      });
      if (!hit) continue;
      const l = await ne('song/lyric?' + new URLSearchParams({ id: hit.id, lv: 1 }));
      if (!l || l.pureMusic || l.nolyric) return null;   // instrumental
      const lines = String(l.lrc && l.lrc.lyric || '').split(/\r?\n/).filter(x => /^\[\d+:\d+/.test(x) && !CREDIT.test(x.replace(/\[[^\]]*\]/g, '').trim()));
      if (lines.filter(x => x.replace(/\[[^\]]*\]/g, '').trim()).length >= 4) return { synced: lines.map(x => x.replace(/(\])\s+|\s{2,}/g, (m, b) => b || ' ')).join('\n'), plain: '', source: 'NetEase', instrumental: false };
    }
  }
  return null;
}

// ---------- subtítulos del video ----------
// El servidor da la función que lee los subtítulos de un video con yt-dlp:
// id → { language, description, subtitles, automatic } (automatic: solo los automáticos del idioma original).
let subtitleSource = null;
const setSubtitleSource = fn => { subtitleSource = fn; };
const infoCache = new Map();
function videoInfo(id) {
  if (!subtitleSource || !id) return Promise.resolve(null);
  if (!infoCache.has(id)) {
    infoCache.set(id, Promise.resolve().then(() => subtitleSource(id)).catch(() => null));
    setTimeout(() => infoCache.delete(id), 10 * 60000).unref();
  }
  return infoCache.get(id);
}
const lrcTime = ms => `[${String(Math.floor(ms / 60000)).padStart(2, '0')}:${(ms % 60000 / 1000).toFixed(2).padStart(5, '0')}]`;
// Quita los adornos de los subtítulos: "♪ We're no strangers ♪", "[♪♪♪]", "[Music]", "(Música)".
const tidyLine = s => String(s).replace(/[\[(（]\s*(♪+|music|música|musique|音楽|음악|instrumental)\s*[\])）]/gi, ' ').replace(/[♪♫]/g, ' ').replace(/\s+/g, ' ').trim();
// Líneas de un subtítulo json3 de YouTube; en los automáticos, cada palabra lleva su propio tiempo.
// Se guardan un rato: buscar la letra y ajustarla piden los mismos, y YouTube bloquea por un tiempo si se le pide mucho.
const subCache = new Map();
function json3(url) {
  if (!subCache.has(url)) {
    subCache.set(url, fetch(url, { signal: AbortSignal.timeout(12000) }).then(x => (x.ok ? x.json() : null)).catch(() => null));
    setTimeout(() => subCache.delete(url), 10 * 60000).unref();
  }
  return subCache.get(url);
}
// null si YouTube no respondió (p. ej. 429 por demasiadas peticiones), para volver a intentarlo más tarde.
async function subtitleLines(formats) {
  const f = formats.find(x => x.ext === 'json3');
  const r = f && await json3(f.url);
  if (f && !r) return null;
  return (r && r.events || []).filter(e => e.segs).map(e => ({
    t: e.tStartMs || 0, end: (e.tStartMs || 0) + (e.dDurationMs || 0),
    text: tidyLine(e.segs.map(s => s.utf8 || '').join('').replace(/\s*\n\s*/g, ' ')),
    words: e.segs.flatMap(s => tokens(s.utf8).map(w => ({ w, t: ((e.tStartMs || 0) + (s.tOffsetMs || 0)) / 1000 }))),
  })).filter(l => l.text);
}
// Palabras (o caracteres sueltos en japonés, coreano y chino) para buscar una línea dentro de otro texto.
const tokens = s => String(s || '').toLowerCase().replace(/[’']/g, '').match(/[぀-ヿ㐀-鿿가-힯]|[\p{L}\p{N}]+/gu) || [];
// Piezas para comparar dos letras sin importar la puntuación: palabras en alfabeto latino, pares de caracteres en
// japonés, coreano o chino (con pares de letras sueltas, el inglés y el español se parecerían demasiado).
const pieces = s => {
  const out = new Set();
  for (const w of String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) {
    if (!CJK.test(w)) { if (w.length > 1) out.add(w); continue; }
    for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
  }
  return out;
};
const langOf = s => (KANA.test(s) ? 'ja' : HANGUL.test(s) ? 'ko' : HAN.test(s) ? 'zh' : '');

// Muchos videoclips traen la letra como subtítulos puestos por el autor, con sus tiempos. Solo se usan los del autor
// (no los automáticos) y en el idioma en que se canta, que se reconoce comparando cada idioma con la letra sin tiempos
// o, si no la hay, con la descripción del video (donde los autores suelen poner la letra). Sin nada con qué comparar,
// solo vale el idioma que YouTube indica para el video.
async function fromSubtitles(info, plain) {
  if (!info) return null;
  const base = k => String(k || '').split(/[-_]/)[0], want = base(langOf(plain) || info.language);
  const ref = pieces(plain || info.description || '');
  const rank = k => (want && base(k) === want ? 0 : base(k) === base(info.language) ? 1 : 2);
  const tracks = Object.entries(info.subtitles || {})
    .filter(([k, v]) => Array.isArray(v) && v.some(x => x.ext === 'json3') && (ref.size >= 20 || rank(k) < 2))
    .sort((p, q) => rank(p[0]) - rank(q[0])).slice(0, 6);
  let pickd = null, failed = false;
  for (const [k, formats] of tracks) {
    const lines = await subtitleLines(formats);
    if (!lines) { failed = true; continue; }
    if (lines.length < 4) continue;
    let score = rank(k) < 2 ? 0.5 : 0;
    if (ref.size >= 20) { const sub = pieces(lines.map(l => l.text).join('\n')); let same = 0; for (const p of sub) if (ref.has(p)) same++; score = same / (sub.size || 1); }
    if (score >= 0.5 && (!pickd || score > pickd.score)) pickd = { score, lines };
    if (score >= 0.85) break;
  }
  if (!pickd) return failed ? { retry: true } : null;
  // Una línea vacía cuando hay una pausa larga, para que no quede resaltada la última frase durante el solo.
  const lines = pickd.lines, lrc = lines.flatMap((l, i) => [lrcTime(l.t) + l.text, ...(lines[i + 1] && lines[i + 1].t - l.end > 3000 ? [lrcTime(l.end)] : [])]);
  return { synced: lrc.join('\n'), plain: '', source: 'subtítulos del video', instrumental: false };
}

// Cambia los tiempos de un LRC con fn(segundos) → segundos (null quita la línea).
const parseLine = line => { const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/); return m && { t: +m[1] * 60 + parseFloat(m[2]), text: m[3] }; };
function retime(lrc, fn) {
  return lrc.split(/\r?\n/).map(line => {
    const p = parseLine(line);
    if (!p) return line;
    const t = fn(p.t);
    return t === null ? null : lrcTime(Math.round(Math.max(0, t) * 1000)) + p.text;
  }).filter(x => x !== null).join('\n');
}

// SponsorBlock pudo quitar trozos del audio (p. ej. la intro sin música de un videoclip): la letra se adelanta
// lo mismo que se quitó antes de cada línea, y las líneas que caían dentro de un trozo quitado se descartan.
function applyCuts(lrc, cuts) {
  if (!lrc || !Array.isArray(cuts) || !cuts.length) return lrc;
  return retime(lrc, t => { let d = 0; for (const [a, b] of cuts) { if (t >= b) d += b - a; else if (t >= a) return null; } return t - d; });
}

// Ajuste al video: la letra de LRCLib o NetEase está medida sobre la versión del disco, y el videoclip puede tener
// unos segundos más (o menos) de intro. Se busca el comienzo de cada línea en los subtítulos del propio video (los del
// autor, o los automáticos, que llevan el tiempo de cada palabra) y, si casi toda la letra está desplazada lo mismo,
// se mueve entera. Si los desfases no coinciden (otra versión, otra mezcla) no se toca.
async function alignToVideo(l, info) {
  if (!l || !l.synced) return l;
  if (!info) return { ...l, retry: true };   // yt-dlp no pudo leer el video
  const lines = l.synced.split(/\r?\n/).map(parseLine).filter(p => p && tokens(p.text).length >= 3);
  if (lines.length < 5) return l;
  const lyr = pieces(lines.map(p => p.text).join('\n'));
  // Primero los subtítulos en el idioma de la letra (no hace falta descargar los demás).
  const lang = langOf(l.synced) || (/[a-z]/i.test(l.synced) ? 'en' : ''), base = k => String(k).split(/[-_]/)[0];
  const refs = [...Object.entries(info.automatic || {}), ...Object.entries(info.subtitles || {})]
    .filter(([, v]) => Array.isArray(v) && v.some(x => x.ext === 'json3'))
    .sort((p, q) => (base(q[0]) === lang) - (base(p[0]) === lang)).map(([, v]) => v).slice(0, 4);
  let failed = false;
  for (const formats of refs) {
    const sub = await subtitleLines(formats);
    if (!sub) { failed = true; continue; }
    const words = sub.flatMap(s => s.words);
    if (words.length < 20) continue;
    const sp = pieces(sub.map(s => s.text).join('\n')); let same = 0; for (const p of sp) if (lyr.has(p)) same++;
    if (same / (sp.size || 1) < 0.4) continue;   // otro idioma
    // Cada línea puede aparecer varias veces (los estribillos): se anotan todos los desfases posibles y se elige
    // el que encaja con más líneas a la vez; el videoclip puede tener medio minuto más de intro que el disco.
    const cands = lines.map(p => {
      const w = tokens(p.text).slice(0, 3), out = [];
      for (let i = 0; i + 2 < words.length; i++) if (words[i].w === w[0] && words[i + 1].w === w[1] && words[i + 2].w === w[2]) out.push(words[i].t - p.t);
      return out;
    }).filter(c => c.length);
    if (cands.length < 5) continue;
    let bestOff = 0, bestN = 0;
    for (const x of cands.flat()) {
      const n = cands.filter(c => c.some(y => Math.abs(y - x) <= 0.75)).length;
      if (n > bestN) { bestN = n; bestOff = x; }
    }
    const near = cands.map(c => c.reduce((a, y) => (Math.abs(y - bestOff) < Math.abs(a - bestOff) ? y : a))).filter(y => Math.abs(y - bestOff) <= 0.75).sort((a, b) => a - b);
    const med = near[near.length >> 1];
    if (bestN < 5 || bestN / cands.length < 0.6) return l;   // no hay un desfase claro: otra versión u otra mezcla
    // onVideo: los tiempos quedan medidos sobre el video (para aplicar después los recortes de SponsorBlock).
    return Math.abs(med) < 0.3 ? { ...l, onVideo: true } : { ...l, synced: retime(l.synced, t => t + med), source: l.source + ' (ajustada al video)', onVideo: true };
  }
  return failed ? { ...l, retry: true } : l;
}

async function findLyrics(meta) {
  let l = await lookup(meta);
  if (l && l.synced && l.source === 'subtítulos del video') l = { ...l, onVideo: true };
  else if (l && l.synced && (meta.videoId || meta.id)) l = await alignToVideo(l, await videoInfo(meta.videoId || meta.id)).catch(() => l);
  if (!l) return null;
  if (!subtitleSource) delete l.retry;   // sin yt-dlp no hay nada que reintentar
  const { onVideo, ...out } = l;
  // Los recortes de SponsorBlock solo se aplican a tiempos medidos sobre el video. Una letra sin confirmar viene medida
  // sobre la versión del disco, que se parece más al audio ya recortado (sin la intro del videoclip) que al video entero.
  return onVideo && out.synced && meta.cut ? { ...out, synced: applyCuts(out.synced, meta.cut) } : out;
}

async function lookup({ artist, title, album, duration, videoId, id }) {
  videoId = videoId || id;   // el .json de cada descarga lo guarda como "id"
  artist = clean(artist).split(/,|&| x | feat\.? | ft\.? /i)[0].trim(); title = clean(title);
  let fallback = null;
  const names = title ? titleVariants(title) : [];
  if (title) {
    try {
      const main = names[0] || title;
      const q = new URLSearchParams({ track_name: main, artist_name: artist });
      if (album) q.set('album_name', album);
      if (duration) q.set('duration', String(Math.round(duration)));
      const exact = await lrclib('get?' + q);
      if (exact && exact.syncedLyrics) return pick(exact);
      // El artista puede estar escrito de otra forma (p. ej. "Hiiragi Magnetite" y "柊マグネタイト"):
      // también se busca solo por el título, y por el nombre del álbum, que a veces es el título en otro alfabeto.
      const found = [], tries = [
        ...names.map(n => artist && { track_name: n, artist_name: artist }),
        ...names.map(n => ({ q: n })),
        album && !names.includes(album) && { q: album },
      ].filter(Boolean);
      for (const p of tries) {
        found.push(...(await lrclib('search?' + new URLSearchParams(p)) || []));
        const b = best(found, { title, artist, duration });
        if (b && b.syncedLyrics) return pick(b);
      }
      fallback = pick(best(found, { title, artist, duration }) || exact);
    } catch { /* LRCLib caído: se prueba NetEase */ }
    const n = await netease({ names, artist, duration }).catch(() => null);
    if (n && n.synced) return n;
  }
  if (!videoId) return fallback;
  const plain = (fallback && fallback.plain) || await plainLyrics(videoId).catch(() => '');
  const info = await videoInfo(videoId), subs = await fromSubtitles(info, plain).catch(() => null);
  if (subs && subs.synced) return subs;
  // Sin letra con tiempos: si YouTube no respondió, se vuelve a intentar más tarde.
  const out = fallback || (plain ? { synced: '', plain, source: 'YouTube Music', instrumental: false } : null);
  return (subs && subs.retry) || !info ? { ...(out || { synced: '', plain: '', source: '', instrumental: false }), retry: true } : out;
}

// ---------- pronunciación (romaji, coreano y pinyin) ----------
let kuro = null;
function kuroshiro() {
  if (!kuro) kuro = (async () => {
    const Kuroshiro = require('kuroshiro').default, Analyzer = require('kuroshiro-analyzer-kuromoji');
    const k = new Kuroshiro(); await k.init(new Analyzer()); return k;
  })().catch(e => { kuro = null; throw e; });
  return kuro;
}
const tidy = s => s.replace(/[「」『』]/g, '"').replace(/[？]/g, '?').replace(/[！]/g, '!').replace(/[、，]/g, ',').replace(/[。]/g, '.').replace(/\s+([?!,.])/g, '$1').replace(/"\s*(.*?)\s*"/g, '"$1"').replace(/\s{2,}/g, ' ').trim();
// Coreano en Romanización Revisada: cada sílaba hangul se descompone en consonante inicial, vocal y final.
// La final pasa a la sílaba siguiente si esta empieza por vocal (ㅇ muda), como al cantarlo.
const KO_INI = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const KO_VOW = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const KO_FIN = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
const KO_LINK = ['', 'g', 'kk', 'ks', 'n', 'nj', 'n', 'd', 'r', 'lg', 'lm', 'lb', 'ls', 'lt', 'lp', 'r', 'm', 'b', 'bs', 's', 'ss', 'ng', 'j', 'ch', 'k', 't', 'p', ''];
function hangul(line) {
  const ch = [...line], out = [];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i].codePointAt(0) - 0xac00;
    if (c < 0 || c > 11171) { out.push(ch[i]); continue; }
    const ini = Math.floor(c / 588), vow = Math.floor(c % 588 / 28), fin = c % 28;
    const next = ch[i + 1] ? ch[i + 1].codePointAt(0) - 0xac00 : -1, linked = next >= 0 && next <= 11171 && Math.floor(next / 588) === 11;
    out.push(KO_INI[ini] + KO_VOW[vow] + (linked ? KO_LINK[fin] : KO_FIN[fin]));
  }
  return out.join('');
}

// Devuelve { "línea original": "pronunciación" } para las líneas en japonés, coreano o chino (vacío si no hay ninguna).
// Si la letra tiene kana es japonesa y los kanji se leen en japonés; si solo tiene hanzi, es china (pinyin).
async function romanize(text) {
  text = String(text || '');
  const lines = [...new Set(text.split(/\r?\n/).map(l => l.replace(/\[[^\]]*\]/g, '').trim()).filter(l => CJK.test(l)))];
  if (!lines.length) return {};
  const japanese = KANA.test(text), out = {};
  const k = japanese ? await kuroshiro() : null;
  for (const l of lines) {
    if (HANGUL.test(l) && !KANA.test(l)) out[l] = tidy(hangul(l));
    else if (japanese) out[l] = tidy(await k.convert(l, { to: 'romaji', mode: 'spaced', romajiSystem: 'hepburn' }));
    else out[l] = tidy(pinyin(l, { toneType: 'symbol', nonZh: 'consecutive' }));
  }
  return out;
}

module.exports = { findLyrics, romanize, setSubtitleSource };
