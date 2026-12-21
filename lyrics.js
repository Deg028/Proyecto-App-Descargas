// Letras: primero LRCLib (gratis, sin clave; muchas vienen sincronizadas por línea); si no la tiene con tiempos,
// los subtítulos que el autor subió al video, y si tampoco, la letra sin tiempos de LRCLib o de YouTube Music.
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
  // "Artista - Canción", pero "Canción / Artista".
  const dash = bare.split(/\s[-–—]\s/).map(s => s.trim()).filter(Boolean), slash = bare.split(/\s[|/⧸／]\s/).map(s => s.trim()).filter(Boolean);
  if (dash.length > 1) { add(dash[dash.length - 1]); add(dash[0]); } else if (slash.length > 1) { add(slash[0]); add(slash[slash.length - 1]); } else add(bare);
  for (const m of title.matchAll(/[(（]([^)）]+)[)）]/g)) if (!/(official|oficial|video|audio|lyric|ver\.|version|remaster|feat|ft\.|prod|cover|mv\b)/i.test(m[1])) add(m[1]);
  add(title);
  return out.slice(0, 4);
}

// ---------- subtítulos del video ----------
// El servidor da la función que lee los subtítulos de un video con yt-dlp: id → { language, description, subtitles }.
let subtitleSource = null;
const setSubtitleSource = fn => { subtitleSource = fn; };
const lrcTime = ms => `[${String(Math.floor(ms / 60000)).padStart(2, '0')}:${(ms % 60000 / 1000).toFixed(2).padStart(5, '0')}]`;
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
async function fromSubtitles(videoId, plain) {
  const info = subtitleSource && await subtitleSource(videoId);
  if (!info) return null;
  const base = k => String(k || '').split(/[-_]/)[0], want = base(langOf(plain) || info.language);
  const ref = pieces(plain || info.description || '');
  const rank = k => (want && base(k) === want ? 0 : base(k) === base(info.language) ? 1 : 2);
  const tracks = Object.entries(info.subtitles || {})
    .filter(([k, v]) => Array.isArray(v) && v.some(x => x.ext === 'json3') && (ref.size >= 20 || rank(k) < 2))
    .sort((p, q) => rank(p[0]) - rank(q[0])).slice(0, 6);
  let pickd = null;
  for (const [k, formats] of tracks) {
    const r = await fetch(formats.find(x => x.ext === 'json3').url, { signal: AbortSignal.timeout(12000) }).then(x => x.json()).catch(() => null);
    const lines = (r && r.events || []).filter(e => e.segs).map(e => ({ t: e.tStartMs || 0, end: (e.tStartMs || 0) + (e.dDurationMs || 0), text: e.segs.map(s => s.utf8 || '').join('').replace(/\s*\n\s*/g, ' ').trim() })).filter(l => l.text && !/^[♪♫\s]*$/.test(l.text));
    if (lines.length < 4) continue;
    let score = rank(k) < 2 ? 0.5 : 0;
    if (ref.size >= 20) { const sub = pieces(lines.map(l => l.text).join('\n')); let same = 0; for (const p of sub) if (ref.has(p)) same++; score = same / (sub.size || 1); }
    if (score >= 0.5 && (!pickd || score > pickd.score)) pickd = { score, lines };
    if (score >= 0.85) break;
  }
  if (!pickd) return null;
  // Una línea vacía cuando hay una pausa larga, para que no quede resaltada la última frase durante el solo.
  const lines = pickd.lines, lrc = lines.flatMap((l, i) => [lrcTime(l.t) + l.text, ...(lines[i + 1] && lines[i + 1].t - l.end > 3000 ? [lrcTime(l.end)] : [])]);
  return { synced: lrc.join('\n'), plain: '', source: 'subtítulos del video', instrumental: false };
}

async function findLyrics({ artist, title, album, duration, videoId, id }) {
  videoId = videoId || id;   // el .json de cada descarga lo guarda como "id"
  artist = clean(artist).split(/,|&| x | feat\.? | ft\.? /i)[0].trim(); title = clean(title);
  let fallback = null;
  if (title) {
    try {
      const names = titleVariants(title), main = names[0] || title;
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
    } catch { /* LRCLib caído: se prueba con el video */ }
  }
  if (!videoId) return fallback;
  const plain = (fallback && fallback.plain) || await plainLyrics(videoId).catch(() => '');
  const subs = await fromSubtitles(videoId, plain).catch(() => null);
  if (subs) return subs;
  return fallback || (plain ? { synced: '', plain, source: 'YouTube Music', instrumental: false } : null);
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
