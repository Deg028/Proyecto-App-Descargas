'use strict';
/* ============ Reproductor de la biblioteca ============
   Cola (con aleatorio, repetir y orden arrastrando), velocidad con o sin tono, ecualizador de 10 bandas, volumen igualado,
   temporizador para dormir, letra sincronizada, controles del sistema (Media Session) y, en la app de escritorio,
   bandeja y mini reproductor. Usa las utilidades de app.js ($, store, esc, ic, paintIcons, api, toast, fmtClock). */
window.player = (() => {
  const media = $('#media');
  const FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const PRESETS = {
    Plano: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], Graves: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0], Agudos: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6],
    Voz: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1], Rock: [4, 3, 1, -1, -2, 0, 2, 3, 4, 4], Electrónica: [5, 4, 1, 0, -2, 1, 1, 2, 4, 5], Acústica: [3, 3, 2, 1, 1, 1, 2, 2, 2, 1]
  };
  const S = {   // ajustes que se recuerdan
    shuffle: store.get('p.shuffle', false), repeat: store.get('p.repeat', 'off'), vol: store.get('p.vol', 0.8),
    keepPitch: store.get('p.pitch', true), eq: store.get('p.eq', PRESETS.Plano), norm: store.get('p.norm', false), roman: store.get('p.roman', true)
  };
  let queue = [], order = [], pos = -1, lyrics = null, sleepT = 0, sleepEnd = 0, sleepAtEnd = false, sleepTick = 0;
  const cur = () => queue[order[pos]];
  const fileUrl = n => '/files/' + encodeURIComponent(n) + (window.toneaPv ? '?pv=' + encodeURIComponent(window.toneaPv) : '');   // con la carpeta privada abierta
  const coverUrl = f => (f.cover ? fileUrl(f.cover) : f.thumbnail || '');
  const titleOf = f => f.title || cleanName(f.name);

  /* ---- sonido: Web Audio (ecualizador y volumen igualado) ---- */
  let ctx = null, filters = [], comp = null, makeup = null;
  function graph() {
    if (ctx) return;
    try {
      ctx = new AudioContext();
      const src = ctx.createMediaElementSource(media);
      filters = FREQS.map((f, i) => { const b = ctx.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === FREQS.length - 1 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1.1; b.gain.value = S.eq[i] || 0; return b; });
      filters.reduce((a, b) => (a.connect(b), b), src);
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -24; comp.knee.value = 30; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
      makeup = ctx.createGain(); makeup.gain.value = 1.6; comp.connect(makeup); makeup.connect(ctx.destination);
      route();
    } catch (e) { console.warn('Sin Web Audio:', e); ctx = null; }
  }
  function route() {   // la última banda va directa a los altavoces o pasa por el compresor
    if (!ctx) return;
    const last = filters[filters.length - 1];
    last.disconnect(); last.connect(S.norm ? comp : ctx.destination);
  }
  function setEq(values) {
    S.eq = values.slice(); store.set('p.eq', S.eq);
    filters.forEach((b, i) => (b.gain.value = S.eq[i]));
    $$('#eq input').forEach((r, i) => { r.value = S.eq[i]; r.setAttribute('aria-valuetext', (S.eq[i] > 0 ? '+' : '') + S.eq[i] + ' dB'); });
    $$('#eqPresets .chip-btn').forEach(b => b.classList.toggle('on', PRESETS[b.dataset.eq].every((v, i) => v === S.eq[i])));
  }

  /* ---- cola ---- */
  function buildOrder(start) {
    const idx = queue.map((_, i) => i);
    if (!S.shuffle) { order = idx; pos = start; return; }
    const rest = idx.filter(i => i !== start);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    order = [start, ...rest]; pos = 0;
  }
  // at: segundo por el que empezar (para «Seguir escuchando»)
  function playList(list, start, at) {
    if (!list.length) return;
    queue = list.slice(); buildOrder(start); load(true);
    if (at > 1) media.addEventListener('loadedmetadata', () => { media.currentTime = Math.min(at, (media.duration || at) - 1); }, { once: true });
    $('#pbar').hidden = false; document.body.classList.add('has-player');
  }
  function load(autoplay) {
    const f = cur(); if (!f) return;
    if (typeof stopWatch === 'function') stopWatch();   // pausa el video de la página de video
    graph();
    media.src = fileUrl(f.name);
    media.playbackRate = Number($('#spd').value) || 1; media.preservesPitch = S.keepPitch;
    if (autoplay) media.play().catch(() => {});
    if (ctx && ctx.state === 'suspended') ctx.resume();
    paintSong(f); loadLyrics(f); renderQueue();
    if (typeof renderFiles === 'function' && currentView === 'library') renderFiles();
  }
  function next(auto) {
    if (!queue.length) return;
    if (auto && S.repeat === 'one') { media.currentTime = 0; media.play(); return; }
    if (pos + 1 < order.length) pos++;
    else if (S.repeat === 'all' || !auto) { if (S.shuffle) buildOrder(order[0]); pos = 0; }
    else { media.pause(); media.currentTime = 0; return; }
    load(true);
  }
  function prev() {
    if (media.currentTime > 3 || pos === 0) { media.currentTime = 0; return; }
    pos--; load(true);
  }
  const toggle = () => { if (!cur()) return; if (media.paused) { if (typeof stopWatch === 'function') stopWatch(); if (ctx && ctx.state === 'suspended') ctx.resume(); media.play().catch(() => {}); } else media.pause(); };
  const pause = () => { if (!media.paused) media.pause(); };
  function close() {
    if (typeof window.npLeave === 'function') window.npLeave(false);
    pause(); media.removeAttribute('src'); media.load(); queue = []; order = []; pos = -1;
    $('#pbar').hidden = true; collapse(); document.body.classList.remove('has-player'); clearSleep(); report();
    if (typeof renderFiles === 'function' && currentView === 'library') renderFiles();
  }

  /* ---- pantalla y barra ---- */
  function paintSong(f) {
    const cover = coverUrl(f), art = cover || f.kind !== 'video' ? coverImg(cover, fileArt(f)) : ic('video');
    $('#pbCover').classList.remove('noart'); $('#npArt').classList.remove('noart');
    $('#pbCover').innerHTML = art; $('#npArt').innerHTML = art; paintIcons($('#pbCover')); paintIcons($('#npArt'));
    $('#pbTitle').textContent = $('#npTitle').textContent = titleOf(f);
    $('#npSongVideo').hidden = !(f.kind === 'audio' && /youtube.com|youtu.be/.test(f.url || ''));
    if (typeof window.npSongChanged === 'function') window.npSongChanged(f);
    $('#pbArtist').textContent = $('#npArtist').textContent = [f.artist, f.album].filter(Boolean).join(' · ');
    $('#npBg').style.backgroundImage = cover ? `url("${cover.replace(/"/g, '%22')}")` : 'none';
    $('#np').classList.toggle('is-video', f.kind === 'video');
    if (f.kind !== 'video' && $('#np').classList.contains('pip')) { $('#np').hidden = true; setPip(false); }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: titleOf(f), artist: f.artist || '', album: f.album || '', artwork: cover ? [{ src: new URL(cover, location.href).href, sizes: '512x512', type: 'image/jpeg' }] : [] });
    }
    report();
  }
  function paintState() {
    const playing = !media.paused;
    $$('[data-pc="toggle"]').forEach(b => { b.innerHTML = ic(playing ? 'pause' : 'play'); b.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir'); paintIcons(b); });
    $$('[data-pc="shuffle"]').forEach(b => { b.classList.toggle('on', S.shuffle); b.setAttribute('aria-pressed', S.shuffle); });
    const rep = { off: 'no', all: 'toda la cola', one: 'esta canción' }[S.repeat];
    $$('[data-pc="repeat"]').forEach(b => { b.innerHTML = ic(S.repeat === 'one' ? 'repeat1' : 'repeat'); b.classList.toggle('on', S.repeat !== 'off'); b.setAttribute('aria-pressed', S.repeat !== 'off'); b.setAttribute('aria-label', 'Repetir: ' + rep); b.title = 'Repetir: ' + rep; paintIcons(b); });
    const m = $('[data-pc="mute"]'); m.innerHTML = ic(media.muted || !media.volume ? 'mute' : 'volume'); paintIcons(m);
    $('#np').classList.toggle('playing', playing);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    report();
  }
  function paintTime() {
    const t = media.currentTime || 0, d = media.duration || 0, p = d ? t / d : 0;
    for (const id of ['#pbSeek', '#npSeek']) { const r = $(id); if (document.activeElement !== r) r.value = Math.round(p * 1000); r.style.setProperty('--p', p * 100 + '%'); r.setAttribute('aria-valuetext', fmtClock(t) + ' de ' + fmtClock(d)); }
    $('#pbTime').textContent = fmtClock(t) + ' / ' + fmtClock(d); $('#npCur').textContent = fmtClock(t); $('#npDur').textContent = fmtClock(d);
    paintLyric(t);
  }
  function open(tab) {
    $('#np').hidden = false; setPip(false);
    if (tab) setTab(tab);
    $('#np [data-pc="collapse"]').focus();
  }
  // Al cerrar la pantalla de reproducción con un video sonando, el video sigue en una ventanilla abajo a la derecha.
  function collapse() {
    const np = $('#np'); if (np.hidden) return;
    if (typeof window.npLeave === 'function') window.npLeave(true);   // el videoclip vive en la carátula: al cerrar sigue la canción
    if (np.classList.contains('is-video') && !media.paused) return setPip(true);
    np.hidden = true; setPip(false); document.body.classList.remove('np-open');
  }
  function setPip(on) {
    const np = $('#np'); np.classList.toggle('pip', on); document.body.classList.toggle('np-open', !on && !np.hidden);
    if (on) { np.removeAttribute('aria-modal'); np.setAttribute('role', 'region'); np.setAttribute('aria-label', 'Video en ventanilla'); }
    else { np.setAttribute('aria-modal', 'true'); np.setAttribute('role', 'dialog'); np.setAttribute('aria-label', 'Reproduciendo'); }
  }
  // cerrar la ventanilla: el video se pausa (la barra de abajo sigue para retomarlo)
  function closePip() { pause(); const np = $('#np'); np.hidden = true; setPip(false); }
  function setTab(t) {
    $$('.np-tabs button').forEach(b => { const on = b.dataset.npt === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $('#npLyrics').hidden = t !== 'lyrics'; $('#npQueue').hidden = t !== 'queue'; $('#npSound').hidden = t !== 'sound';
    if (t === 'lyrics') paintLyric(media.currentTime, true);
  }

  /* ---- letra ---- */
  function parseLrc(text) {
    const out = [];
    for (const line of text.split(/\r?\n/)) {
      const stamps = [...line.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
      if (!stamps.length) continue;
      const words = line.replace(/\[[^\]]*\]/g, '').trim();
      for (const s of stamps) out.push({ t: +s[1] * 60 + parseFloat(s[2].replace(':', '.')), text: words });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  // lyricOff: ajuste fino de la letra de esta canción, en segundos (positivo = la letra sale más tarde). Se guarda en el PC.
  let lyricOff = 0, offTimer = 0;
  const fmtOff = s => (s > 0 ? '+' : s < 0 ? '−' : '') + Math.abs(s).toFixed(1).replace('.', ',') + ' s';
  async function loadLyrics(f, refresh) {
    lyrics = null; const box = $('#npLyrics');
    box.innerHTML = `<div class="empty"><span class="spin"></span><p>${refresh ? 'Buscando otra vez la letra…' : 'Buscando la letra…'}</p></div>`;
    let r = null;
    try { r = await api('/api/lyrics?file=' + encodeURIComponent(f.name) + (refresh ? '&refresh=1' : '')); } catch { /* sin conexión */ }
    if (cur() !== f) return;
    lyricOff = (r && +r.offset) || 0;
    // romaji debajo de cada línea en japonés (botón para mostrarlo u ocultarlo)
    const roman = (r && r.roman) || {}, hasRoman = Object.keys(roman).length > 0;
    const rom = text => (roman[text] ? `<span class="lr">${esc(roman[text])}</span>` : '');
    // Herramientas (romaji, ajuste fino de la sincronización y volver a buscar la letra) guardadas en un menú ⋮
    // arriba a la derecha, para que no tapen la letra mientras suena.
    const tools = `<div class="lrc-tools"><button class="lrc-more" data-lmore aria-label="Opciones de la letra" aria-haspopup="true" aria-expanded="false">${ic('more')}</button>
      <div class="lrc-menu" role="group" aria-label="Opciones de la letra" hidden>${hasRoman ? `<button class="chip-btn ${S.roman ? 'on' : ''}" data-roman aria-pressed="${S.roman}">Romaji</button>` : ''}
      ${r && r.synced ? `<span class="lrc-menu-label">Sincronización</span><span class="lrc-off" role="group" aria-label="Ajustar la sincronización de la letra">
        <button class="chip-btn" data-loff="-0.5" aria-label="Letra medio segundo antes" title="La letra va tarde: adelantarla">−</button>
        <b id="lrcOff" title="Ajuste de la letra">${fmtOff(lyricOff)}</b>
        <button class="chip-btn" data-loff="0.5" aria-label="Letra medio segundo después" title="La letra va adelantada: retrasarla">+</button></span>` : ''}
      <button class="chip-btn" data-lrefresh title="Buscar la letra otra vez en todas las fuentes">Buscar otra vez</button></div></div>`;
    box.classList.toggle('no-roman', !S.roman);
    if (r && r.synced) {
      lyrics = parseLrc(r.synced);
      box.innerHTML = tools + '<div class="lrc">' + lyrics.map((l, i) => `<button class="lrc-line" data-lt="${l.t}" data-li="${i}"><span class="lo">${esc(l.text) || '♪'}</span>${rom(l.text)}</button>`).join('') + `</div><p class="lrc-src muted small">Letra: ${esc(r.source)}</p>`;
    } else if (r && r.plain) {
      box.innerHTML = tools + `<div class="lrc plain">${r.plain.split(/\r?\n/).map(l => `<p class="lp"><span class="lo">${esc(l) || '&nbsp;'}</span>${rom(l.trim())}</p>`).join('')}</div><p class="lrc-src muted small">Letra sin tiempos · ${esc(r.source)}. Pulsa «Buscar otra vez» para intentar encontrarla sincronizada.</p>`;
    } else box.innerHTML = tools + '<div class="empty"><p>No encontramos la letra de esta canción.</p></div>';
    paintIcons(box.querySelector('.lrc-tools'));
    lastLine = -1;
    if (f.name && r && (r.synced || r.plain) && !f.lyrics) f.lyrics = true;
    if (lyrics) paintLyric(media.currentTime, true);
  }
  function lyricMenu(on) {
    const m = $('#npLyrics .lrc-menu'), b = $('#npLyrics [data-lmore]'); if (!m || !b) return;
    m.hidden = !on; b.setAttribute('aria-expanded', on);
  }
  // Cambia el ajuste fino y lo guarda (un momento después del último toque).
  function nudgeLyrics(d) {
    const f = cur(); if (!f || !lyrics) return;
    lyricOff = Math.max(-30, Math.min(30, Math.round((lyricOff + d) * 10) / 10));
    const b = $('#lrcOff'); if (b) b.textContent = fmtOff(lyricOff);
    paintLyric(media.currentTime, true);
    clearTimeout(offTimer);
    offTimer = setTimeout(() => api('/api/lyrics/offset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: f.name, offset: lyricOff }) }).catch(() => toast('No se pudo guardar el ajuste de la letra')), 600);
  }
  let lastLine = -1;
  function paintLyric(t, force) {
    if (!lyrics || $('#npLyrics').hidden && !force) return;
    let i = -1; for (let k = 0; k < lyrics.length && lyrics[k].t + lyricOff <= t + 0.15; k++) i = k;
    if (i === lastLine && !force) return;
    lastLine = i;
    $$('#npLyrics .lrc-line').forEach((b, k) => { b.classList.toggle('on', k === i); b.classList.toggle('past', k < i); });
    const el = $('#npLyrics .lrc-line.on');
    if (el) { const pane = $('#npLyrics'); pane.scrollTo({ top: el.offsetTop - pane.clientHeight / 2 + el.clientHeight / 2, behavior: force ? 'auto' : 'smooth' }); }
  }

  /* ---- cola en pantalla, con arrastrar para reordenar ---- */
  function renderQueue() {
    $('#npQueue').innerHTML = !order.length ? '' : '<ol class="q-list">' + order.map((qi, k) => {
      const f = queue[qi];
      return `<li class="q-item ${k === pos ? 'on' : ''}" draggable="true" data-qk="${k}">
        <span class="q-grip" aria-hidden="true">${ic('grip')}</span>
        <button class="q-main" data-qplay="${k}"><span class="q-cover">${coverUrl(f) || f.kind !== 'video' ? coverImg(coverUrl(f), fileArt(f)) : ic('video')}</span>
          <span class="txt"><span class="t">${esc(titleOf(f))}</span><span class="m">${esc(f.artist || '')}</span></span></button>
        ${k === pos ? '' : `<button class="q-del" data-qdel="${k}" aria-label="Quitar de la cola">${ic('close')}</button>`}
      </li>`;
    }).join('') + '</ol>';
    paintIcons($('#npQueue'));
  }
  function moveInQueue(from, to) {
    if (from === to || from < 0 || to < 0) return;
    const playing = order[pos], [x] = order.splice(from, 1);
    order.splice(to, 0, x); pos = order.indexOf(playing); renderQueue();
  }
  let dragK = -1;
  $('#npQueue').addEventListener('dragstart', e => { const li = e.target.closest('.q-item'); if (!li) return; dragK = +li.dataset.qk; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  $('#npQueue').addEventListener('dragover', e => { if (dragK < 0) return; e.preventDefault(); const li = e.target.closest('.q-item'); $$('.q-item.drop').forEach(x => x.classList.remove('drop')); if (li) li.classList.add('drop'); });
  $('#npQueue').addEventListener('drop', e => { e.preventDefault(); const li = e.target.closest('.q-item'); if (li) moveInQueue(dragK, +li.dataset.qk); dragK = -1; });
  $('#npQueue').addEventListener('dragend', () => { dragK = -1; $$('.q-item').forEach(x => x.classList.remove('dragging', 'drop')); });
  // con teclado: Alt + flecha arriba/abajo sobre una canción la mueve
  $('#npQueue').addEventListener('keydown', e => {
    const li = e.target.closest('.q-item'); if (!li || !e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); const k = +li.dataset.qk, to = k + (e.key === 'ArrowUp' ? -1 : 1);
    if (to >= 0 && to < order.length) { moveInQueue(k, to); $(`#npQueue [data-qplay="${to}"]`).focus(); }
  });

  /* ---- temporizador para dormir ---- */
  const SLEEP = [[0, 'Apagado'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hora'], [-1, 'Al terminar la canción']];
  function clearSleep() { clearTimeout(sleepT); clearInterval(sleepTick); sleepT = 0; sleepEnd = 0; sleepAtEnd = false; paintSleep(); }
  function setSleep(min) {
    clearSleep();
    if (min === -1) sleepAtEnd = true;
    else if (min > 0) {
      sleepEnd = Date.now() + min * 60000;
      sleepT = setTimeout(fadeOut, min * 60000);
      sleepTick = setInterval(paintSleep, 15000);
    }
    paintSleep(); if (min) toast(min === -1 ? 'Se parará al terminar esta canción' : 'Se parará en ' + min + ' minutos');
  }
  function paintSleep() {
    $('#sleepLeft').textContent = sleepAtEnd ? '· al terminar la canción' : sleepEnd ? '· quedan ' + Math.max(1, Math.round((sleepEnd - Date.now()) / 60000)) + ' min' : '';
    const sel = sleepAtEnd ? -1 : sleepEnd ? null : 0;
    $$('#sleepChips .chip-btn').forEach(b => b.classList.toggle('on', +b.dataset.sleep === sel));
  }
  function fadeOut() {   // baja el volumen en 8 segundos y pausa
    const v0 = media.volume, t0 = Date.now();
    const iv = setInterval(() => { const k = (Date.now() - t0) / 8000; if (k >= 1) { clearInterval(iv); media.pause(); media.volume = v0; clearSleep(); } else media.volume = v0 * (1 - k); }, 200);
  }

  /* ---- escritorio: bandeja y mini reproductor ---- */
  const desk = window.tonea && window.tonea.isElectron && window.tonea.player;
  function report() {
    const f = cur();
    if (desk) window.tonea.player.state({ title: f ? titleOf(f) : '', artist: f ? f.artist || '' : '', playing: !!f && !media.paused });
    // en el teléfono: los controles de la notificación y de la pantalla de bloqueo
    if (window.toneaMediaOut) window.toneaMediaOut(f ? { title: titleOf(f), artist: f.artist || '', artwork: coverUrl(f), playing: !media.paused, duration: media.duration || f.duration || 0, position: media.currentTime || 0, kind: f.kind, owner: 'music' } : null);
  }
  let repT = 0;
  media.addEventListener('timeupdate', () => { if (!media.paused && Date.now() - repT > 5000) { repT = Date.now(); report(); } });
  async function mini(on) {
    if (!desk) return;
    on = on === undefined ? !document.body.classList.contains('mini') : on;
    if (on && !cur()) return toast('Reproduce algo de tu biblioteca para usar el mini reproductor.');
    collapse(); document.body.classList.toggle('mini', on);
    $('#pbMini').setAttribute('aria-label', on ? 'Volver a la ventana completa' : 'Mini reproductor'); $('#pbMini').title = on ? 'Volver a la ventana completa (Ctrl+M)' : 'Mini reproductor (Ctrl+M)';
    await window.tonea.player.mini(on);
  }
  if (desk) {
    $('#pbMini').hidden = false;
    window.tonea.player.onCommand(c => ({ toggle, next: () => next(false), prev, mini: () => mini(), unmini: () => mini(false) }[c] || (() => {}))());
  }

  /* ---- eventos ---- */
  const progress = force => { if (window.onPlayProgress && cur() && media.currentTime > 1) onPlayProgress(cur(), media.currentTime, media.duration || 0, force); };
  media.addEventListener('pause', () => progress(true));
  media.addEventListener('timeupdate', () => {
    paintTime(); progress(false);
    if ('mediaSession' in navigator && media.duration && navigator.mediaSession.setPositionState) {
      try { navigator.mediaSession.setPositionState({ duration: media.duration, playbackRate: media.playbackRate, position: Math.min(media.currentTime, media.duration) }); } catch { /* duración aún desconocida */ }
    }
  });
  media.addEventListener('loadedmetadata', paintTime);
  ['play', 'pause', 'volumechange'].forEach(ev => media.addEventListener(ev, paintState));
  media.addEventListener('ended', () => { if (sleepAtEnd) { clearSleep(); return; } next(true); });
  media.addEventListener('error', () => { if (cur()) { toast('No se pudo reproducir «' + titleOf(cur()) + '»'); } });
  media.volume = S.vol; $('#pbVol').value = Math.round(S.vol * 100);
  $('#pbVol').addEventListener('input', e => { media.volume = e.target.value / 100; media.muted = false; store.set('p.vol', media.volume); });
  for (const id of ['#pbSeek', '#npSeek']) $(id).addEventListener('input', e => { if (media.duration) media.currentTime = e.target.value / 1000 * media.duration; });

  document.addEventListener('click', e => {
    // el menú ⋮ de la letra se cierra al tocar fuera de él
    const lm = $('#npLyrics .lrc-menu');
    if (lm && !lm.hidden && !e.target.closest('.lrc-tools')) lyricMenu(false);
    const b = e.target.closest('[data-pc], [data-npt], [data-qplay], [data-qdel], .lrc-line, [data-eq], [data-sleep], [data-roman], [data-loff], [data-lrefresh], [data-lmore]'); if (!b) return;
    if (b.dataset.lmore !== undefined) return lyricMenu(!!(lm && lm.hidden));
    if (b.dataset.loff) return nudgeLyrics(+b.dataset.loff);
    if (b.dataset.lrefresh !== undefined) { const f = cur(); if (f) loadLyrics(f, true); return; }
    if (b.dataset.roman !== undefined) {
      S.roman = !S.roman; store.set('p.roman', S.roman);
      b.classList.toggle('on', S.roman); b.setAttribute('aria-pressed', S.roman); $('#npLyrics').classList.toggle('no-roman', !S.roman);
      return paintLyric(media.currentTime, true);
    }
    if (b.dataset.npt) return setTab(b.dataset.npt);
    if (b.dataset.qplay !== undefined) { pos = +b.dataset.qplay; return load(true); }
    if (b.dataset.qdel !== undefined) { const k = +b.dataset.qdel, playing = order[pos]; order.splice(k, 1); pos = order.indexOf(playing); return renderQueue(); }
    if (b.classList.contains('lrc-line')) { media.currentTime = Math.max(0, +b.dataset.lt + lyricOff); if (media.paused) media.play(); return; }
    if (b.dataset.eq) return setEq(PRESETS[b.dataset.eq]);
    if (b.dataset.sleep !== undefined) return setSleep(+b.dataset.sleep);
    const c = b.dataset.pc;
    if (c === 'toggle') toggle();
    else if (c === 'next') next(false);
    else if (c === 'prev') prev();
    else if (c === 'shuffle') { S.shuffle = !S.shuffle; store.set('p.shuffle', S.shuffle); if (cur()) buildOrder(order[pos]); renderQueue(); paintState(); }
    else if (c === 'repeat') { S.repeat = { off: 'all', all: 'one', one: 'off' }[S.repeat]; store.set('p.repeat', S.repeat); paintState(); }
    else if (c === 'mute') media.muted = !media.muted;
    else if (c === 'lyrics') open('lyrics');
    else if (c === 'queue') open('queue');
    else if (c === 'collapse') collapse();
    else if (c === 'pipexpand') open();
    else if (c === 'pipclose') closePip();
    else if (c === 'mini') mini();
    else if (c === 'close') close();
  });
  $('#pbOpen').addEventListener('click', () => open());
  document.addEventListener('keydown', e => {
    if (!cur() || e.target.closest('input, textarea, button, a, select, [contenteditable]') || (currentView === 'watch' && $('#np').hidden)) return;
    if (e.key === ' ') { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight' && e.shiftKey) next(false);
    else if (e.key === 'ArrowLeft' && e.shiftKey) prev();
  });
  document.addEventListener('keydown', e => { if (e.ctrlKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); mini(); } });

  // sonido
  const paintRange = r => r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min) * 100 + '%');
  $('#spd').addEventListener('input', e => { const v = +e.target.value; media.playbackRate = v; $('#spdVal').textContent = v.toFixed(2).replace(/\.?0+$/, '') + '×'; paintRange(e.target); });
  $('#pbVol').addEventListener('input', e => paintRange(e.target));
  paintRange($('#spd')); paintRange($('#pbVol'));
  $('#keepPitch').checked = S.keepPitch;
  $('#keepPitch').addEventListener('change', e => { S.keepPitch = e.target.checked; media.preservesPitch = S.keepPitch; store.set('p.pitch', S.keepPitch); });
  $('#normOn').checked = S.norm;
  $('#normOn').addEventListener('change', e => { S.norm = e.target.checked; store.set('p.norm', S.norm); route(); });
  const fLabel = f => (f >= 1000 ? f / 1000 + 'k' : f);
  $('#eq').innerHTML = FREQS.map((f, i) => `<label class="eq-band"><input type="range" min="-12" max="12" step="1" value="${S.eq[i]}" data-band="${i}" aria-label="${fLabel(f)} Hz"><span>${fLabel(f)}</span></label>`).join('');
  $('#eq').addEventListener('input', e => { const i = +e.target.dataset.band, v = S.eq.slice(); v[i] = +e.target.value; setEq(v); });
  $('#eqPresets').innerHTML = Object.keys(PRESETS).map(n => `<button class="chip-btn" data-eq="${n}">${n}</button>`).join('');
  $('#sleepChips').innerHTML = SLEEP.map(([m, n]) => `<button class="chip-btn" data-sleep="${m}">${n}</button>`).join('');
  setEq(S.eq); paintSleep(); paintState();

  // teclas multimedia y el panel de Windows
  if ('mediaSession' in navigator) {
    const h = { play: toggle, pause, previoustrack: prev, nexttrack: () => next(false), stop: close,
      seekto: d => { media.currentTime = d.seekTime; }, seekbackward: d => { media.currentTime -= d.seekOffset || 10; }, seekforward: d => { media.currentTime += d.seekOffset || 10; } };
    for (const [k, fn] of Object.entries(h)) { try { navigator.mediaSession.setActionHandler(k, fn); } catch { /* acción no soportada */ } }
  }

  media.addEventListener('play', () => { const np = $('#np'); if (np.hidden && np.classList.contains('is-video')) { np.hidden = false; setPip(true); } });
  const resume = at => { if (!cur()) return; if (at > 0) media.currentTime = at; toggle(); if (media.paused) toggle(); open(); };
  return { playList, pause, collapse, open, resume, toggle, prev, next: () => next(false), seek: t => { media.currentTime = Math.max(0, t); }, get duration() { return media.duration || 0; }, get current() { const f = cur(); return f ? f.name : null; }, get file() { return cur() || null; }, get time() { return media.currentTime || 0; }, get playing() { return !media.paused; } };
})();
