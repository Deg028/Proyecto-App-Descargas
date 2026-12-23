// YouTube Music (canciones, álbumes, artistas, novedades y letras) con youtubei.js, que habla con la misma API
// que usa music.youtube.com. Se carga al primer uso: la librería es un módulo ES y tarda un poco en arrancar.
let ytPromise = null;
function youtube() {
  if (!ytPromise) {
    ytPromise = import('youtubei.js').then(async ({ Innertube, Log }) => {
      Log.setLevel(Log.Level.NONE);   // sus avisos de "parser" son ruido para nosotros
      return Innertube.create({ lang: 'es', location: process.env.TONEA_COUNTRY || 'CO', retrieve_player: false });
    }).catch(e => { ytPromise = null; throw e; });
  }
  return ytPromise;
}
const music = () => youtube().then(yt => yt.music);

// Caché corta: el inicio y las páginas de álbum repiten las mismas consultas.
const cache = new Map(), TTL = 30 * 60 * 1000;
async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = await fn();
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return data;
}

const str = t => (t == null ? '' : typeof t === 'string' ? t : t.toString());
const bigThumb = u => (u || '').replace(/=w\d+-h\d+/, '=w544-h544').replace(/\/(mq|hq|sd)default\.jpg/, '/hqdefault.jpg');
// cada tipo de elemento guarda la imagen en un sitio distinto
const thumbOf = x => {
  const t = x.thumbnails || (Array.isArray(x.thumbnail) ? x.thumbnail : x.thumbnail && x.thumbnail.contents) || [];
  return bigThumb((t[0] && t[0].url) || '');
};
const names = list => (list || []).map(a => str(a.name)).filter(Boolean);
const secs = d => (d && typeof d.seconds === 'number' ? d.seconds : 0);
const watchUrl = id => 'https://music.youtube.com/watch?v=' + id;

// Los videos musicales traen un solo autor en "author" (no en "artists"). channelUrl: el canal del primer artista,
// para mostrar su foto.
const song = x => {
  const list = x.artists || x.authors || (x.author ? [x.author] : []);
  const ch = (list[0] && (list[0].channel_id || list[0].id)) || '';
  return {
    kind: 'song', id: x.id, url: watchUrl(x.id), title: str(x.title), artists: names(list),
    channelUrl: /^UC[\w-]{20,}$/.test(ch) ? 'https://www.youtube.com/channel/' + ch : '',
    album: x.album ? { id: x.album.id || '', name: str(x.album.name) } : null, duration: secs(x.duration), thumbnail: thumbOf(x)
  };
};
const album = x => ({ kind: 'album', id: x.id, title: str(x.title), artist: str((x.author && x.author.name) || names(x.artists).join(', ')), year: str(x.year), thumbnail: thumbOf(x) });
const artist = x => ({ kind: 'artist', id: x.id, name: str(x.name || x.title), subscribers: str(x.subscribers), thumbnail: thumbOf(x) });

const TYPES = { song: 'song', album: 'album', artist: 'artist', video: 'video' };
async function search(q, type) {
  type = TYPES[type] || 'song';
  return cached('s:' + type + ':' + q.toLowerCase(), async () => {
    const r = await (await music()).search(q, { type });
    const items = (r.contents || []).flatMap(s => s.contents || []).filter(x => x && x.id);
    if (type === 'album') return items.map(album);
    if (type === 'artist') return items.map(artist);
    return items.filter(x => x.item_type === 'song' || x.item_type === 'video' || !x.item_type).map(song);
  });
}

// Canales de YouTube (no de YouTube Music) con ese nombre: nombre y foto original del canal.
async function channels(q) {
  return cached('c:' + q.toLowerCase(), async () => {
    const r = await (await youtube()).search(q, { type: 'channel' });
    return (r.results || []).filter(x => x && x.type === 'Channel' && x.author).map(c => {
      const t = (c.author.thumbnails || [])[0];
      const id = str(c.author.id || c.id);
      return { name: str(c.author.name), url: /^UC[\w-]{20,}$/.test(id) ? 'https://www.youtube.com/channel/' + id : '', thumbnail: t && t.url ? (t.url.startsWith('//') ? 'https:' + t.url : t.url) : '' };
    });
  });
}

// Sugerencias de búsqueda de YouTube (respaldo de /api/suggest).
const suggestions = async q => (await (await youtube()).getSearchSuggestions(q)).map(str);

async function getAlbum(id) {
  return cached('a:' + id, async () => {
    const a = await (await music()).getAlbum(id);
    const h = a.header || {};
    const art = str((h.author && h.author.name) || (h.strapline_text_one) || '');
    const cover = thumbOf(h) || thumbOf(a.background || {}), title = str(h.title);
    return {
      id, title, artist: art, year: str(h.subtitle).match(/\b(19|20)\d\d\b/)?.[0] || '', thumbnail: cover, url: a.url || '',
      tracks: (a.contents || []).filter(t => t && t.id).map(t => ({ ...song(t), artists: names(t.artists).length ? names(t.artists) : [art], album: { id, name: title }, thumbnail: cover }))
    };
  });
}

async function getArtist(id) {
  return cached('r:' + id, async () => {
    const a = await (await music()).getArtist(id);
    const h = a.header || {};
    const shelf = re => (a.sections || []).find(s => re.test(str(s.header && s.header.title) || str(s.title)));
    const songs = shelf(/canci|songs/i), albums = shelf(/álbum|album/i), singles = shelf(/sencillo|single/i);
    return {
      id, name: str(h.title), subscribers: str(h.subscription_button && h.subscription_button.subscriber_count),
      thumbnail: bigThumb((h.thumbnail && h.thumbnail.contents && h.thumbnail.contents[0] && h.thumbnail.contents[0].url) || ''),
      songs: songs ? (songs.contents || []).filter(x => x.id).map(song) : [],
      albums: [...(albums ? albums.contents || [] : []), ...(singles ? singles.contents || [] : [])].filter(x => x.id).map(album)
    };
  });
}

// Novedades: álbumes y sencillos nuevos y canciones en tendencia (la página Explorar de YouTube Music).
async function explore() {
  return cached('explore', async () => {
    const e = await (await music()).getExplore();
    const sec = re => (e.sections || []).find(s => re.test(str(s.header && s.header.title)));
    const albumsSec = sec(/álbum|album/i), trendSec = sec(/tendencia|trending/i), videosSec = sec(/v[ií]deo/i);
    const items = s => (s ? s.contents || [] : []).filter(x => x && x.id);
    return {
      albums: items(albumsSec).map(album),
      trending: items(trendSec).map(song),
      videos: items(videosSec).map(x => ({ ...song(x), thumbnail: thumbOf(x) || 'https://i.ytimg.com/vi/' + x.id + '/hqdefault.jpg' }))
    };
  });
}

// Busca la grabación de álbum de un videoclip: misma canción, mismos artistas, duración parecida.
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)|\[.*?\]|official|video|oficial|lyrics?|letra|audio|hd|4k/g, ' ').replace(/[^a-z0-9ñ]+/g, ' ').trim();
async function matchSong({ title, channel, duration }) {
  const q = norm(title).split(' ').slice(0, 10).join(' ');
  if (!q) return null;
  const songs = await search(q, 'song');
  const words = new Set(norm(title + ' ' + channel).split(' ').filter(w => w.length > 2));
  let best = null, bestScore = 0;
  for (const s of songs.slice(0, 8)) {
    if (duration && s.duration && Math.abs(s.duration - duration) > Math.max(20, duration * 0.12)) continue;
    const t = norm(s.title).split(' ').filter(w => w.length > 2), a = norm(s.artists.join(' ')).split(' ').filter(w => w.length > 2);
    if (!t.length) continue;
    const titleHit = t.filter(w => words.has(w)).length / t.length, artistHit = a.length ? a.filter(w => words.has(w)).length / a.length : 0;
    const score = titleHit * 0.7 + artistHit * 0.3;
    if (titleHit >= 0.6 && artistHit > 0 && score > bestScore) { best = s; bestScore = score; }
  }
  return best;
}

async function plainLyrics(videoId) {
  try { const l = await (await music()).getLyrics(videoId); return l && l.description ? str(l.description).replace(/\r\n/g, '\n') : ''; } catch { return ''; }
}

module.exports = { search, channels, suggestions, getAlbum, getArtist, explore, matchSong, plainLyrics };
