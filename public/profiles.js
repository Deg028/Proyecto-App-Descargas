/* ============ perfiles: pantalla de entrada, selector, PIN y vinculación con Google ============ */
// Se carga antes que app.js: aquí solo hay definiciones; app.js llama a loadAccount() al arrancar.
const PCOLORS = { coral: ['#FFB36B', '#F2637E'], violet: ['#9B7BFF', '#5A3FD1'], teal: ['#39D0C3', '#1B7F9C'], amber: ['#FFD36B', '#E08A1E'], blue: ['#6BB8FF', '#2F5FD1'], green: ['#8BE08A', '#2E9B5B'] };
const G_LOGO = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2 1.4-4.7 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const LOGO = '<span class="g-logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 12v0M8 8v8M12 4v16M16 7v10M20 11v2"/></svg></span><b>Tonea</b>';

const account = { user: null, data: null, link: null };
const gate = { mode: 'entry', sel: null, pin: '', pinFor: null, error: '', manage: false, form: null, resume: false };
const songsTxt = n => n + (n === 1 ? ' canción' : ' canciones');
const pGrad = p => { const c = PCOLORS[p.color] || PCOLORS.coral; return `linear-gradient(135deg, ${c[0]}, ${c[1]})`; };
const pInitial = p => esc((p.name || '?').trim().charAt(0).toUpperCase());
// Avatar redondo con anillo de color; la foto de Google si está vinculado.
function pAvatar(p, cls) {
  const c = PCOLORS[p.color] || PCOLORS.coral;
  const badge = p.google ? `<span class="g-badge g">${G_LOGO}</span>` : p.locked ? `<span class="g-badge">${LOCK}</span>` : '';
  return `<span class="g-av ${cls || ''}" style="--c1:${c[0]};--c2:${c[1]}"><span class="g-face" style="background:${pGrad(p)}">${pInitial(p)}${p.picture ? `<img src="${esc(p.picture)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>${badge}</span>`;
}
const byId = id => account.data && account.data.profiles.find(p => p.id === id);

async function loadAccount(showGate = true) {
  try { account.data = await api('/api/profiles'); } catch { return; }
  account.user = byId(account.data.current) || null;
  paintAccountButton();
  if (!account.user && showGate && wantsGate()) openGate(byId(account.data.lastId) ? 'entry' : 'all');
}
// Sin perfil abierto se muestra la entrada, salvo que en esta sesión se eligiera seguir como invitado
// (o, sin perfiles creados todavía, que se haya pedido no volver a preguntar).
function wantsGate() {
  try { if (sessionStorage.getItem('tonea.guest')) return false; } catch { /* sin almacenamiento */ }
  return account.data.profiles.length > 0 || !store.get('noGate', false);
}

/* ---- la pantalla ---- */
function openGate(mode) { gate.mode = mode; gate.error = ''; gate.manage = false; $('#gate').hidden = false; document.body.classList.add('gated'); renderGate(); }
function closeGate() { $('#gate').hidden = true; document.body.classList.remove('gated'); }
function renderGate() {
  const el = $('#gate'), d = account.data;
  el.innerHTML = '<div class="g-glow" aria-hidden="true"></div>' + ({ entry: gateEntry, all: gateAll, pin: gatePin, form: gateForm }[gate.mode] || gateAll)(d);
  const f = el.querySelector('[autofocus]') || el.querySelector('.g-go, h1');
  if (f) { if (f.tagName === 'H1') f.tabIndex = -1; f.focus({ preventScroll: true }); }
}
const gTop = right => `<header class="g-top"><span class="g-brand">${LOGO}</span>${right || '<span class="g-chip">' + LOCK + 'Todo se guarda en este PC</span>'}</header>`;

// D: entrada rápida con el último perfil
function gateEntry(d) {
  const p = byId(d.lastId);
  if (!p) return gateAll(d);
  const others = d.profiles.filter(x => x !== p), first = esc(p.name);
  const last = p.last;
  return gTop() + `<main class="g-entry">
    ${pAvatar(p, 'xl')}
    <h1>Hola de nuevo, ${first}</h1>
    <div class="g-tags"><span class="g-tag on">♫ ${songsTxt(p.songs)}</span>${p.google ? '<span class="g-tag">Google vinculado</span>' : p.locked ? '<span class="g-tag">Con PIN</span>' : ''}</div>
    <button class="g-go" data-g="pick" data-id="${p.id}">Continuar como ${first} <span aria-hidden="true">→</span></button>
    ${last ? `<button class="g-resume" data-g="resume" data-id="${p.id}" aria-label="Seguir escuchando ${esc(last.title)}">
      <span class="g-rcover" aria-hidden="true">${typeof coverImg === 'function' ? coverImg(last.cover || '', { title: last.title, artist: String(last.artist || '').split(/\s*,\s*/)[0] }) : ''}<b>${esc((last.title || '♪').trim().charAt(0))}</b></span>
      <span class="g-rtxt"><small>Seguir escuchando</small><b>${esc(last.title || last.file)}</b><span class="muted">${esc(last.artist)}</span>
        ${last.duration ? `<span class="g-rbar"><i style="width:${Math.min(100, last.pos / last.duration * 100)}%"></i></span><span class="g-rtime">${fmtClock(last.pos)} / ${fmtClock(last.duration)}</span>` : ''}</span>
      <span class="g-rplay" aria-hidden="true">▶</span></button>` : ''}
  </main>
  <footer class="g-foot"><span class="muted">¿No eres ${first}? Elige otro perfil</span>
    <div class="g-others">${others.map(o => `<button class="g-other" data-g="pick" data-id="${o.id}">${pAvatar(o, 'sm')}<span><b>${esc(o.name)}</b><small>${songsTxt(o.songs)}</small></span></button>`).join('')}
      <button class="g-pill" data-g="all">Todos los perfiles</button><button class="g-link" data-g="guest">Invitado</button></div></footer>`;
}

// A: todos los perfiles
function gateAll(d) {
  const back = byId(d.lastId);
  const none = !d.profiles.length;
  const sub = p => (p.id === d.lastId ? 'Último en entrar' : p.locked ? 'Con PIN' : p.google ? 'Con Google' : '');
  return gTop(back && !gate.manage ? `<button class="g-chip btn-like" data-g="entry">← Volver a ${esc(back.name)}</button>` : '') + `<main class="g-all">
    <h1>${none ? 'Crea tu perfil' : gate.manage ? 'Administrar perfiles' : '¿Quién escucha?'}</h1>
    <p class="muted">${none ? 'Tu perfil guarda tu biblioteca, tu historial y tus artistas. Las ' + songsTxt(d.guestSongs) + ' que ya tienes pasan al primer perfil.' : gate.manage ? 'Elige el perfil que quieres editar o borrar.' : 'Cada perfil tiene su propia biblioteca, historial y artistas.'}</p>
    <div class="g-grid">
      ${d.profiles.map(p => `<button class="g-card ${p.id === d.lastId ? 'last' : ''} ${gate.manage ? 'edit' : ''}" data-g="${gate.manage ? 'edit' : 'pick'}" data-id="${p.id}">
        ${pAvatar(p, 'lg')}<b>${esc(p.name)}</b><span class="g-tag ${p.id === d.lastId ? 'on' : ''}">${songsTxt(p.songs)}</span><small class="muted">${gate.manage ? 'Editar' : sub(p)}</small></button>`).join('')}
      ${d.profiles.length < 12 && !gate.manage ? `<button class="g-card add" data-g="new"><span class="g-av lg add" aria-hidden="true">+</span><b>Añadir perfil</b><small class="muted">${d.google ? 'Con o sin Google' : 'Con PIN opcional'}</small></button>` : ''}
    </div>
    <div class="g-actions">
      ${d.profiles.length ? `<button class="btn outline" data-g="manage">${gate.manage ? 'Listo' : 'Administrar perfiles'}</button>` : ''}
      ${gate.manage ? '' : `<button class="g-link" data-g="guest">Entrar como invitado →</button>`}
    </div>
  </main><footer class="g-note muted">Tus canciones nunca salen de este ${document.documentElement.classList.contains('on-phone') ? 'teléfono' : 'PC'}. Google solo se usa para el nombre y la foto del perfil y, si lo permites, para leer tus suscripciones de YouTube.</footer>`;
}

// PIN de 4 a 8 cifras con teclado en pantalla (y el del equipo)
function gatePin() {
  const p = byId(gate.sel); if (!p) return gateAll(account.data);
  const len = p.pinLen || 4, dots = Array.from({ length: len }, (_, i) => i).map(i => `<i class="${i < gate.pin.length ? 'on' : ''}"></i>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  return gTop(`<button class="g-chip btn-like" data-g="back">← Volver</button>`) + `<main class="g-pin">
    ${pAvatar(p, 'lg')}<h1>Hola, ${esc(p.name)}</h1>
    <p class="${gate.error ? 'g-err' : 'muted'}" role="status">${esc(gate.error || 'Escribe tu PIN de ' + len + ' cifras')}</p>
    <div class="g-dots" aria-hidden="true">${dots}</div>
    <div class="g-keys">${keys.map(k => k === '' ? '<span></span>' : `<button data-g="key" data-k="${k}" ${k === 'del' ? 'aria-label="Borrar"' : ''}>${k === 'del' ? '⌫' : k}</button>`).join('')}</div>
  </main>`;
}

// Crear o editar un perfil
function gateForm() {
  const f = gate.form, editing = !!f.id;
  return gTop(`<button class="g-chip btn-like" data-g="back">← Volver</button>`) + `<main class="g-form">
    <div class="g-photo">
      <button type="button" class="g-pick" data-g="photo" aria-label="${formPic(f) ? 'Cambiar la foto' : 'Subir una foto'}">${pAvatar({ name: f.name || '?', color: f.color, picture: formPic(f) }, 'lg')}<span class="g-cam" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span></button>
      <input type="file" id="gFile" accept="image/*" hidden>
      <div class="g-photo-acts"><button type="button" class="g-link" data-g="photo">${formPic(f) ? 'Cambiar foto' : 'Subir foto'}</button>${f.photo || (f.photo === undefined && f.hasPhoto) ? '<button type="button" class="g-link" data-g="nophoto">Quitar foto</button>' : ''}</div>
    </div>
    <h1>${editing ? 'Editar perfil' : 'Nuevo perfil'}</h1>
    <form id="gForm" novalidate>
      <label class="g-field"><span>Nombre</span><input id="gName" maxlength="24" autocomplete="off" value="${esc(f.name)}" autofocus></label>
      <div class="g-field"><span>Color</span><div class="g-colors">${Object.keys(PCOLORS).map(c => `<button type="button" data-g="color" data-c="${c}" class="${f.color === c ? 'on' : ''}" style="background:${pGrad({ color: c })}" aria-label="Color ${c}" aria-pressed="${f.color === c}"></button>`).join('')}</div></div>
      <label class="switch"><input type="checkbox" id="gPinOn" ${f.pinOn ? 'checked' : ''}><span>Proteger con un PIN (de 4 a 8 cifras)</span></label>
      <label class="g-field" ${f.pinOn ? '' : 'hidden'}><span>${editing && f.hadPin ? 'PIN nuevo (déjalo vacío para no cambiarlo)' : 'PIN'}</span><input id="gPin" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" value=""></label>
      <p class="muted small g-hint" ${f.pinOn ? '' : 'hidden'}>Si vas a abrir Tonea por Internet, usa 6 cifras o más, y que no sea una fecha ni 123456.</p>
      ${!editing && !account.data.profiles.length ? `<p class="muted small">Las ${songsTxt(account.data.guestSongs)} que ya tienes pasan a este perfil.</p>` : ''}
      <p class="g-err" role="status">${esc(gate.error)}</p>
      <div class="g-row"><button class="btn primary" type="submit">${editing ? 'Guardar' : 'Crear perfil'}</button>
        ${editing ? '<button class="btn outline danger" type="button" data-g="delete">Borrar perfil</button>' : ''}</div>
      ${editing ? '<p class="muted small">Al borrar un perfil sus canciones se quedan en el disco.</p>' : ''}
    </form>
  </main>`;
}

/* ---- acciones ---- */
function pick(id, then) {
  const p = byId(id); if (!p) return;
  gate.sel = id; gate.pin = ''; gate.error = ''; gate.pinFor = then;
  if (p.locked) { gate.prev = gate.mode; gate.mode = 'pin'; return renderGate(); }
  then('');
}
async function login(id, pin, resume) {
  try {
    const p = await api('/api/profiles/' + id + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
    try { sessionStorage.removeItem('tonea.guest'); } catch { /* sin almacenamiento */ }
    await enterProfile(p, resume);
  } catch (e) { if (gate.mode !== 'pin') return toast(e.message); gate.pin = ''; gate.error = e.message; renderGate(); }
}
// Vuelve a la pantalla anterior; «close» es que se llegó desde el panel de la cuenta.
function goBack() {
  const to = gate.prev && gate.prev !== gate.mode ? gate.prev : 'all';
  if (to === 'close') return closeGate();
  gate.mode = to; gate.error = ''; renderGate();
}
function fromSheet() { $('#gate').hidden = false; document.body.classList.add('gated'); gate.mode = 'close'; gate.error = ''; }
async function enterProfile(p, resume) {
  closeGate(); toast('Hola, ' + p.name);
  await loadAccount(false);
  state.files = []; await loadFiles(); loadJobs();
  if (feedKey === 'trend') runFeed('trend');   // «para ti» cambia con el perfil
  if (resume && p.last) {
    const f = state.files.find(x => x.name === p.last.file);
    if (f) player.playList([f], 0, p.last.pos);
  }
}
async function asGuest() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ya cerrada */ }
  try { sessionStorage.setItem('tonea.guest', '1'); } catch { /* sin almacenamiento */ }
  if (!account.data.profiles.length) store.set('noGate', true);
  closeGate(); await loadAccount(false); state.files = []; await loadFiles(); loadJobs();
  if (feedKey === 'trend') runFeed('trend');
}
async function switchProfile() {
  openSheet('account', false);
  if (window.player && player.current) player.pause();
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ya cerrada */ }
  try { sessionStorage.removeItem('tonea.guest'); } catch { /* sin almacenamiento */ }
  await loadAccount(false); state.files = []; loadFiles(); loadJobs();
  openGate('all');
}
// Foto que se ve en el formulario: la recién elegida, ninguna si se quitó, o la que ya tenía el perfil.
const formPic = f => (f.photo === null ? '' : f.photo || f.picture || '');
// Guarda lo escrito antes de volver a pintar el formulario.
function syncForm() { const n = $('#gName'), c = $('#gPinOn'); if (n) gate.form.name = n.value; if (c) gate.form.pinOn = c.checked; }
// Recorta la imagen al centro en cuadrado y la reduce a 256 px (JPEG), para que pese poco.
function readPhoto(file) {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
      c.width = c.height = 256;
      c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('No se pudo abrir esa imagen.')); };
    img.src = url;
  });
}
function editForm(p, pin) {
  gate.form = p ? { id: p.id, name: p.name, color: p.color, pinOn: p.locked, hadPin: p.locked, pin, picture: p.picture, hasPhoto: (p.picture || '').startsWith('/api/profiles/') } : { name: '', color: Object.keys(PCOLORS)[account.data.profiles.length % 6], pinOn: false };
  gate.prev = gate.mode === 'pin' ? gate.prev : gate.mode; gate.mode = 'form'; gate.error = ''; renderGate();
}
async function submitForm() {
  const f = gate.form, name = $('#gName').value.trim(), pinOn = $('#gPinOn').checked, pin = $('#gPin').value.trim();
  if (!name) { gate.error = 'Escribe un nombre.'; return renderGate(); }
  if (pinOn && !(f.hadPin && !pin) && !/^\d{4,8}$/.test(pin)) { gate.error = 'El PIN debe tener de 4 a 8 cifras.'; f.name = name; f.pinOn = true; return renderGate(); }
  const body = { name, color: f.color };
  if (f.photo !== undefined) body.photo = f.photo;
  if (!pinOn) body.newPin = f.hadPin || !f.id ? null : undefined;
  else if (pin) body.newPin = pin;
  try {
    if (!f.id) { const p = await api('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return enterProfile(p); }
    await api('/api/profiles/' + f.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, pin: f.pin }) });
    toast('Perfil guardado'); await loadAccount(false);
    if (gate.prev === 'close') closeGate(); else { gate.mode = 'all'; gate.manage = false; renderGate(); }
  } catch (e) { gate.error = e.message; f.name = name; renderGate(); }
}
async function deleteProfile() {
  const f = gate.form;
  if (!(await uiConfirm({ title: 'Borrar el perfil «' + f.name + '»', text: 'Se borran su nombre, su foto y su PIN. Sus canciones se quedan en el disco.', ok: 'Borrar perfil', danger: true }))) return;
  try {
    await api('/api/profiles/' + f.id, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: f.pin }) });
    toast('Perfil borrado'); await loadAccount(false); state.files = []; loadFiles(); loadJobs();
    gate.mode = 'all'; gate.manage = false; renderGate();
  } catch (e) { gate.error = e.message; renderGate(); }
}
function pinKey(k) {
  if (k === 'del') { gate.pin = gate.pin.slice(0, -1); gate.error = ''; return renderGate(); }
  const len = (byId(gate.sel) || {}).pinLen || 4;
  if (gate.pin.length >= len) return;
  gate.pin += k; gate.error = '';
  renderGate();
  if (gate.pin.length === len) gate.pinFor(gate.pin);
}

/* ---- cuenta (panel) ---- */
// Tarjeta de perfil de la barra superior: inicial o foto, nombre y cuántas canciones hay en la biblioteca.
function paintAccountButton() {
  const b = $('#btnAccount'), u = account.user, songs = state.files.length ? state.files.filter(f => f.kind === 'audio').length : u ? u.songs : 0;
  b.classList.toggle('has-user', !!u);
  const p = u || { name: 'Invitado', color: 'blue' };
  b.innerHTML = `<span class="me-av" style="background:${pGrad(p)}">${pInitial(p)}${u && u.picture ? `<img src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>
    <span class="me-txt"><b>${esc(p.name)}</b><small>${songsTxt(songs)}</small></span>`;
  b.setAttribute('aria-label', u ? 'Perfil de ' + u.name : 'Invitado: elegir perfil');
}
function renderAccount() {
  const u = account.user, el = $('#accountBody'), d = account.data || { google: false };
  if (!u) {
    el.innerHTML = `<div class="acct"><p class="muted">Estás como invitado: lo que descargues va a la biblioteca de invitado de este equipo.</p>
      <button class="btn primary" data-g="switch">${d.profiles && d.profiles.length ? 'Elegir perfil' : 'Crear mi perfil'}</button></div>`;
    return;
  }
  const l = account.link;
  let g;
  if (u.google) g = `<div class="acct-g">${G_LOGO}<span>Vinculado con <b>${esc(u.email || 'Google')}</b></span><button class="btn outline" data-g="unlink">Desvincular</button></div>` +
    (u.youtube ? '<p class="muted small">«Tendencias para ti» usa tus suscripciones de YouTube (solo lectura).</p>'
      : '<p class="muted small">Para que «Tendencias para ti» use tus suscripciones de YouTube, vuelve a vincular y acepta el permiso de YouTube (solo lectura).</p><button class="btn outline" data-g="link">Dar permiso de YouTube</button>');
  else if (l && l.code) g = `<div class="acct-code"><p>En cualquier dispositivo abre <a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.url.replace(/^https?:\/\/(www\.)?/, ''))}</a> y escribe este código:</p>
      <div class="code">${esc(l.code)}</div><p class="muted small"><span class="spin"></span>Esperando a Google…</p><div class="g-row"><button class="btn outline" data-g="copy-code">Copiar código</button><button class="btn outline" data-g="cancel-link">Cancelar</button></div></div>`;
  else if (d.google) g = `<button class="gbtn" data-g="link">${G_LOGO}Vincular con Google</button><p class="muted small">Para tu nombre, tu foto y, si lo aceptas, tus suscripciones de YouTube (solo lectura), con las que se arman tus «Tendencias para ti». Funciona también desde el teléfono: te damos un código para escribir en google.com/device.</p>`;
  else g = `<div class="warn">Para vincular Google, crea en Google Cloud un <b>ID de cliente OAuth</b> de tipo <b>TV y dispositivos de entrada limitada</b> y pon <code>GOOGLE_CLIENT_ID</code> y <code>GOOGLE_CLIENT_SECRET</code> en <code>.env</code>. Los pasos están en el README.</div>`;
  el.innerHTML = `<div class="acct">
    <div class="acct-card">${pAvatar(u, 'md')}<span><div class="t">${esc(u.name)}</div><div class="m">${songsTxt(state.files.filter(f => f.kind === 'audio').length)}${u.locked ? ' · con PIN' : ''}</div></span></div>
    <div class="g-row"><button class="btn outline" data-g="switch">Cambiar de perfil</button><button class="btn outline" data-g="edit-me">Editar perfil</button></div>
    <span class="label">Google</span>${g}${ytmAccount(u)}</div>`;
}
// YouTube Music (tus recomendaciones y tu biblioteca en Música): la sesión se inicia desde la app del teléfono o la
// de escritorio; en el navegador se dice dónde hacerlo.
function ytmAccount(u) {
  if (u.ytm) return `<span class="label">YouTube Music</span><div class="acct-g"><span>Sesión iniciada: tus recomendaciones y tu biblioteca aparecen en <b>Música</b>.</span><button class="btn outline" data-g="ytm-logout">Cerrar sesión</button></div>`;
  if (typeof canYtmLogin === 'function' && canYtmLogin()) return `<span class="label">YouTube Music</span><p class="muted small">Inicia sesión para ver en Música tus mixes, tus selecciones y tu biblioteca de YouTube Music (canciones que te gustan y tus listas).</p><button class="btn outline" data-g="ytm-login">Iniciar sesión en YouTube Music</button>`;
  return `<span class="label">YouTube Music</span><p class="muted small">Para conectar tu cuenta de YouTube Music, abre este perfil en la app de Tonea del PC o del teléfono.</p>`;
}
async function linkGoogle() {
  try {
    account.link = await api('/api/profiles/me/google', { method: 'POST' });
    renderAccount();
    const h = account.link.handle;
    const timer = setInterval(async () => {
      if (!account.link || account.link.handle !== h) return clearInterval(timer);
      try {
        const r = await api('/api/profiles/me/google/' + h);
        if (r.status === 'waiting') return;
        clearInterval(timer); account.link = null;
        if (r.status === 'done') { toast('Google vinculado'); await loadAccount(false); } else toast(r.error);
        renderAccount();
      } catch { clearInterval(timer); account.link = null; renderAccount(); }
    }, 3000);
  } catch (e) { toast(e.message); }
}

// Lo que va sonando se guarda en el perfil cada 15 s y al pausar, para «Seguir escuchando».
let lastReport = 0;
window.onPlayProgress = (f, pos, duration, force) => {
  if (!account.user || !f || (!force && Date.now() - lastReport < 15000)) return;
  lastReport = Date.now();
  fetch('/api/profiles/me/last', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file: f.name, title: f.title || cleanName(f.name), artist: f.artist || '', pos, duration }) }).catch(() => {});
};

function initProfiles() {
  $('#gate').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    const g = b.dataset.g, id = b.dataset.id;
    if (g === 'pick') return pick(id, pin => login(id, pin));
    if (g === 'resume') return pick(id, pin => login(id, pin, true));
    if (g === 'all') return openGate('all');
    if (g === 'entry') return openGate('entry');
    if (g === 'guest') return asGuest();
    if (g === 'new') return editForm(null);
    if (g === 'manage') { gate.manage = !gate.manage; return renderGate(); }
    if (g === 'edit') { const p = byId(id); return p.locked ? pick(id, pin => editForm(p, pin)) : editForm(p); }
    if (g === 'back') return goBack();
    if (g === 'key') return pinKey(b.dataset.k);
    if (g === 'color') { syncForm(); gate.form.color = b.dataset.c; return renderGate(); }
    if (g === 'photo') return $('#gFile').click();
    if (g === 'nophoto') { syncForm(); gate.form.photo = gate.form.hasPhoto ? null : undefined; return renderGate(); }
    if (g === 'delete') return deleteProfile();
  });
  $('#gate').addEventListener('change', async e => {
    if (e.target.id === 'gPinOn') { syncForm(); return renderGate(); }
    if (e.target.id === 'gFile' && e.target.files[0]) {
      const file = e.target.files[0];
      syncForm();
      if (!file.type.startsWith('image/')) { gate.error = 'Elige una imagen (JPG, PNG, WebP…).'; return renderGate(); }
      try { gate.form.photo = await readPhoto(file); gate.error = ''; } catch (err) { gate.error = err.message; }
      renderGate();
    }
  });
  $('#gate').addEventListener('input', e => { if (e.target.id === 'gName') { const av = $('#gate .g-form .g-face'); if (av) av.firstChild.textContent = (e.target.value.trim().charAt(0) || '?').toUpperCase(); } });
  $('#gate').addEventListener('submit', e => { e.preventDefault(); submitForm(); });
  document.addEventListener('keydown', e => {
    if ($('#gate').hidden || gate.mode !== 'pin') return;
    if (/^\d$/.test(e.key)) pinKey(e.key);
    else if (e.key === 'Backspace') pinKey('del');
    else if (e.key === 'Escape') goBack();
  });
  $('#accountBody').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    const g = b.dataset.g;
    if (g === 'switch') return switchProfile();
    if (g === 'link') return linkGoogle();
    if (g === 'cancel-link') { account.link = null; return renderAccount(); }
    if (g === 'ytm-login') return window.toneaYtmLogin && window.toneaYtmLogin();
    if (g === 'ytm-logout') {
      if (window.tonea && window.tonea.ytm) window.tonea.ytm.logout();
      api('/api/profiles/me/ytm', { method: 'DELETE' }).then(() => { toast('Sesión de YouTube Music cerrada'); return loadAccount(false); })
        .then(() => { renderAccount(); if (typeof feedKey !== 'undefined' && feedKey === 'music') loadMusicHome(); }).catch(e => toast(e.message));
      return;
    }
    if (g === 'copy-code') {
      if (account.link) copyText(account.link.code).then(ok => toast(ok ? 'Código copiado: pégalo en Google' : 'No se pudo copiar el código'));
      return;
    }
    if (g === 'edit-me' || g === 'unlink') {
      const u = account.user;
      openSheet('account', false);
      if (g === 'unlink') {
        const go = pin => api('/api/profiles/' + u.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, google: false }) })
          .then(() => { closeGate(); toast('Google desvinculado'); return loadAccount(false); }).catch(err => { gate.pin = ''; gate.error = err.message; renderGate(); });
        if (!u.locked) return go('');
        fromSheet();
        return pick(u.id, go);
      }
      fromSheet();
      return u.locked ? pick(u.id, pin => editForm(u, pin)) : editForm(u);
    }
  });
}
