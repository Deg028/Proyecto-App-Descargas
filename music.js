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
// Con la sesión de YouTube Music de un perfil (cookie de music.youtube.com): su página de inicio personal y sus mixes.
// Una instancia por sesión, guardadas unas pocas.
const sessions = new Map();
const keyOf = cookie => require('crypto').createHash('sha256').update(cookie).digest('base64url').slice(0, 16);
function youtubeFor(cookie) {
  if (!cookie) return youtube();
  const k = keyOf(cookie);
  if (!sessions.has(k)) {
    const p = import('youtubei.js').then(({ Innertube, Log }) => {
      Log.setLevel(Log.Level.NONE);
      return Innertube.create({ lang: 'es', location: process.env.TONEA_COUNTRY || 'CO', retrieve_player: false, cookie });
    }).catch(e => { sessions.delete(k); throw e; });
    sessions.set(k, p);
    if (sessions.size > 4) sessions.delete(sessions.keys().next().value);
  }
  return sessions.get(k);
}
const forget = cookie => { if (cookie) { const k = keyOf(cookie); sessions.delete(k); for (const key of cache.keys()) if (key.endsWith(':' + k)) cache.delete(key); } };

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

// Página de inicio de YouTube Music (con sesión: la tuya, con «Selecciones rápidas», «Mixes para ti», «Volver a
// escuchar»…). Cada sección: título y elementos (canciones, videos, álbumes, artistas o listas/mixes).
const playlist = x => ({ kind: 'playlist', id: String(x.id || '').replace(/^VL/, ''), title: str(x.title), artist: str(x.subtitle).replace(/^(Lista de reproducción|Playlist|Mix|Álbum|Album)\s*•\s*/i, ''), thumbnail: thumbOf(x) });
function homeItem(x) {
  if (!x || !x.id) return null;
  switch (x.item_type) {
    case 'song': case 'video': return { ...song(x), kind: x.item_type === 'video' ? 'video' : 'song', thumbnail: thumbOf(x) || 'https://i.ytimg.com/vi/' + x.id + '/hqdefault.jpg' };
    case 'album': return album(x);
    case 'artist': case 'library_artist': return artist(x);
    case 'playlist': return playlist(x);
    default: return null;
  }
}
async function home(cookie) {
  return cached('home:' + (cookie ? keyOf(cookie) : '-'), async () => {
    const yt = await youtubeFor(cookie);
    let h = await yt.music.getHomeFeed();
    const all = [...(h.sections || [])];
    for (let i = 0; i < 3 && h.has_continuation; i++) { h = await h.getContinuation(); all.push(...(h.sections || [])); }
    return all.filter(s => s.type === 'MusicCarouselShelf').map(s => ({
      title: str(s.header && s.header.title), strapline: str(s.header && s.header.strapline),
      items: (s.contents || []).map(homeItem).filter(Boolean).slice(0, 20)
    })).filter(s => s.title && s.items.length);
  });
}

// Tu inicio de YouTube (el algoritmo de tu cuenta) y tu historial («Seguir viendo»), con la misma sesión de Google
// que YouTube Music. Los videos llegan en varios formatos según la página: se unifican al de las tarjetas de Tonea.
const parseViews = t => {
  const m = /([\d.,]+)\s*(mil\s*m|mil|k|m|mill|b)?/i.exec(String(t || '').replace(/ /g, ' '));
  if (!m) return 0;
  const unit = (m[2] || '').toLowerCase().replace(/\s+/g, ' ');
  let n = unit ? parseFloat(m[1].replace(',', '.')) : parseInt(m[1].replace(/[.,]/g, ''), 10);
  n *= unit === 'mil m' || unit === 'b' ? 1e9 : unit === 'm' || unit === 'mill' ? 1e6 : unit === 'mil' || unit === 'k' ? 1e3 : 1;
  return Math.round(n) || 0;
};
// La descripción accesible de un short: «título, 3,4 millones de visualizaciones, hace 2 meses - reproducir Short».
const accViews = t => {
  const m = /,\s*([\d.,]+)\s*(mil millones|mill[oó]n(?:es)?|mil|k|m|b)?\s*(?:de\s+)?(?:visualizaciones|vistas|views)/i.exec(String(t || ''));
  if (!m) return 0;
  const u = (m[2] || '').toLowerCase();
  const n = u ? parseFloat(m[1].replace(',', '.')) : parseInt(m[1].replace(/[.,]/g, ''), 10);
  return Math.round(n * (u === 'mil millones' || u === 'b' ? 1e9 : u === 'mil' || u === 'k' ? 1e3 : u ? 1e6 : 1)) || 0;
};
// «Nuevo»: publicado hace menos de una semana
const accFresh = t => /hace\s+\d+\s+(segundos?|minutos?|horas?)|hace\s+[1-6]\s+d[ií]as?|\b\d+\s+(minutes?|hours?)\s+ago|\b[1-6]\s+days?\s+ago/i.test(String(t || ''));
const ytWatch = id => 'https://www.youtube.com/watch?v=' + id;
const ytThumb = id => 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
// «hace 17 a», «hace 1 m»: YouTube a veces abrevia la fecha; se escribe entera («hace 17 años», «hace 1 mes»).
const AGO_UNITS = { a: ['año', 'años'], m: ['mes', 'meses'], sem: ['semana', 'semanas'], d: ['día', 'días'], h: ['hora', 'horas'], min: ['minuto', 'minutos'], s: ['segundo', 'segundos'] };
const fullAgo = t => String(t || '').replace(/^(hace\s+)(\d+)\s*(a|m|sem|d|h|min|s)\.?$/i, (all, h, n, u) => { const w = AGO_UNITS[u.toLowerCase()]; return w ? h + n + ' ' + w[+n === 1 ? 0 : 1] : all; });
function ytVideo(n) {
  if (!n) return null;
  if (n.type === 'LockupView') {
    if (n.content_type !== 'VIDEO' || !n.content_id) return null;
    const rows = (n.metadata && n.metadata.metadata && n.metadata.metadata.metadata_rows) || [];
    const parts = rows.map(r => (r.metadata_parts || []).map(p => str(p.text)).filter(Boolean));
    const img = n.content_image && (n.content_image.primary_thumbnail || n.content_image);
    return {
      id: n.content_id, url: ytWatch(n.content_id), title: str(n.metadata && n.metadata.title), channel: (parts[0] || [])[0] || '', channelUrl: '',
      thumbnail: (img && img.image && img.image[0] && img.image[0].url) || ytThumb(n.content_id), duration: (n.duration && n.duration.seconds) || 0,
      views: parseViews((parts[1] || []).find(t => /vista|view|visualiz/i.test(t))),
      ago: fullAgo((parts[1] || []).find(t => /^hace\s|\sago$|^(streamed|emitido)/i.test(t)) || '')
    };
  }
  if (n.type === 'ShortsLockupView') {
    const id = n.on_tap_endpoint && n.on_tap_endpoint.payload && n.on_tap_endpoint.payload.videoId;
    return id ? { id, url: 'https://www.youtube.com/shorts/' + id, title: str(n.overlay_metadata && n.overlay_metadata.primary_text), channel: '', channelUrl: '', thumbnail: shortThumb(id, n.on_tap_endpoint.payload.thumbnail), duration: 0, views: parseViews(str(n.overlay_metadata && n.overlay_metadata.secondary_text)) || accViews(n.accessibility_text), fresh: accFresh(n.accessibility_text), short: true } : null;
  }
  const id = n.video_id || n.id;
  if (!id || !/Video$/.test(n.type || '')) return null;
  const ch = n.author && n.author.id;
  return {
    id, url: ytWatch(id), title: str(n.title), channel: str(n.author && n.author.name),
    channelUrl: /^UC[\w-]{20,}$/.test(ch || '') ? 'https://www.youtube.com/channel/' + ch : '',
    thumbnail: bigThumb((n.thumbnails && n.thumbnails[0] && n.thumbnails[0].url) || '') || ytThumb(id), duration: secs(n.duration),
    views: parseViews(str(n.view_count || n.short_view_count)),
    ago: fullAgo(str(n.published))
  };
}
function pageVideos(page) {
  const memo = page && page.contents_memo, out = [], seen = new Set();
  if (!memo) return out;
  for (const t of ['LockupView', 'Video', 'CompactVideo', 'GridVideo', 'ShortsLockupView'])
    for (const n of memo.get(t) || []) { const v = ytVideo(n); if (v && v.title && !seen.has(v.id)) { seen.add(v.id); out.push(v); } }
  return out;
}
async function ytFeed(cookie) {
  if (!cookie) return { home: [], history: [] };
  return cached('ytf:' + keyOf(cookie), async () => {
    const yt = await youtubeFor(cookie);
    const [h, hist] = await Promise.allSettled([yt.getHomeFeed(), yt.getHistory()]);
    return { home: h.status === 'fulfilled' ? pageVideos(h.value.page).slice(0, 48) : [], history: hist.status === 'fulfilled' ? pageVideos(hist.value.page).slice(0, 24) : [] };
  });
}

// Shorts: con su miniatura vertical (9:16, la del propio short) y el canal (oEmbed de YouTube, que además descarta los
// que no se pueden ver incrustados). shortsSearch: el buscador de YouTube con el filtro «Shorts». shortsSeq: la cadena de
// shorts relacionados que usa el visor de Shorts de YouTube, a partir de un short o de la página anterior (next).
const shortThumb = (id, t) => (t && t.thumbnails && t.thumbnails[0] && t.thumbnails[0].url) || 'https://i.ytimg.com/vi/' + id + '/frame0.jpg';
const metaCache = new Map();
async function shortMeta(id) {
  if (metaCache.has(id)) return metaCache.get(id);
  let m = null;
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/shorts/' + id), { signal: AbortSignal.timeout(6000) });
    if (r.ok) { const j = await r.json(); m = { title: String(j.title || ''), channel: String(j.author_name || ''), channelUrl: String(j.author_url || '').startsWith('https://www.youtube.com/') ? j.author_url : '' }; }
    else if (r.status !== 401 && r.status !== 403 && r.status !== 404) return { title: '', channel: '', channelUrl: '' };   // fallo pasajero: no se guarda
  } catch { return { title: '', channel: '', channelUrl: '' }; }
  metaCache.set(id, m);
  if (metaCache.size > 3000) metaCache.delete(metaCache.keys().next().value);
  return m;
}
async function withMeta(items) {
  const out = new Array(items.length);
  let k = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (k < items.length) { const i = k++, v = items[i], m = await shortMeta(v.id); out[i] = m && { ...v, title: v.title || m.title, channel: v.channel || m.channel, channelUrl: v.channelUrl || m.channelUrl }; }
  }));
  return out.filter(v => v && v.title);
}
async function shortsSearch(q, cookie) {
  return cached('ss:' + (cookie ? keyOf(cookie) : '') + ':' + q.toLowerCase(), async () => {
    const s = await (await youtubeFor(cookie)).search(q, { type: 'shorts' });
    const seen = new Set(), list = [];
    for (const n of (s.page.contents_memo && s.page.contents_memo.get('ShortsLockupView')) || []) { const v = ytVideo(n); if (v && !seen.has(v.id)) { seen.add(v.id); list.push(v); } }
    return withMeta(list);
  });
}
async function shortsSeq(id, next, cookie) {
  const yt = await youtubeFor(cookie);
  const body = next ? { continuation: next } : { sequenceParams: Buffer.concat([Buffer.from([0x0a, 0x0b]), Buffer.from(id)]).toString('base64') };
  const d = (await yt.actions.execute('/reel/reel_watch_sequence', body)).data || {};
  const list = (d.entries || []).map(e => e && e.command && e.command.reelWatchEndpoint).filter(w => w && /^[\w-]{11}$/.test(w.videoId || ''))
    .map(w => ({ id: w.videoId, url: 'https://www.youtube.com/shorts/' + w.videoId, title: '', channel: '', channelUrl: '', thumbnail: shortThumb(w.videoId, w.thumbnail), duration: 0, views: 0, short: true }));
  const c = d.continuationEndpoint && d.continuationEndpoint.continuationCommand;
  return { items: await withMeta(list), next: (c && c.token) || '' };
}
// Los últimos shorts de un canal (su pestaña «Shorts», de lo más nuevo a lo más viejo). ch: { id (UC…) o url, name }
async function channelShorts(ch, n = 6) {
  const ref = ch.id || ch.url || '';
  return cached('cs:' + ref, async () => {
    const yt = await youtube();
    let id = /^UC[\w-]{20,}$/.test(ref) ? ref : (/\/channel\/(UC[\w-]{20,})/.exec(ref) || [])[1];
    if (!id && /^https:\/\/(www\.|m\.)?youtube\.com\//.test(ref)) { const ep = await yt.resolveURL(ref); id = ep && ep.payload && ep.payload.browseId; }
    if (!id) return [];
    const c = await yt.getChannel(id);
    if (!c.has_shorts) return [];
    const s = await c.getShorts(), out = [], name = ch.name || (c.metadata && c.metadata.title) || '';
    for (const node of (s.page.contents_memo && s.page.contents_memo.get('ShortsLockupView')) || []) {
      const v = ytVideo(node);
      if (v && v.title) out.push({ ...v, channel: name, channelUrl: 'https://www.youtube.com/channel/' + id });
      if (out.length >= n) break;
    }
    return out;
  });
}
async function shortInfo(id) { const m = await shortMeta(id); return m && { id, url: 'https://www.youtube.com/shorts/' + id, ...m, thumbnail: shortThumb(id), short: true }; }

// Comentarios de un video de YouTube (los más destacados primero). Sin comentarios o desactivados: { disabled: true }.
async function comments(id) {
  return cached('c:' + id, async () => {
    let c;
    try { c = await (await youtube()).getComments(id); }
    catch (e) { if (/did not have any content|disabled/i.test(e.message)) return { disabled: true, count: '', items: [] }; throw e; }
    return {
      disabled: false, count: str(c.header && (c.header.count || c.header.comments_count)),
      items: (c.contents || []).map(t => t && t.comment).filter(Boolean).slice(0, 40).map(v => ({
        author: str(v.author && v.author.name), avatar: (v.author && v.author.thumbnails && v.author.thumbnails[0] && v.author.thumbnails[0].url) || '',
        text: str(v.content).slice(0, 2000), time: str(v.published_time), likes: str(v.like_count), replies: str(v.reply_count),
        pinned: !!v.is_pinned, owner: !!v.author_is_channel_owner
      }))
    };
  });
}

// Una lista o un mix de YouTube Music (para abrirlo como un álbum). Los mixes tipo radio (RDAMVM…, RDTMAK…) no son
// listas fijas: se piden como «a continuación» de YouTube Music.
// Tu biblioteca de YouTube Music (con sesión): «Canciones que te gustan» y tus listas, para verlas y descargarlas.
async function library(cookie) {
  if (!cookie) return [];
  return cached('lib:' + keyOf(cookie), async () => {
    const yt = await youtubeFor(cookie), items = [];
    try {
      const lib = await yt.music.getLibrary(), memo = lib.page && lib.page.contents_memo;
      for (const n of [...((memo && memo.get('MusicTwoRowItem')) || []), ...((memo && memo.get('MusicResponsiveListItem')) || [])]) {
        const v = homeItem(n);
        if (v && v.kind === 'playlist' && v.id && !items.some(x => x.id === v.id)) items.push(v);
      }
    } catch (e) { console.warn('YouTube Music (biblioteca):', e.message); }
    const liked = items.findIndex(x => x.id === 'LM');
    const lm = liked >= 0 ? items.splice(liked, 1)[0] : { kind: 'playlist', id: 'LM', thumbnail: '' };
    items.unshift({ ...lm, title: 'Canciones que te gustan', artist: 'Tu biblioteca' });
    return items.slice(0, 40);
  });
}
async function getList(id, cookie) {
  return cached('l:' + id + ':' + (cookie ? keyOf(cookie) : '-'), async () => {
    const yt = await youtubeFor(cookie);
    let title = '', author = '', cover = '', tracks = [];
    try {
      const p = await yt.music.getPlaylist(id);
      const h = p.header || {};
      title = str(h.title); author = str((h.author && h.author.name) || h.strapline_text_one || h.subtitle); cover = thumbOf(h) || thumbOf(p.background || {});
      tracks = (p.items || p.contents || []).filter(t => t && t.id).map(song);
    } catch { /* no es una lista fija */ }
    if (!tracks.length) {
      const { YTNodes } = await import('youtubei.js');
      const ep = new YTNodes.NavigationEndpoint({ watchNextEndpoint: { playlistId: id } });
      const r = await ep.call(yt.actions, { client: 'YTMUSIC', parse: true });
      const panel = r.contents_memo && r.contents_memo.getType(YTNodes.PlaylistPanel)[0];
      title = title || str(panel && panel.title);
      tracks = ((panel && panel.contents) || []).filter(v => v && v.video_id).map(v => ({
        kind: 'song', id: v.video_id, url: watchUrl(v.video_id), title: str(v.title),
        artists: names(v.artists).length ? names(v.artists) : [str(v.author)].filter(Boolean), channelUrl: '',
        album: v.album ? { id: v.album.id || '', name: str(v.album.name) } : null, duration: secs(v.duration), thumbnail: bigThumb((v.thumbnail && v.thumbnail[0] && v.thumbnail[0].url) || '')
      }));
    }
    if (!tracks.length) throw new Error('Lista vacía');
    return { id, kind: 'playlist', title: title || 'Mix', artist: author, year: '', thumbnail: cover || tracks[0].thumbnail, url: 'https://music.youtube.com/playlist?list=' + id, tracks };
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

// El video musical de una canción, para verlo en la carátula del reproductor (como «Canción | Video» de YouTube Music).
// Si el archivo salió de un video (oficial o subido por alguien) se usa ese mismo: suena igual y va sincronizado.
// Si salió de una pista de solo audio de YouTube Music, se busca su videoclip oficial: mismo título, subido por el
// artista y de duración parecida. Si no tiene, no hay video (como en YouTube Music).
const mvCache = new Map();
async function musicVideo({ id, title, artist }) {
  const key = id || norm(title + ' ' + artist);
  if (mvCache.has(key)) return mvCache.get(key);
  const yt = await youtube();
  let type = '', dur = 0, best0 = null;
  if (id) {
    try {
      const r = await yt.actions.execute('/player', { videoId: id, client: 'YTMUSIC', parse: false });
      const vd = (r.data && r.data.videoDetails) || {};
      type = vd.musicVideoType || ''; dur = Number(vd.lengthSeconds) || 0;
      title = title || vd.title; artist = artist || vd.author;
    } catch { /* sin datos: se busca */ }
    if (type !== 'MUSIC_VIDEO_TYPE_ATV') best0 = { id, same: true, duration: dur };   // un video normal (o sin datos): el propio
  }
  let best = best0, bestScore = 0;
  const words = new Set(norm(title).split(' ').filter(w => w.length > 1));
  const who = norm(artist).split(' ').filter(w => w.length > 2);
  if (!best) try {
    const s = await yt.music.search(str(title) + ' ' + str(artist), { type: 'video' });
    const vids = s.contents.flatMap(c => c.contents || []).filter(x => x.id).slice(0, 8);
    for (const v of vids) {
      const t = norm(v.title).split(' ').filter(w => w.length > 1); if (!t.length || !words.size) continue;
      const titleHit = [...words].filter(w => t.includes(w)).length / words.size;
      const a = norm((v.authors || []).map(x => x.name).join(' '));   // solo el canal del artista (videoclip oficial), no subidas de otros
      const artistHit = who.length ? who.filter(w => a.includes(w)).length / who.length : 0.5;
      const vd = v.duration && v.duration.seconds;
      const durOk = !dur || !vd || Math.abs(vd - dur) <= Math.max(25, dur * 0.25);
      const score = titleHit * 0.6 + artistHit * 0.4 - (durOk ? 0 : 0.3);
      if (titleHit >= 0.6 && artistHit > 0 && score > bestScore) { best = { id: v.id, same: v.id === id, duration: vd || 0 }; bestScore = score; }
    }
  } catch { /* sin conexión */ }
  if (best) {   // forma del video y si YouTube deja verlo incrustado (si no, la app usa el enlace directo)
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + best.id), { signal: AbortSignal.timeout(6000) });
      if (r.ok) { const j = await r.json(); if (j.width && j.height) best.aspect = Math.round(j.width / j.height * 1000) / 1000; }
      else if (r.status === 401 || r.status === 403) best.embed = false;
    } catch { /* sin datos */ }
    mvCache.set(key, best);
  }
  if (mvCache.size > 300) mvCache.delete(mvCache.keys().next().value);
  return best;
}

// Búsqueda de videos de YouTube con youtubei.js: ~0,7 s (la API oficial tarda ~3 s y yt-dlp ~4 s) y trae las vistas.
async function videoSearch(q, n = 12) {
  const r = await (await youtube()).search(q, { type: 'video' });
  return (r.videos || []).map(ytVideo).filter(v => v && !v.short).slice(0, n);
}

async function plainLyrics(videoId) {
  try { const l = await (await music()).getLyrics(videoId); return l && l.description ? str(l.description).replace(/\r\n/g, '\n') : ''; } catch { return ''; }
}

module.exports = { search, channels, suggestions, getAlbum, getArtist, explore, home, getList, ytFeed, library, shortsSearch, shortsSeq, shortInfo, channelShorts, comments, forget, matchSong, plainLyrics, musicVideo, videoSearch, warm: () => youtube().catch(() => null) };
