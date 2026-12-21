// Letras: primero LRCLib (gratis, sin clave; muchas vienen sincronizadas por línea), y si no hay, la letra
// sin tiempos de YouTube Music. Las letras en japonés se acompañan de su romaji (kuroshiro, en este PC).
const { plainLyrics } = require('./music');

const UA = 'Tonea (uso personal; https://github.com/Deg028/Proyecto-App-Descargas)';
const clean = s => String(s || '').replace(/\s*[\(\[][^)\]]*(official|oficial|video|audio|lyric|letra|visualizer|remaster)[^)\]]*[\)\]]/gi, '').replace(/\s+/g, ' ').trim();
const CJK = /[぀-ヿ㐀-鿿]/;   // kana y kanji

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

async function findLyrics({ artist, title, album, duration, videoId }) {
  artist = clean(artist).split(/,|&| x | feat\.? | ft\.? /i)[0].trim(); title = clean(title);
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
      const b = best(found, { title, artist, duration }) || exact;
      if (b) return pick(b);
    } catch { /* LRCLib caído: se prueba YouTube Music */ }
  }
  if (videoId) { const plain = await plainLyrics(videoId); if (plain) return { synced: '', plain, source: 'YouTube Music', instrumental: false }; }
  return null;
}

// ---------- romaji ----------
let kuro = null;
function kuroshiro() {
  if (!kuro) kuro = (async () => {
    const Kuroshiro = require('kuroshiro').default, Analyzer = require('kuroshiro-analyzer-kuromoji');
    const k = new Kuroshiro(); await k.init(new Analyzer()); return k;
  })().catch(e => { kuro = null; throw e; });
  return kuro;
}
const tidy = s => s.replace(/[「」『』]/g, '"').replace(/[？]/g, '?').replace(/[！]/g, '!').replace(/[、，]/g, ',').replace(/[。]/g, '.').replace(/\s+([?!,.])/g, '$1').replace(/"\s*(.*?)\s*"/g, '"$1"').replace(/\s{2,}/g, ' ').trim();
// Devuelve { "línea original": "romaji" } para las líneas con japonés (vacío si no hay ninguna).
async function romanize(text) {
  const lines = [...new Set(String(text || '').split(/\r?\n/).map(l => l.replace(/\[[^\]]*\]/g, '').trim()).filter(l => CJK.test(l)))];
  if (!lines.length) return {};
  const k = await kuroshiro(), out = {};
  for (const l of lines) out[l] = tidy(await k.convert(l, { to: 'romaji', mode: 'spaced', romajiSystem: 'hepburn' }));
  return out;
}

module.exports = { findLyrics, romanize };
