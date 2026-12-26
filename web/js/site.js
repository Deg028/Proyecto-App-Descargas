// Sitio de Tonea: descargas, video con pasos y la simulación de «pega un enlace».
'use strict';

// ---------- versiones publicadas (se cambia aquí en cada versión nueva) ----------
const RELEASE = {
  version: '2.0.0',
  pc: { file: 'Tonea-Setup-2.0.0.exe', size: '158 MB', sha: 'a3a40c419f46695c06fff5197263c7d27407bdedc4c3beb0967891df983aff51',
    url: 'https://github.com/Deg028/tonea-descargas/releases/download/v2.0.0/Tonea-Setup-2.0.0.exe' },
  android: { file: 'Tonea-2.0.0.apk', size: '110 MB', sha: '7d93f7adf44f3a440ce383ea08343fd2635e9c4034251a80884b3f3fb1e4ef3f',
    url: 'https://github.com/Deg028/tonea-descargas/releases/download/v2.0.0/Tonea-2.0.0.apk' }
};

// ---------- pasos del video ----------
const CHAPTERS = [
  { t: 0, title: 'Crea tu perfil', text: 'Al abrir Tonea eliges tu perfil o creas uno nuevo. Cada perfil tiene su propia biblioteca y, si quieres, un PIN.' },
  { t: 7.6, title: 'Inicia sesión con Google', text: 'Vinculas tu perfil en la página de Google: escribes el código en google.com/device y Tonea nunca ve tu contraseña.' },
  { t: 21, title: 'Tus recomendados de YouTube', text: 'Con la cuenta vinculada, el inicio muestra lo nuevo de tus suscripciones y de tus artistas, además de los Shorts.' },
  { t: 27.4, title: 'Busca y descarga', text: 'Busca o pega un enlace. Cada video se descarga en video o en MP3, con la calidad que elijas, en segundo plano.' },
  { t: 51.2, title: 'Canciones con su letra', text: 'Tus canciones suenan con la letra sincronizada línea a línea, y puedes ver el videoclip sin salir de la canción.' },
  { t: 66.2, title: 'YouTube Music con tu cuenta', text: 'Inicia sesión en YouTube Music y en Música aparecen tus mixes, las canciones que te gustan y tus listas.' }
];

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

// cabecera con borde al bajar
const topBar = $('#top');
if (topBar) addEventListener('scroll', () => topBar.classList.toggle('scrolled', scrollY > 8), { passive: true });

// ---------- descargas ----------
for (const k of ['pc', 'android']) {
  const r = RELEASE[k];
  $$(`[data-dl="${k}"]`).forEach(a => { a.href = r.url; a.setAttribute('download', r.file); });
  $$(`[data-size="${k}"]`).forEach(e => { e.textContent = r.size; });
  $$(`[data-file="${k}"]`).forEach(e => { e.textContent = r.file; });
  $$(`[data-sha="${k}"]`).forEach(e => { e.textContent = r.sha; });
}
$$('[data-ver]').forEach(e => { e.textContent = RELEASE.version; });
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(RELEASE[b.dataset.copy].sha); b.textContent = 'Copiado'; } catch { b.textContent = 'Selecciónalo y cópialo'; }
  setTimeout(() => { b.textContent = 'Copiar'; }, 2000);
});

// ---------- video con pasos ----------
const video = $('#demo'), list = $('#chapters'), caption = $('#demoCaption');
if (video && list) {
  list.innerHTML = CHAPTERS.map((c, i) => `<li><button type="button" data-i="${i}"><span class="n" aria-hidden="true">${i + 1}</span><span class="t">${c.title}</span><span class="time">${clock(c.t)}</span><span class="fill" aria-hidden="true"></span></button></li>`).join('');
  const items = $$('#chapters li');
  const end = i => (CHAPTERS[i + 1] ? CHAPTERS[i + 1].t : video.duration || 82);
  let cur = -1;
  const paint = () => {
    const t = video.currentTime;
    let i = CHAPTERS.findIndex((c, k) => t >= c.t && t < end(k));
    if (i < 0) i = t >= CHAPTERS[CHAPTERS.length - 1].t ? CHAPTERS.length - 1 : 0;
    items.forEach((li, k) => {
      li.classList.toggle('on', k === i); li.classList.toggle('done', k < i);
      li.querySelector('button').setAttribute('aria-current', k === i ? 'step' : 'false');
      const f = k < i ? 1 : k > i ? 0 : Math.min(1, (t - CHAPTERS[k].t) / (end(k) - CHAPTERS[k].t));
      li.querySelector('.fill').style.width = (f * 100) + '%';
    });
    if (i !== cur) { cur = i; caption.textContent = CHAPTERS[i].text; }
  };
  video.addEventListener('timeupdate', paint);
  video.addEventListener('seeked', paint);
  video.addEventListener('loadedmetadata', paint);
  list.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    video.currentTime = CHAPTERS[+b.dataset.i].t + 0.05;
    video.play().catch(() => {});
  });
  paint();
}

// ---------- simulación: pega un enlace ----------
const form = $('#try'), input = $('#tryUrl'), sheet = $('#sheetDemo');
if (form && sheet) {
  const QUALITY = { video: ['360p', '720p', '1080p', '4K'], audio: ['128 kbps', '192 kbps', '320 kbps'] };
  let kind = 'video', q = { video: '1080p', audio: '192 kbps' }, busy = 0, finished = false;
  const ytId = u => (String(u).match(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/)([\w-]{11})/) || [])[1] || '';
  const paintQ = () => {
    $('#sdQ').innerHTML = QUALITY[kind].map(x => `<button type="button" class="${x === q[kind] ? 'on' : ''}" aria-pressed="${x === q[kind]}">${x}</button>`).join('');
    $$('.sd-kind button').forEach(b => { const on = b.dataset.kind === kind; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $('#sdGo').textContent = kind === 'video' ? 'Descargar video' : 'Descargar MP3';
  };
  const brand = $('.top .bars');
  async function analyze(url) {
    let u;
    try { u = new URL(url.trim()); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { input.setCustomValidity('Pega un enlace que empiece por https://'); input.reportValidity(); return; }
    input.setCustomValidity('');
    const run = ++busy; finished = false;
    sheet.hidden = false; $('#sdProg').hidden = true; $('#sdGo').disabled = true;
    $('#sdTitle').textContent = 'Analizando el enlace…'; $('#sdMeta').textContent = u.hostname.replace(/^www\./, '');
    const id = ytId(u.href), thumb = $('#sdThumb');
    thumb.src = id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '/media/tonea-demo-poster.jpg';
    if (brand) brand.classList.add('live');
    let title = id ? 'Video de YouTube' : 'Video de ' + u.hostname.replace(/^www\./, '');
    if (id) { try { const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(u.href)); if (r.ok) { const j = await r.json(); title = j.title + (j.author_name ? ' · ' + j.author_name : ''); } } catch { /* sin título */ } }
    await new Promise(r => setTimeout(r, 900));
    if (run !== busy) return;
    if (brand) brand.classList.remove('live');
    $('#sdTitle').textContent = title; $('#sdMeta').textContent = 'Elige cómo quieres guardarlo';
    $('#sdGo').disabled = false; paintQ();
  }
  form.addEventListener('submit', e => { e.preventDefault(); analyze(input.value); });
  $('#tryExample').addEventListener('click', () => { input.value = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'; analyze(input.value); });
  sheet.addEventListener('click', e => {
    const k = e.target.closest('.sd-kind button'); if (k) { kind = k.dataset.kind; return paintQ(); }
    const qb = e.target.closest('.sd-q button'); if (qb) { q[kind] = qb.textContent; return paintQ(); }
  });
  $('#sdGo').addEventListener('click', () => {
    if (finished) { location.hash = '#descargar'; return; }
    const prog = $('#sdProg'), bar = $('#sdBar'), text = $('#sdText'), run = ++busy;
    prog.hidden = false; $('#sdGo').disabled = true; let p = 0;
    const step = () => {
      if (run !== busy) return;
      p = Math.min(100, p + 4 + Math.random() * 9); bar.style.width = p + '%';
      text.textContent = p < 100 ? `Descargando ${kind === 'video' ? 'el video en ' + q.video : 'el MP3 a ' + q.audio}… ${Math.floor(p)} %` : 'Listo. En Tonea, ya estaría en tu biblioteca.';
      if (p < 100) setTimeout(step, 160); else { finished = true; $('#sdGo').disabled = false; $('#sdGo').textContent = 'Descarga Tonea para hacerlo de verdad'; }
    };
    step();
  });
}
