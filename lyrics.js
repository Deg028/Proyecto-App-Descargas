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
    return (x.syncedLyrics ? 4 : 0) + (wantCjk === CJK.test(text) ? 3 : 0) + (a && String(x.artistName || '').toLowerCase().includes(a) ? 1 : 0) - (duration && x.duration ? Math.abs(x.duration - duration) / 10 : 0);
  };
  return (list || []).map(x => [score(x), x]).filter(([s]) => s >= 0).sort((p, q) => q[0] - p[0])[0]?.[1] || null;
}

// ---------- subtítulos del video ----------
// El servidor da la función que lee los subtítulos de un video con yt-dlp: id → { language, subtitles }.
let subtitleSource = null;
const setSubtitleSource = fn => { subtitleSource = fn; };
const lrcTime = ms => `[${String(Math.floor(ms / 60000)).padStart(2, '0')}:${(ms % 60000 / 1000).toFixed(2).padStart(5, '0')}]`;
// Pares de caracteres seguidos, para comparar dos letras sin importar la puntuación ni los saltos de línea.
const pairs = s => { const t = String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), out = new Set(); for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2)); return out; };
const langOf = s => (KANA.test(s) ? 'ja' : HANGUL.test(s) ? 'ko' : HAN.test(s) ? 'zh' : '');

// Muchos videoclips traen la letra como subtítulos puestos por el autor, con sus tiempos. Solo se usan los del
// autor (no los automáticos) y en el idioma en que se canta: el de la letra sin tiempos si la hay, si no el del video.
async function fromSubtitles(videoId, plain) {
  const info = subtitleSource && await subtitleSource(videoId);
  if (!info) return null;
  const tracks = Object.entries(info.subtitles || {}).filter(([, v]) => Array.isArray(v) && v.some(x => x.ext === 'json3'));
  const want = langOf(plain) || info.language || '', base = k => k.split(/[-_]/)[0];
  const ordered = [...tracks.filter(([k]) => want && base(k) === base(want)), ...tracks.filter(([k]) => base(k) === base(info.language || '') && base(k) !== base(want))].slice(0, 3);
  const ref = plain && pairs(plain);
  for (const [, formats] of ordered) {
    const r = await fetch(formats.find(x => x.ext === 'json3').url, { signal: AbortSignal.timeout(12000) }).then(x => x.json()).catch(() => null);
    const lines = (r && r.events || []).filter(e => e.segs).map(e => ({ t: e.tStartMs || 0, end: (e.tStartMs || 0) + (e.dDurationMs || 0), text: e.segs.map(s => s.utf8 || '').join('').replace(/\s*\n\s*/g, ' ').trim() })).filter(l => l.text && !/^[♪♫\s]*$/.test(l.text));
    if (lines.length < 4) continue;
    if (ref) { const sub = pairs(lines.map(l => l.text).join('')); let same = 0; for (const p of sub) if (ref.has(p)) same++; if (same / sub.size < 0.5) continue; }
    // Una línea vacía cuando hay una pausa larga, para que no quede resaltada la última frase durante el solo.
    const lrc = lines.flatMap((l, i) => [lrcTime(l.t) + l.text, ...(lines[i + 1] && lines[i + 1].t - l.end > 3000 ? [lrcTime(l.end)] : [])]);
    return { synced: lrc.join('\n'), plain: '', source: 'subtítulos del video', instrumental: false };
  }
  return null;
}

async function findLyrics({ artist, title, album, duration, videoId, id }) {
  videoId = videoId || id;   // el .json de cada descarga lo guarda como "id"
  artist = clean(artist).split(/,|&| x | feat\.? | ft\.? /i)[0].trim(); title = clean(title);
  let fallback = null;
  if (title) {
    try {
      const q = new URLSearchParams({ track_name: title, artist_name: artist });
      if (album) q.set('album_name', album);
      if (duration) q.set('duration', String(Math.round(duration)));
      const exact = await lrclib('get?' + q);
      if (exact && exact.syncedLyrics) return pick(exact);
      // El artista puede estar escrito de otra forma (p. ej. "Hiiragi Magnetite" y "柊マグネタイト"):
      // también se busca solo por el título, y por el nombre del álbum, que a veces es el título en otro alfabeto.
      const found = [];
      for (const p of [artist && { track_name: title, artist_name: artist }, { q: title }, album && album !== title && { q: album }].filter(Boolean)) {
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
