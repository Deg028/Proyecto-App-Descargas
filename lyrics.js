// Letras: primero LRCLib (gratis, sin clave; muchas vienen sincronizadas por línea), y si no hay, la letra
// sin tiempos de YouTube Music.
const { plainLyrics } = require('./music');

const UA = 'Tonea (uso personal; https://github.com/Deg028/Proyecto-App-Descargas)';
const clean = s => String(s || '').replace(/\s*[\(\[][^)\]]*(official|oficial|video|audio|lyric|letra|visualizer|remaster)[^)\]]*[\)\]]/gi, '').replace(/\s+/g, ' ').trim();

async function lrclib(path) {
  const r = await fetch('https://lrclib.net/api/' + path, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('LRCLib ' + r.status);
  return r.json();
}
const pick = x => (x && (x.syncedLyrics || x.plainLyrics) ? { synced: x.syncedLyrics || '', plain: x.plainLyrics || '', source: 'LRCLib', instrumental: !!x.instrumental } : null);

async function findLyrics({ artist, title, album, duration, videoId }) {
  artist = clean(artist).split(/,|&| x | feat\.? | ft\.? /i)[0].trim(); title = clean(title);
  if (title) {
    try {
      const q = new URLSearchParams({ track_name: title, artist_name: artist });
      if (album) q.set('album_name', album);
      if (duration) q.set('duration', String(Math.round(duration)));
      const exact = pick(await lrclib('get?' + q));
      if (exact) return exact;
      const list = await lrclib('search?' + new URLSearchParams(artist ? { track_name: title, artist_name: artist } : { q: title }));
      const ok = (list || []).filter(x => x.syncedLyrics || x.plainLyrics)
        .filter(x => !duration || !x.duration || Math.abs(x.duration - duration) <= 10)
        .sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics)[0];
      if (ok) return pick(ok);
    } catch { /* LRCLib caído: se prueba YouTube Music */ }
  }
  if (videoId) { const plain = await plainLyrics(videoId); if (plain) return { synced: '', plain, source: 'YouTube Music', instrumental: false }; }
  return null;
}

module.exports = { findLyrics };
