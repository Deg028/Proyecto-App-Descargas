'use strict';
/* ============ utilidades ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// Dentro de la app del teléfono (Tonea del PC en la app Expo/APK): la app ya reserva el sitio de las barras del sistema.
if (window.ReactNativeWebView) document.documentElement.classList.add('in-app');
// En el teléfono, Inicio es solo el logo y la búsqueda (ver «Inicio minimalista» más abajo).
const heroMode = document.documentElement.classList.contains('on-phone') || matchMedia('(max-width: 760px)').matches;
const store = {
  get(k, d) { try { const v = localStorage.getItem('tonea.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tonea.' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isUrl = s => /^https?:\/\/\S+$/i.test(String(s).trim());
const fmtDur = s => { s = Math.round(s || 0); if (!s) return ''; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const fmtSize = b => !b ? '' : b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const fmtCount = n => new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
const fmtDate = d => /^\d{8}$/.test(d || '') ? new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6)).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const cleanName = n => n.replace(/\.[^.]+$/, '').replace(/\s\[[\w-]{6,}\](\s\([^)]*\))?$/, '$1');
// id de YouTube de un enlace (para verlo con el reproductor propio)
const ytId = u => (/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(u || '') || [])[1] || '';
let toastTimer;
// Logo de Tonea con los colores del tema (rojo Ancona y amarillo Van Gogh): en los avisos y en el aviso breve.
const TLOGO = '<svg class="tlogo" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112"/><circle cx="256" cy="256" r="150"/><path d="M256 170v140m-52-52 52 52 52-52"/></svg>';
function toast(msg) { const t = $('#toast'); t.innerHTML = TLOGO + '<span></span>'; t.lastChild.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600); }

async function api(path, opts) {
  const res = await fetch(path, opts);
  let data = null; try { data = await res.json(); } catch { /* sin cuerpo */ }
  if (!res.ok) throw new Error((data && data.error) || 'Algo salió mal. Inténtalo de nuevo.');
  return data;
}

/* ============ iconos ============ */
const ICONS = {
  cc: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 10.2a2.2 2.2 0 1 0 0 3.6M17 10.2a2.2 2.2 0 1 0 0 3.6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  tv: '<rect x="2" y="5" width="20" height="13" rx="2"/><path d="M8 21h8M12 18v3"/>',
  cinema: '<path d="M12 3l1.8 4.9L19 9.5l-4.1 3.3L16.3 18 12 15.2 7.7 18l1.4-5.2L5 9.5l5.2-1.6z"/>',
  chat2: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.2-1.7-.4-1 .3-2.3 1.6-2.3H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  clipboard: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  library: '<rect x="3.5" y="4" width="4" height="16" rx="1"/><rect x="9.5" y="4" width="4" height="16" rx="1"/><path d="M15.6 5.3l3.4-.9 2.6 15-3.4.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-2 5-5 1 2-5z"/>',
  stack: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M6 5h12M8 2h8M10 11.5v6l5-3z"/>',
  playlist: '<rect x="7" y="3" width="14" height="14" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12M12 7v6l4-3z"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3"/>',
  flame: '<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 0 2 1 3 2 3 0-3-1-5.5.5-8z"/>',
  gamepad: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".8" fill="currentColor"/><circle cx="17.5" cy="13.5" r=".8" fill="currentColor"/>',
  news: '<rect x="4" y="3" width="13" height="18" rx="1.5"/><path d="M17 8h3v11a2 2 0 0 1-2 2M7.5 7h6M7.5 11h6M7.5 15h6"/>',
  hanger: '<path d="M10 6a2 2 0 1 1 3 1.7c-.6.4-1 .9-1 1.6v.7M12 10l9 6.5a1 1 0 0 1-.6 1.8H3.6a1 1 0 0 1-.6-1.8z"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5M22 9v5"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 2.5 3 10.3 0 12.8M18.4 5.6c-3 2.5-3 10.3 0 12.8"/>',
  thumb: '<path d="M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2.8 2.1L13 10h5.6a2 2 0 0 1 2 2.4l-1.4 6A2 2 0 0 1 17.2 20H7"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  chat: '<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4A8 8 0 1 1 20 11.5z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  forward: '<path d="M9 6l6 6-6 6"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3.5"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shuffle: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  prev: '<path d="M19 20L9 12l10-8z" fill="currentColor"/><path d="M5 19V5"/>',
  next: '<path d="M5 4l10 8-10 8z" fill="currentColor"/><path d="M19 5v14"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  repeat1: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/><path d="M11 10h1v5"/>',
  lyrics: '<path d="M4 6h16M4 10h10M4 14h16M4 18h8"/>',
  queue: '<path d="M3 6h13M3 12h13M3 18h8"/><path d="M17 15v6l4-3z" fill="currentColor"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/>',
  checks: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M8 12.2l2.8 2.8 5.2-6"/>',
  rew10: '<path d="M12 4.5a7.5 7.5 0 1 1-7.3 9.3"/><path d="M4.5 4.5v4.8h4.8"/><text x="12.6" y="15.6" font-size="6.6" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui,sans-serif">10</text>',
  fwd10: '<path d="M12 4.5a7.5 7.5 0 1 0 7.3 9.3"/><path d="M19.5 4.5v4.8h-4.8"/><text x="11.4" y="15.6" font-size="6.6" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui,sans-serif">10</text>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  more: '<circle cx="12" cy="5.5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="18.5" r="1.4" fill="currentColor"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  shorts: '<rect x="6" y="2.5" width="12" height="19" rx="4"/><path d="M10.5 9.3v5.4l4.3-2.7z"/>',
  mini: '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="11" y="12" width="7" height="5" rx="1" fill="currentColor"/>',
  grip: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
  fill: '<path d="M17 17L7 7M7 15V7h8"/>',
  maximize: '<path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6"/>',
  // Menú principal y Tendencias: los iconos del diseño, a dos tonos (trazo grueso y relleno suave, clases .tint y .solid)
  nhome: '<path d="M4.5 10.2 12 4l7.5 6.2V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19z" stroke-width="2.2"/><path d="M10 20.5v-3.8a2 2 0 0 1 4 0v3.8" stroke-width="2.2"/>',
  nexplore: '<path class="solid" fill-rule="evenodd" d="M10.5 3.5a7 7 0 1 1 0 14a7 7 0 1 1 0-14zM9 7.6v5.8l4.8-2.9z"/><path d="M15.6 15.6l4.9 4.9" stroke-width="2.6"/>',
  ndown: '<circle class="tint" cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="8.5" stroke-width="2.2"/><path d="M12 7.5v8.2M8.4 12.3l3.6 3.6 3.6-3.6" stroke-width="2.4"/>',
  nlib: '<path class="solid" fill-rule="evenodd" d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2.2h8.7A1.5 1.5 0 0 1 21 8.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM11.8 9.6h3.4v2h-1.6v4a2.1 2.1 0 1 1-1.8-2.08z"/>',
  nhist: '<circle class="tint" cx="12.5" cy="12" r="7.5"/><path d="M5 12a7.5 7.5 0 1 0 2.2-5.3L4.8 9.1" stroke-width="2.2"/><path d="M4.8 4.6v4.5h4.5" stroke-width="2.2"/><path d="M12.5 8v4.5l3 2.2" stroke-width="2.2"/>',
  trend: '<circle class="tint" cx="10.5" cy="10.5" r="6.8"/><circle cx="10.5" cy="10.5" r="6.8" stroke-width="2.2"/><path d="M8 13.2v-2.4M10.5 13.2V7.6M13 13.2V9.4" stroke-width="2" stroke-linecap="butt"/><path d="M15.4 15.4l5.1 5.1" stroke-width="2.6"/>'
};
function paintIcons(root = document) {
  $$('i[data-icon]', root).forEach(el => {
    if (el.dataset.done) return;
    el.innerHTML = '<svg class="duo" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[el.dataset.icon] || '') + '</svg>';
    el.dataset.done = '1';
  });
}
const ic = n => '<i data-icon="' + n + '"></i>';

/* ============ temas ============ */
// Paleta: rojo Ancona #550108, amarillo Van Gogh #F5B70A y negro carbón #312520, en un tema oscuro y uno claro.
const THEMES = [
  { id: 'brasa', name: 'Brasa', desc: 'Carbón oscuro con amarillo y rojo Ancona', c: ['#16100D', '#312520', '#F5B70A'] },
  { id: 'lino', name: 'Lino', desc: 'Claro y cálido con rojo Ancona', c: ['#FFF9F0', '#F5EBDD', '#550108'] }
];

// La paleta nueva estrena «Brasa» una sola vez (los temas anteriores ya no existen); después se respeta lo que elijas.
if (!store.get('look4', false)) { store.set('theme', 'brasa'); store.set('accent', null); store.set('look4', true); store.set('look3', true); }
const theme = { id: store.get('theme', 'brasa') };
function applyTheme() {
  const root = document.documentElement;
  if (!THEMES.some(t => t.id === theme.id)) theme.id = 'brasa';
  root.dataset.theme = theme.id;
  const meta = $('meta[name="theme-color"]'); if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  store.set('theme', theme.id);
}
function renderThemeSheet() {
  $('#themeList').innerHTML = THEMES.map(t => `
    <button class="theme ${t.id === theme.id ? 'on' : ''}" data-theme="${t.id}" aria-pressed="${t.id === theme.id}">
      <span class="dots">${t.c.map(c => `<span style="background:${c}"></span>`).join('')}</span>
      <span class="txt"><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span>
      ${t.id === theme.id ? '<span class="ck">' + ic('check') + '</span>' : ''}
    </button>`).join('');
  paintIcons($('#sheetTheme'));
}
const SHEETS = { theme: ['#sheetTheme', '#btnCloseTheme', '#btnTheme'], account: ['#sheetAccount', '#btnCloseAccount', '#btnAccount'], share: ['#sheetShare', '#btnCloseShare', '#btnShare'], grab: ['#sheetGrab', '#btnCloseGrab', '#inpSearch'], settings: ['#sheetSettings', '#btnCloseSettings', '#btnTheme'], actions: ['#sheetActions', '#btnCloseActions', '#btnTheme'] };
function openSheet(which, open) {
  for (const k of Object.keys(SHEETS)) $(SHEETS[k][0]).hidden = !(open && k === which);
  $('#overlay').hidden = !open;
  if (open) { if (which === 'theme') renderThemeSheet(); else if (which === 'share') renderShare(); else if (which === 'grab') renderGrab(); else if (which === 'settings') renderSettings(); else if (which === 'actions') { /* ya pintado */ } else { renderAccount(); loadPhone(); } $(SHEETS[which][1]).focus(); }
  else $(SHEETS[which || 'theme'][2]).focus();
}
const closeSheets = () => { const k = Object.keys(SHEETS).find(k => !$(SHEETS[k][0]).hidden); if (k) openSheet(k, false); };
/* ============ avisos de Tonea ============ */
// Sustituyen a confirm()/alert() del sistema (el cuadro gris de Windows): llevan el logo, la letra y los colores del
// tema. Devuelven una promesa: true si se acepta. En lo que no se puede deshacer, el foco empieza en «Cancelar».
let dlgDone = null;
function uiDialog({ title, text = '', ok = 'Aceptar', cancel = 'Cancelar', danger = false, icon = danger ? 'trash' : 'info' }) {
  if (dlgDone) dlgDone(false);
  const back = document.activeElement;
  $('#dlgTitle').textContent = title;
  $('#dlgText').textContent = text; $('#dlgText').hidden = !text;
  $('#dlgIc').innerHTML = ic(icon); paintIcons($('#dlgIc'));
  $('#dlgOk').textContent = ok; $('#dlgOk').classList.toggle('danger-fill', danger);
  $('#dlgNo').textContent = cancel || ''; $('#dlgNo').hidden = !cancel;
  $('#dlg').classList.toggle('is-danger', danger);
  $('#dlgScrim').hidden = false;
  (danger && cancel ? $('#dlgNo') : $('#dlgOk')).focus();
  return new Promise(res => {
    dlgDone = v => { dlgDone = null; $('#dlgScrim').hidden = true; if (back && back.isConnected && back.focus) back.focus(); res(v); };
  });
}
const uiConfirm = o => uiDialog(o);
const uiAlert = o => uiDialog({ cancel: null, ...o });
$('#dlgOk').addEventListener('click', () => dlgDone && dlgDone(true));
$('#dlgNo').addEventListener('click', () => dlgDone && dlgDone(false));
$('#dlgScrim').addEventListener('click', e => { if (e.target === e.currentTarget && dlgDone) dlgDone(false); });
$('#dlgScrim').addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (dlgDone) dlgDone(false); }
  else if (e.key === 'Tab') {   // el foco no se sale del aviso
    const b = $$('.tdlg-btns .btn:not([hidden])'), i = b.indexOf(document.activeElement);
    e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
  }
});

/* ============ compartir ============ */
// 1) Dentro de la app del teléfono («Tonea del PC»): la app abre el menú de compartir de Android/iOS.
// 2) Navegador con menú de compartir propio (Chrome/Safari del móvil con HTTPS, Tonea instalada como app): ese menú,
//    con todas las apps del teléfono (y Tonea entre ellas si está instalada).
// 3) Si no hay ninguno (PC, o el móvil abriendo Tonea por http en la Wi-Fi): el panel de Tonea con las apps más usadas.
let shareCur = null;
const isTouch = matchMedia('(pointer: coarse)').matches;
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  // por http en la red local el navegador no deja usar el portapapeles moderno: el método clásico sí funciona
  const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;opacity:0;top:0';
  document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} a.remove(); return ok;
}
async function shareLink(item) {
  const url = item && item.url; if (!url) return;
  const title = item.title || '';
  if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'share', url, title })); return; }
  if (navigator.share && !desktop) {
    try { await navigator.share(title ? { title, url } : { url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }   // cerrado por el usuario; con otro error, el panel de Tonea
  }
  shareCur = { url, title, thumbnail: item.thumbnail || '' };
  openSheet('share', true);
}
const enc = encodeURIComponent;
const BRAND = {
  whatsapp: '<path fill="#fff" d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3zm0 1.6a7.4 7.4 0 1 1-3.8 13.7l-.3-.2-2.7.7.7-2.6-.2-.3A7.4 7.4 0 0 1 12 4.6zM9 7.8c-.2 0-.5 0-.7.3-.3.3-1 1-1 2.3s1 2.7 1.2 2.9c.1.2 2 3.1 4.9 4.3 2.4.9 2.9.8 3.4.7.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4l-.5-.3-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.2 0-.4.1-.5l.4-.4.2-.4v-.4l-.8-1.9c-.2-.5-.4-.5-.6-.5H9z"/>',
  telegram: '<path fill="#fff" d="M20.7 4.3 2.9 11.2c-1.2.5-1.2 1.2-.2 1.5l4.6 1.4 1.7 5.4c.2.6.4.8.8.8s.6-.2.9-.5l2.2-2.1 4.6 3.4c.8.5 1.4.2 1.6-.8l3-14.1c.3-1.2-.5-1.8-1.4-1.4zM8.6 13.7l9.5-6c.4-.3.9-.1.5.3l-7.8 7.1-.3 3.3-1.9-4.7z"/>',
  x: '<path fill="#fff" d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z"/>',
  facebook: '<path fill="#fff" d="M13.5 21v-7.5H16l.4-3h-2.9V8.7c0-.9.3-1.5 1.5-1.5h1.6V4.5a21 21 0 0 0-2.4-.1c-2.3 0-3.9 1.4-3.9 4v2.1H7.8v3h2.5V21h3.2z"/>'
};
const brandIc = k => '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">' + BRAND[k] + '</svg>';
const SHARE_TO = [
  { k: 'copy', name: 'Copiar enlace', cls: 'tonea', icon: () => ic('copy') },
  { k: 'whatsapp', name: 'WhatsApp', cls: 'wa', icon: () => brandIc('whatsapp'), link: (u, t) => 'https://wa.me/?text=' + enc(t ? t + ' ' + u : u) },
  { k: 'telegram', name: 'Telegram', cls: 'tg', icon: () => brandIc('telegram'), link: (u, t) => 'https://t.me/share/url?url=' + enc(u) + (t ? '&text=' + enc(t) : '') },
  { k: 'x', name: 'X', cls: 'xx', icon: () => brandIc('x'), link: (u, t) => 'https://x.com/intent/post?url=' + enc(u) + (t ? '&text=' + enc(t) : '') },
  { k: 'facebook', name: 'Facebook', cls: 'fb', icon: () => brandIc('facebook'), link: u => 'https://www.facebook.com/sharer/sharer.php?u=' + enc(u) },
  { k: 'email', name: 'Correo', cls: 'plain', icon: () => ic('mail'), link: (u, t) => 'mailto:?subject=' + enc(t || 'Mira esto') + '&body=' + enc((t ? t + '\n' : '') + u) },
  { k: 'sms', name: 'Mensaje', cls: 'plain', icon: () => ic('chat'), link: (u, t) => 'sms:?&body=' + enc((t ? t + ' ' : '') + u), touch: true }
];
function renderShare() {
  const c = shareCur; if (!c) return;
  const img = $('#shareThumb'); img.hidden = !c.thumbnail; if (c.thumbnail) img.src = c.thumbnail;
  $('#shareTitle').textContent = c.title || 'Enlace'; $('#shareUrl').textContent = c.url.replace(/^https?:\/\/(www\.)?/, '');
  $('#shareGrid').innerHTML = SHARE_TO.filter(x => !x.touch || isTouch).map(x =>
    `<button type="button" class="share-to" data-share="${x.k}"><span class="sh-ic ${x.cls}">${x.icon()}</span><span>${x.name}</span></button>`).join('');
  paintIcons($('#sheetShare'));
}
$('#shareGrid').addEventListener('click', async e => {
  const b = e.target.closest('[data-share]'); if (!b || !shareCur) return;
  const x = SHARE_TO.find(s => s.k === b.dataset.share), { url, title } = shareCur;
  if (x.k === 'copy') { toast((await copyText(url)) ? 'Enlace copiado' : 'No se pudo copiar el enlace'); return closeSheets(); }
  const link = x.link(url, title);
  if (desktop || /^https:/.test(link)) window.open(link, '_blank', 'noopener');   // la app de escritorio lo abre en el navegador
  else location.href = link;   // correo y mensajes: abren la app del teléfono o del PC
  closeSheets();
});


/* ============ navegación ============ */
let currentView = 'home', booted = false;
// Transiciones entre pantallas (View Transitions del navegador): la barra lateral, la de arriba, la de música y el
// reproductor quedan quietos y solo cambia el contenido. Entrar a un video, álbum o artista desliza desde la derecha
// (y la miniatura tocada crece hasta el reproductor); volver, al revés; cambiar de sección, un fundido corto.
const DETAIL = ['watch', 'album', 'artist'];
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
let lastThumb = null;   // la miniatura que se acaba de tocar (para que crezca hasta el reproductor)
document.addEventListener('click', e => {
  const card = e.target.closest && e.target.closest('[data-watch], .rel-item, .shelf-item, .vcard, .scard');
  const img = card && (card.querySelector('img') || (card.closest('.vcard, .scard') || card).querySelector('img'));
  lastThumb = img ? { el: img, at: Date.now() } : null;
}, true);
function viewTransition(fn, kind) {
  if (!document.startViewTransition || calmMotion.matches || document.hidden) return fn();
  const html = document.documentElement;
  const thumb = kind === 'open' && lastThumb && Date.now() - lastThumb.at < 1500 && lastThumb.el.isConnected && lastThumb.el.getBoundingClientRect().width > 0 ? lastThumb.el : null;
  lastThumb = null;
  if (thumb) thumb.style.viewTransitionName = 'player';
  html.dataset.vt = kind;
  try {
    const t = document.startViewTransition(() => { if (thumb) thumb.style.viewTransitionName = ''; fn(); });
    t.finished.finally(() => { if (html.dataset.vt === kind) delete html.dataset.vt; if (thumb) thumb.style.viewTransitionName = ''; });
  } catch { if (thumb) thumb.style.viewTransitionName = ''; fn(); }
}
function show(view) {
  const prev = currentView;
  if (view === 'watch' && currentView !== 'watch') state.from = currentView;
  if (['album', 'artist'].includes(view) && currentView !== view) state.back = currentView;
  currentView = view;
  const kind = DETAIL.includes(view) && !DETAIL.includes(prev) ? 'open' : DETAIL.includes(prev) && !DETAIL.includes(view) ? 'back' : 'tab';
  if (booted && prev !== view) viewTransition(() => showNow(view, prev), kind); else showNow(view, prev);
}
function showNow(view, prev) {
  document.body.classList.toggle('at-home', view === 'home');
  document.body.classList.toggle('at-watch', view === 'watch');
  if (view !== 'watch') openDl(false);
  if (view === 'explore') exploreResults(false);
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  if (view === 'watch') exitPip();
  else if (prev === 'watch') { if (wMode !== 'none' && W.playing()) enterPip(); else stopWatch(); }
  closeSuggest();
  // las páginas de video, álbum y artista mantienen marcada la sección desde la que se abrieron
  const base = v => (['watch', 'album', 'artist'].includes(v) ? null : v === 'browser' ? 'explore' : v);
  let tab = base(view) || (view === 'watch' ? base(state.from) : base(state.back)) || $('.rail button.on')?.dataset.view || 'home';
  if (tab === 'history' && phoneUi()) tab = 'library';
  $$('.rail button[data-view]').forEach(b => { const on = b.dataset.view === tab; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  window.scrollTo({ top: 0 });
  if (booted) { const h = $('#view-' + view + ' h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } else $('#main').focus({ preventScroll: true }); }
  // pinta al instante con lo que ya se conoce y actualiza en segundo plano
  if (view === 'downloads') { renderJobs(); loadJobs(); loadSynced(); loadStorage(); }
  if (view === 'library') { renderFiles(); loadFiles(); }
  if (view !== 'library') selMode(false);
  if (view === 'home') renderHeroQuick();
  if (view === 'history') renderHistory();
  if (view === 'browser') fitBrowser();
  if (view === 'home') checkClip();
}
function setWide(on) {
  $('#app').classList.toggle('wide', on); store.set('wide', on);
  $('#btnMenu').setAttribute('aria-expanded', on); $('#btnMenu').setAttribute('aria-label', on ? 'Ocultar los nombres del menú' : 'Mostrar los nombres del menú');
}

const state = { info: null, kind: 'video', vf: 'mp4', vq: 720, af: 'mp3', aq: store.get('def.aq', 192), filter: store.get('libSection', 'audio'), hist: 'history', files: [], jobs: [], from: 'home' };
// definidos pronto: show() los usa al arrancar
const sel = { on: false, names: new Set() };   // selección de varios archivos de la biblioteca
const coarse = matchMedia('(pointer: coarse)').matches;
const phoneUi = () => matchMedia('(max-width: 760px)').matches;
const RN = () => !!window.ReactNativeWebView;

/* ============ tarjetas de video (inicio, búsqueda, historial) ============ */
const lists = { feed: [], search: [], related: [], hist: [] };
// Tarjeta de video al estilo Snaptube: miniatura grande (vistas arriba, duración abajo), la foto del canal,
// título y canal, y a la derecha la descarga rápida del audio.
function cards(name, items) {
  lists[name] = items;
  return items.map((r, i) => `
    <article class="vcard">
      <button class="vthumb" data-watch="${name}:${i}" aria-label="Ver ${esc(r.title)}">
        ${coverImg(r.thumbnail, { vid: r.id && ytId(r.url) ? r.id : ytId(r.url) })}
        ${progBar(r)}${r.duration ? `<span class="vdur">${fmtDur(r.duration)}</span>` : ''}
      </button>
      <div class="vinfo">
        ${chanAv(r.channel, r.channelUrl)}
        <button class="vmeta" data-watch="${name}:${i}" tabindex="-1" aria-hidden="true">
          <span class="t">${esc(r.title)}</span>${metaLines(r)}
        </button>
        ${r.url ? `<button class="vdl" data-dlopt="${name}:${i}" aria-label="Descargar ${esc(r.title)}: video o MP3" title="Descargar video o MP3">${ic('download')}</button><button class="vmore" data-cmenu="${name}:${i}" aria-label="Más opciones de ${esc(r.title)}">${ic('more')}</button>` : ''}
      </div>
    </article>`).join('');
}

/* ============ carátulas con respaldo ============ */
// Si la carátula original no carga (YouTube a veces la niega si se piden muchas seguidas, o ya no existe), se prueba
// la miniatura del video, después la carátula de iTunes con ese título y artista y, si nada, un dibujo de la paleta.
// o: { vid: id del video, title, artist, type: 'song' | 'album' }
function coverImg(src, o = {}) {
  const q = o.title ? new URLSearchParams({ title: o.title, artist: o.artist || '', type: o.type || 'song' }).toString() : '';
  return `<img src="${esc(src || 'data:,')}" alt="" loading="lazy" referrerpolicy="no-referrer" data-cover="1"${o.vid ? ` data-vid="${esc(o.vid)}"` : ''}${q ? ` data-q="${esc(q)}"` : ''}>`;
}
const coverWait = new Map();
const findCover = q => {
  if (!coverWait.has(q)) coverWait.set(q, api('/api/cover?' + q).then(r => r.cover || '').catch(() => { coverWait.delete(q); return ''; }));
  return coverWait.get(q);
};
// Una carátula cuadrada en un recuadro 16:9 se vería recortada: se muestra entera sobre su propia imagen difuminada.
document.addEventListener('load', e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.cover || !img.naturalWidth) return;
  const box = img.parentElement, r = img.naturalWidth / img.naturalHeight;
  const sq = r > 0.8 && r < 1.25 && box && box.clientWidth / Math.max(1, box.clientHeight) > 1.4;
  img.classList.toggle('sq', !!sq);
  if (box) { box.classList.toggle('sqbox', !!sq); box.style.setProperty('--sq', sq ? 'url("' + img.currentSrc.replace(/["\\]/g, '') + '")' : 'none'); }
}, true);
function noArt(img) { const box = img.parentElement; img.remove(); if (box) box.classList.add('noart'); }
document.addEventListener('error', e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.cover) return;
  const tried = img.dataset.tried || '', yt = img.dataset.vid && 'https://i.ytimg.com/vi/' + img.dataset.vid + '/hqdefault.jpg';
  if (yt && !tried.includes('v') && img.src !== yt) { img.dataset.tried = tried + 'v'; img.src = yt; return; }
  if (img.dataset.q && !tried.includes('i')) {
    img.dataset.tried = tried + 'vi';
    findCover(img.dataset.q).then(src => { if (!img.isConnected) return; if (src && img.src !== src) img.src = src; else noArt(img); });
    return;
  }
  noArt(img);
}, true);

/* ============ fotos de los canales y artistas ============ */
// Cada canal muestra su foto original: la del enlace del canal (si se conoce) o, por su nombre, la del canal o artista que se llama igual.
// Mientras llega (o si no hay), se ven sus iniciales. Se guardan 7 días en este equipo; las que no existen, 1 día.
// Si YouTube falló al buscarla (respuesta «retry» o sin conexión) no se guarda nada: se vuelve a pedir la próxima vez.
const PIC_TTL = 7 * 864e5, PIC_MISS_TTL = 864e5;
const pics = store.get('pics2', {}), picWait = new Map();   // «pics2»: descarta la caché anterior, que guardaba fallos pasajeros
let picSave = 0, picBusy = 0;
const picQueue = [];
function picJob(fn) {   // como mucho 3 peticiones a la vez
  return new Promise(ok => { picQueue.push(() => fn().then(ok, () => ok({ src: '', retry: true }))); pumpPics(); });
}
function pumpPics() {
  while (picBusy < 3 && picQueue.length) { picBusy++; picQueue.shift()().finally(() => { picBusy--; pumpPics(); }); }
}
function channelPic(name, url) {
  // «Canal and 2 more» (colaboraciones): la foto es la del primer canal
  name = String(name || '').replace(/\s+(and|y)\s+\d+\s+(more|más)$/i, '').trim(); url = /youtube\.com\//.test(url || '') ? url : '';
  const key = (url || name).toLowerCase();
  if (!key) return Promise.resolve('');
  const hit = pics[key];
  if (hit && Date.now() - hit.at < (hit.src ? PIC_TTL : PIC_MISS_TTL)) return Promise.resolve(hit.src);
  if (picWait.has(key)) return picWait.get(key);
  const p = picJob(async () => {
    let r = url ? await api('/api/avatar?url=' + encodeURIComponent(url)) : { avatar: '' }, retry = !!r.retry;
    if (!r.avatar && name) { r = await api('/api/channel-photo?name=' + encodeURIComponent(name)); retry = retry || !!r.retry; }
    return { src: r.avatar || '', retry: retry && !r.avatar };
  }).then(({ src, retry }) => {
    picWait.delete(key);
    if (retry) return src;
    pics[key] = { src, at: Date.now() };
    clearTimeout(picSave);
    picSave = setTimeout(() => {   // guarda las 400 más recientes
      const keep = Object.entries(pics).sort((a, b) => b[1].at - a[1].at).slice(0, 400);
      store.set('pics2', Object.fromEntries(keep));
    }, 800);
    return src;
  });
  picWait.set(key, p);
  return p;
}
// Avatar redondo de un canal: iniciales al momento y la foto encima en cuanto llega.
const chanAv = (name, url, cls) => `<span class="chav ${cls || ''}" style="${avStyle(name)}" data-pic="${esc(name || '')}" data-pic-url="${esc(url || '')}" aria-hidden="true">${esc(initials(name))}</span>`;
function hydratePics(root = document) {
  $$('[data-pic]:not([data-pic-done])', root).forEach(el => {
    el.dataset.picDone = '1';
    if (el.querySelector('img') || !(el.dataset.pic || el.dataset.picUrl)) return;
    channelPic(el.dataset.pic, el.dataset.picUrl).then(src => { if (src && !el.querySelector('img')) el.insertAdjacentHTML('beforeend', avatarImg(src, '')); });
  });
}
// cualquier avatar que se pinte en la página pide su foto sola
let picFrame = 0;
new MutationObserver(() => { if (!picFrame) picFrame = requestAnimationFrame(() => { picFrame = 0; hydratePics(); }); }).observe(document.body, { childList: true, subtree: true });
const loading = '<div class="empty"><span class="spin"></span><p>Cargando…</p></div>';

/* ============ inicio: categorías, tendencias y artistas ============ */
const CATS = [
  { id: 'trend', name: 'Tendencias', icon: 'trend', q: 'tendencias de hoy', title: 'Tendencias ahora', sub: 'Lo más visto hoy en YouTube' },
  { id: 'shorts', name: 'Shorts', icon: 'shorts', q: 'shorts', title: 'Shorts', sub: 'Toca uno y desliza para pasar al siguiente' },
  { id: 'music', name: 'Música', icon: 'music', title: 'Novedades de YouTube Music', sub: '' },
  { id: 'games', name: 'Videojuegos', icon: 'gamepad', q: 'videojuegos gameplay', title: 'Videojuegos', sub: 'Partidas y novedades' },
  { id: 'news', name: 'Noticias', icon: 'news', q: 'noticias de hoy', title: 'Noticias', sub: 'Lo último de hoy' },
  { id: 'fashion', name: 'Moda', icon: 'hanger', q: 'moda tendencias', title: 'Moda', sub: 'Tendencias y estilo' },
  { id: 'learn', name: 'Aprendizaje', icon: 'cap', q: 'aprende curso explicado', title: 'Aprendizaje', sub: 'Cursos y explicaciones' },
  { id: 'sports', name: 'Deportes', icon: 'ball', q: 'deportes resumen', title: 'Deportes', sub: 'Resúmenes y jugadas' }
];
// Avatar mientras llega la foto del canal: iniciales sobre un degradado de la paleta (rojo Ancona a carbón).
const avStyle = () => 'background:linear-gradient(135deg,#7A1A20,#312520)';
const initials = s => { const w = String(s || '?').replace(/\s*-\s*topic$/i, '').trim().split(/\s+/).filter(Boolean); return /[぀-鿿가-힯]/.test(w[0] || '') ? [...w[0]][0] : w.slice(0, 2).map(x => [...x][0]).join('').toUpperCase(); };
// portadas de YouTube Music en tamaño grande
const bigArt = u => String(u || '').replace(/=w\d+-h\d+/, '=w544-h544');

let feedKey = '';
function markFeed(key, title, sub) {
  feedKey = key;
  $$('#cats [data-feed], #railCats [data-feed], #artistRow [data-feed], #favRow [data-feed]').forEach(b => { const on = b.dataset.feed === key; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#feedTitle').textContent = title; $('#feedSub').textContent = sub || ''; $('#feedError').hidden = true;
  // el icono del título es el de la categoría (en Tendencias, la lupa con barras)
  const icon = (CATS.find(c => c.id === key) || { icon: key.startsWith('sub:') ? 'user' : 'trend' }).icon, fi = $('#feedIcon');
  if (fi.dataset.icon !== icon) { fi.dataset.icon = icon; delete fi.dataset.done; paintIcons(fi.parentNode); }
  const music = key === 'music';
  $('#feed').hidden = music; $('#musicHome').hidden = !music;
  $('#songsBox').hidden = music || !(lists.homeSongs || []).length;
}
async function loadFeed(key, q, title, sub) {
  markFeed(key, title, sub); $('#feed').innerHTML = skel(6); $('#feed').classList.remove('sgrid');
  // En Tendencias va primero lo tuyo: tu inicio de YouTube (con sesión), lo nuevo de tus suscripciones o de tus
  // canales y artistas. Si hay algo tuyo, solo eso (sin los videos genéricos de invitado).
  const mine = key === 'trend' ? loadForYou() : null;
  const generalP = api('/api/search?q=' + encodeURIComponent(q)).then(r => r.results);
  generalP.catch(() => {});
  if (mine) {
    const fy = await mine;
    if (feedKey !== key) return;
    if (fy && fy.results.length) {
      $('#feedError').hidden = true;
      $('#feedTitle').textContent = fy.source === 'youtube' ? 'Para ti' : 'Tendencias para ti';
      $('#feedSub').textContent = fy.source === 'youtube' ? 'Tu inicio de YouTube, con tu cuenta' : fy.source === 'google' ? 'Lo nuevo de tus suscripciones de YouTube, en el orden de tu cuenta' : 'Lo nuevo de los canales que sigues y de los artistas de tu biblioteca';
      lists.feedHist = fy.history || [];
      const hist = lists.feedHist.length ? `<div class="feed-hist"><h2 class="sub-title">Seguir viendo</h2><div class="shelf">${lists.feedHist.map((r, i) => `
        <button class="acard hcard" data-watch="feedHist:${i}"><span class="acover wide">${coverImg(r.thumbnail, { vid: r.id })}${r.duration ? `<span class="vdur">${fmtDur(r.duration)}</span>` : ''}</span><span class="t">${esc(r.title)}</span><span class="m">${esc(r.channel || '')}</span></button>`).join('')}</div></div>` : '';
      $('#feed').innerHTML = hist + cards('feed', fy.results.filter(r => !isShort(r)));
      paintIcons($('#feed'));
      addShortsShelf(key, q, fy.results.filter(isShort));
      return;
    }
  }
  try {
    const general = await generalP;
    if (feedKey !== key) return;
    const vids = general.filter(r => !isShort(r));
    $('#feed').innerHTML = vids.length ? cards('feed', vids) : '<div class="empty"><p>No hay videos en esta categoría ahora mismo.</p></div>';
    paintIcons($('#feed'));
    addShortsShelf(key, q, general.filter(isShort));
  } catch (e) { if (feedKey !== key) return; $('#feed').innerHTML = ''; $('#feedError').textContent = e.message; $('#feedError').hidden = false; }
}
// Fuentes de «para ti»: los canales que sigues en Tonea, los artistas con más canciones en tu biblioteca y (en el
// servidor) tus suscripciones de YouTube si el perfil tiene Google vinculado con permiso.
async function loadForYou() {
  if (!state.files.length) await loadFiles();   // al arrancar, la biblioteca puede no haber llegado todavía
  const subs = getSubs().filter(s => s.url).map(s => ({ name: s.name, url: s.url }));
  const count = {};
  for (const f of state.files) if (f.kind === 'audio') for (const a of String(f.artist || '').split(/\s*,\s*/)) { const n = a.replace(/\s*-\s*topic$/i, '').trim(); if (n) count[n] = (count[n] || 0) + 1; }
  const artists = Object.entries(count).sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 8);
  if (!subs.length && !artists.length && !(account.user && (account.user.youtube || account.user.ytm))) return null;
  try { return await api('/api/foryou', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subs, artists }) }); } catch { return null; }
}
function renderCats() {
  $('#cats').innerHTML = CATS.map(c => `<button class="chip-btn cat" data-feed="${c.id}" aria-pressed="false">${ic(c.icon)}<span>${c.name}</span></button>`).join('');
  $('#railCats').innerHTML = CATS.map(c => `<button class="rcat" data-feed="${c.id}" aria-pressed="false">${ic(c.icon)}${c.name}</button>`).join('');
  paintIcons($('#cats')); paintIcons($('#railCats'));
}
// canales a los que te suscribiste (solo en este equipo)
// cada canal es { name, url, avatar } (las versiones anteriores guardaban solo el nombre)
const getSubs = () => store.get('subs', []).map(s => (typeof s === 'string' ? { name: s, url: '', avatar: '' } : s));
const avatarImg = (src, cls) => src ? `<img class="${cls}" src="${esc(src)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">` : '';
// Fila de artistas: primero tus canales (con su foto) y después los artistas de tu biblioteca.
function renderSubs() {
  const subs = getSubs().map((s, i) => ({ name: s.name, avatar: s.avatar, url: s.url, feed: 'sub:' + i }));
  const seen = new Set(subs.map(s => s.name.toLowerCase())), lib = [];
  for (const f of state.files) {
    for (const a of String(f.artist || '').split(/\s*,\s*/)) {
      const name = a.replace(/\s*-\s*topic$/i, '').trim();
      if (name && !seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); lib.push({ name, q: name }); }
    }
  }
  const all = [...subs, ...lib].slice(0, 30);
  const btn = (a, cls) => `<button class="${cls}" ${a.feed ? `data-feed="${a.feed}" aria-pressed="${feedKey === a.feed}"` : `data-asearch="${esc(a.q)}"`} title="${esc(a.name)}">
      <span class="ring"><span class="av" style="${avStyle(a.name)}" data-pic="${esc(a.name)}" data-pic-url="${esc(a.url || '')}">${esc(initials(a.name))}${avatarImg(a.avatar, '')}</span></span>${cls === 'artist' ? `<span class="an">${esc(a.name)}</span>` : ''}</button>`;
  $('#artistBox').hidden = !all.length; $('#favBox').hidden = !all.length;
  $('#artistRow').innerHTML = all.map(a => btn(a, 'artist')).join('');
  $('#favRow').innerHTML = all.slice(0, 5).map(a => btn(a, 'fav')).join('');
  requestAnimationFrame(() => { const r = $('#artistRow'); $('#artistMore').hidden = r.scrollWidth <= r.clientWidth + 4; });
}
function runFeed(key) {
  if (key.startsWith('sub:')) { const s = getSubs()[+key.slice(4)]; if (s) loadFeed(key, s.name, s.name, 'Videos del canal'); return; }
  if (key === 'music') return loadMusicHome();
  if (key === 'shorts') return loadShortsFeed();
  const c = CATS.find(x => x.id === key); if (c) loadFeed(c.id, c.q, c.title, c.sub);
}
// «Canciones del momento»: estante con las primeras en tendencia de YouTube Music, con descarga rápida.
async function loadSongCards() {
  try {
    const s = ((await api('/api/music/explore')).trending || []).slice(0, 12);
    lists.homeSongs = s;
    $('#songCards').innerHTML = s.map((x, i) => `
      <article class="scard">
        <button class="scover" data-song="homeSongs:${i}" aria-label="Ver ${esc(x.title)}">${coverImg(bigArt(x.thumbnail), { vid: x.id, title: x.title, artist: (x.artists || [])[0] })}</button>
        <button class="vdl" data-qdl="homeSongs:${i}" aria-label="Descargar el audio de ${esc(x.title)}" title="Descargar el audio">${ic('download')}</button>
        <div class="vinfo">${chanAv((x.artists || [])[0] || '', x.channelUrl)}<span class="stxt"><b>${esc(x.title)}</b><small>${esc(artistsOf(x))}</small></span></div>
      </article>`).join('');
    paintIcons($('#songCards'));
    $('#songsBox').hidden = !s.length || feedKey === 'music';
  } catch { $('#songsBox').hidden = true; }
}

/* ============ YouTube Music: canciones, álbumes y artistas ============ */
const artistsOf = s => (s.artists || []).join(', ');
// fila de canción: portada, título, artistas · álbum, duración y descarga rápida del audio
function songRows(name, items, numbered) {
  lists[name] = items;
  return items.map((s, i) => `
    <div class="track">
      <button class="tr-main" data-song="${name}:${i}" aria-label="Ver ${esc(s.title)}">
        ${numbered ? `<span class="tr-n">${i + 1}</span>` : `<span class="tr-cover">${coverImg(s.thumbnail, { vid: s.id, title: s.title, artist: (s.artists || [])[0] })}</span>`}
        <span class="txt"><span class="t">${esc(s.title)}</span><span class="m">${esc([artistsOf(s), !numbered && s.album ? s.album.name : ''].filter(Boolean).join(' · '))}</span></span>
        <span class="tr-dur">${fmtDur(s.duration)}</span>
      </button>
      <button class="round-btn ghost" data-qdl="${name}:${i}" aria-label="Descargar el audio de ${esc(s.title)}" title="Descargar audio">${ic('download')}</button>
    </div>`).join('');
}
const albumCards = (name, items) => { lists[name] = items; return items.map((a, i) => `
  <button class="acard" data-album="${name}:${i}"><span class="acover">${coverImg(a.thumbnail, { title: a.title, artist: a.artist, type: 'album' })}</span>
    <span class="t">${esc(a.title)}</span><span class="m">${esc([a.artist, a.year].filter(Boolean).join(' · '))}</span></button>`).join(''); };
const artistCards = (name, items) => { lists[name] = items; return items.map((a, i) => `
  <button class="acard artist" data-artist="${name}:${i}"><span class="acover">${a.thumbnail ? `<img src="${esc(a.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ic('user')}</span>
    <span class="t">${esc(a.name)}</span>${a.subscribers ? `<span class="m">${esc(a.subscribers)}</span>` : ''}</button>`).join(''); };
const songToWatch = s => ({ url: s.url, id: s.id, title: s.title, channel: artistsOf(s), channelUrl: s.channelUrl || '', thumbnail: s.thumbnail, duration: s.duration });

// Tarjetas de tu página de inicio de YouTube Music: canciones y videos (se abren para ver o descargar), álbumes y
// listas o mixes (se abren como un álbum) y artistas.
const ytmCards = (name, items) => { lists[name] = items; return items.map((x, i) => {
  if (x.kind === 'artist') return `<button class="acard artist" data-artist="${name}:${i}"><span class="acover">${x.thumbnail ? `<img src="${esc(x.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ic('user')}</span><span class="t">${esc(x.name)}</span></button>`;
  const list = x.kind === 'album' || x.kind === 'playlist', sub = list ? x.artist : artistsOf(x);
  return `<button class="acard" ${list ? 'data-album' : 'data-song'}="${name}:${i}"><span class="acover">${coverImg(x.thumbnail, list ? {} : { vid: x.id, title: x.title, artist: (x.artists || [])[0] })}</span>
    <span class="t">${esc(x.title)}</span>${sub ? `<span class="m">${esc(sub)}</span>` : ''}</button>`;
}).join(''); };
// Sin sesión de YouTube Music: en la app del teléfono y en la de escritorio se ofrece iniciarla (la ventana de
// Google la abre la app). En el navegador no se puede: se dice dónde hacerlo.
const ytmPhone = () => document.documentElement.classList.contains('on-phone') && !!window.ReactNativeWebView;
const ytmDesktop = () => !!(window.tonea && window.tonea.ytm);
const canYtmLogin = () => ytmPhone() || ytmDesktop();
window.toneaYtmLogin = async () => {
  if (ytmPhone()) return window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ytm-login' }));
  if (!ytmDesktop()) return;
  const cookie = await window.tonea.ytm.login().catch(() => '');
  if (cookie) window.toneaYtmCookie(cookie);
};
function ytmLoginBox() {
  const head = '<b>Tu cuenta de YouTube Music</b>';
  if (!canYtmLogin()) return `<div class="ytm-login">${head}<p class="muted small">Para ver aquí tus mixes, tus selecciones y tu biblioteca, inicia sesión en YouTube Music desde la app de Tonea del PC o del teléfono.</p></div>`;
  if (!account.user) return `<div class="ytm-login">${head}<p class="muted small">Crea o abre tu perfil (arriba a la derecha) para iniciar sesión en YouTube Music y ver aquí tus mixes, tus selecciones y tu biblioteca.</p></div>`;
  return `<div class="ytm-login">${head}<p class="muted small">Inicia sesión una vez y aquí aparecen tus «Selecciones rápidas», tus mixes, lo que escuchas y tu biblioteca (canciones que te gustan y tus listas, para descargarlas), como en music.youtube.com. La sesión se guarda cifrada en este ${ytmPhone() ? 'teléfono' : 'equipo'}.</p><button class="btn primary" data-ytm="login">Iniciar sesión en YouTube Music</button></div>`;
}
// La app del teléfono llama a esto con la cookie de music.youtube.com cuando terminas de iniciar sesión.
window.toneaYtmCookie = async cookie => {
  try {
    await api('/api/profiles/me/ytm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cookie }) });
    toast('YouTube Music conectado'); await loadAccount(false);
    if (feedKey === 'music') loadMusicHome();
  } catch (e) { toast(e.message); }
};
async function loadMusicHome() {
  markFeed('music', 'YouTube Music');
  const box = $('#musicHome'); box.innerHTML = loading;
  const mine = api('/api/music/home').catch(() => null);
  try {
    const e = await api('/api/music/explore'), h = await mine;
    if (feedKey !== 'music') return;
    const lib = h && h.library && h.library.length ? `<h2 class="sub-title">Tu biblioteca<small class="muted"> · YouTube Music</small></h2><div class="shelf ytm-shelf">${ytmCards('ytmLib', h.library)}</div>` : '';
    const personal = lib + (h && h.sections && h.sections.length
      ? h.sections.map((s, k) => `<h2 class="sub-title">${esc(s.title)}${s.strapline ? `<small class="muted"> · ${esc(s.strapline)}</small>` : ''}</h2><div class="shelf ytm-shelf">${ytmCards('ytm' + k, s.items)}</div>`).join('')
      : h && h.login ? (h.error ? `<p class="error">${esc(h.error)}</p>` : '') : ytmLoginBox());
    box.innerHTML = personal +
      (e.albums.length ? `<h2 class="sub-title">Álbumes y sencillos nuevos</h2><div class="agrid">${albumCards('mAlbums', e.albums)}</div>` : '') +
      (e.trending.length ? `<h2 class="sub-title">Canciones en tendencia</h2><div class="tracks cols">${songRows('mTrend', e.trending)}</div>` : '') +
      (e.videos.length ? `<h2 class="sub-title">Videos musicales nuevos</h2><div class="vgrid">${cards('mVideos', e.videos.map(songToWatch))}</div>` : '');
    paintIcons(box);
  } catch (err) { if (feedKey !== 'music') return; box.innerHTML = ''; $('#feedError').textContent = err.message; $('#feedError').hidden = false; }
}

async function openAlbum(id) {
  show('album');
  $('#alTitle').textContent = 'Cargando…'; $('#alSub').textContent = ''; $('#alCover').removeAttribute('src'); $('#alTracks').innerHTML = loading;
  try {
    const a = await api('/api/music/album/' + encodeURIComponent(id));
    state.album = a;
    $('#alTitle').textContent = a.title; $('#alCover').src = a.thumbnail;
    const total = a.tracks.reduce((t, s) => t + s.duration, 0);
    $('#alSub').textContent = [a.artist, a.year, a.tracks.length + ' canciones', total ? Math.round(total / 60) + ' min' : ''].filter(Boolean).join(' · ');
    $('#alTracks').innerHTML = songRows('album', a.tracks, true); renderAlbumFmt(); paintIcons($('#view-album'));
  } catch (e) { $('#alTitle').textContent = 'No se pudo abrir el álbum'; $('#alTracks').innerHTML = `<p class="error">${esc(e.message)}</p>`; }
}
function renderAlbumFmt() {
  $('#alFmt').innerHTML = AUDIO_FMTS.map(f => `<button class="chip-btn ${f === state.af ? 'on' : ''}" data-alfmt="${f}" aria-pressed="${f === state.af}">${fmtName(f)}</button>`).join('');
}
async function openArtist(id) {
  show('artist');
  $('#arName').textContent = 'Cargando…'; $('#arSub').textContent = ''; $('#arCover').removeAttribute('src'); $('#arSongs').innerHTML = loading; $('#arAlbums').innerHTML = '';
  try {
    const a = await api('/api/music/artist/' + encodeURIComponent(id));
    $('#arName').textContent = a.name; $('#arCover').src = a.thumbnail; $('#arSub').textContent = a.subscribers;
    $('#arSongs').innerHTML = songRows('artistSongs', a.songs) || '<p class="muted">Sin canciones.</p>';
    $('#arAlbums').innerHTML = albumCards('artistAlbums', a.albums); paintIcons($('#view-artist'));
  } catch (e) { $('#arName').textContent = 'No se pudo abrir el artista'; $('#arSongs').innerHTML = `<p class="error">${esc(e.message)}</p>`; }
}
// Descarga directa del audio de canciones de YouTube Music, con el formato y las opciones guardados.
async function quickAudio(songs, label) {
  const o = dlOpts();
  const body = { kind: 'audio', format: state.af, quality: state.aq, cover: o.cover, lyrics: o.lyrics, sponsor: false,
    items: songs.map(s => ({ url: s.url, title: [artistsOf(s), s.title].filter(Boolean).join(' - '), thumbnail: s.thumbnail })) };
  try {
    await api('/api/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    toast((label || (songs.length === 1 ? songs[0].title : songs.length + ' canciones')) + ': descarga en ' + fmtName(state.af) + ' iniciada'); loadJobs();
  } catch (e) { toast(e.message); }
}

/* ============ búsqueda ============ */
// Pestañas: Videos (YouTube) o Canciones, Álbumes y Artistas (YouTube Music).
let searchSeq = 0, lastQuery = '';
async function search(q, type) {
  type = type || state.stype || 'video'; state.stype = type; lastQuery = q;
  const seq = ++searchSeq, err = $('#searchError'), box = $('#searchResults'); err.hidden = true;
  show('explore'); exploreResults(true);
  $('#searchTitle').textContent = 'Resultados para «' + q + '»'; $('#searchHint').hidden = true; $('#searchTabs').hidden = false;
  $$('#searchTabs .chip-btn').forEach(b => { const on = b.dataset.st === type; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  box.className = type === 'video' ? 'vgrid' : type === 'song' ? 'tracks' : 'agrid';
  box.innerHTML = loading;
  try {
    const { results } = await api((type === 'video' ? '/api/search?q=' : '/api/music/search?type=' + type + '&q=') + encodeURIComponent(q));
    if (seq !== searchSeq) return;
    box.innerHTML = !results.length ? '<div class="empty"><p>No encontramos resultados.</p></div>'
      : type === 'video' ? cards('search', results) : type === 'song' ? songRows('search', results) : type === 'album' ? albumCards('search', results) : artistCards('search', results);
    paintIcons(box);
  } catch (e) { if (seq !== searchSeq) return; box.innerHTML = ''; err.textContent = e.message; err.hidden = false; }
}
function submitBar(v) {
  v = String(v || '').trim(); if (!v) return;
  closeSuggest();
  if (!isUrl(v)) rememberSearch(v);
  $('#inpSearch').blur();
  if (isUrl(v)) openWatch({ url: v }); else search(v);
}

/* ============ sugerencias de búsqueda ============ */
// Como en YouTube y Snaptube: mientras escribes salen sugerencias (lo que has escrito en normal y lo que falta en
// negrita); con la barra vacía, tus búsquedas recientes, que se pueden quitar. Flechas para moverse, Intro para
// buscar, Escape para cerrar. El botón de la flecha copia la sugerencia en la barra para seguir escribiendo.
const sugBox = $('#suggest');
let sugItems = [], sugActive = -1, sugSeq = 0, sugTimer = 0, sugTyped = '';
const recentSearches = () => store.get('searches', []);
function rememberSearch(q) { store.set('searches', [q, ...recentSearches().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 20)); }
function closeSuggest() {
  sugBox.hidden = true; sugItems = []; sugActive = -1;
  const i = $('#inpSearch'); i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant');
}
function renderSuggest(typed, remote) {
  const t = typed.trimStart().toLowerCase();
  if (isUrl(typed.trim())) return closeSuggest();
  const hist = recentSearches().filter(h => !t || h.toLowerCase().startsWith(t.trim())).slice(0, t ? 3 : 8);
  const rest = (remote || []).filter(q => !hist.some(h => h.toLowerCase() === q.toLowerCase())).slice(0, 10 - hist.length);
  sugItems = [...hist.map(q => ({ q, hist: true })), ...rest.map(q => ({ q }))];
  sugActive = -1;
  if (!sugItems.length) return closeSuggest();
  const shown = q => (t && q.toLowerCase().startsWith(t) ? esc(q.slice(0, t.length)) + '<b>' + esc(q.slice(t.length)) + '</b>' : '<b>' + esc(q) + '</b>');
  sugBox.innerHTML = sugItems.map((x, i) => `<li role="option" id="sug-${i}" class="sug${x.hist ? ' hist' : ''}" data-si="${i}" aria-selected="false">
      ${ic(x.hist ? 'history' : 'search')}<span class="sq">${shown(x.q)}</span>
      ${x.hist ? `<button type="button" tabindex="-1" data-sdel="${i}" aria-label="Quitar «${esc(x.q)}» de las búsquedas recientes" title="Quitar">${ic('close')}</button>`
        : `<button type="button" tabindex="-1" data-sfill="${i}" aria-label="Completar con «${esc(x.q)}»" title="Completar">${ic('fill')}</button>`}</li>`).join('');
  paintIcons(sugBox);
  sugBox.hidden = false; $('#inpSearch').setAttribute('aria-expanded', 'true'); $('#inpSearch').removeAttribute('aria-activedescendant');
}
function askSuggest() {
  const typed = inp.value; sugTyped = typed; clearTimeout(sugTimer);
  if (!typed.trim()) return renderSuggest('', []);
  renderSuggest(typed, sugItems.filter(x => !x.hist).map(x => x.q));   // al momento, con lo que ya había
  const seq = ++sugSeq;
  sugTimer = setTimeout(async () => {
    let list = [];
    try { list = (await api('/api/suggest?q=' + encodeURIComponent(typed))).suggestions; } catch { return; }
    if (seq !== sugSeq || inp.value !== typed || document.activeElement !== inp) return;
    renderSuggest(typed, list);
  }, 140);
}
function moveSuggest(d) {
  if (sugBox.hidden || !sugItems.length) return askSuggest();
  const n = sugItems.length;
  sugActive = sugActive + d < -1 ? n - 1 : sugActive + d >= n ? -1 : sugActive + d;
  $$('.sug', sugBox).forEach((li, i) => { li.classList.toggle('on', i === sugActive); li.setAttribute('aria-selected', i === sugActive); });
  if (sugActive >= 0) { inp.value = sugItems[sugActive].q; inp.setAttribute('aria-activedescendant', 'sug-' + sugActive); $('#sug-' + sugActive).scrollIntoView({ block: 'nearest' }); }
  else { inp.value = sugTyped; inp.removeAttribute('aria-activedescendant'); }
  $('#btnClear').hidden = !inp.value;
}
function pickSuggest(q) { inp.value = q; $('#btnClear').hidden = false; submitBar(q); }

/* ============ historial y me gusta (solo en este equipo) ============ */
const histItem = r => ({ url: r.url, id: r.id || ytId(r.url), title: r.title, channel: r.channel || '', channelUrl: r.channelUrl || '', thumbnail: r.thumbnail || '', duration: r.duration || 0 });
function saveHistory(r) {
  const list = store.get('recent', []).filter(x => x.url !== r.url);
  list.unshift(histItem(r)); store.set('recent', list.slice(0, 60));
}
const getLiked = () => store.get('liked', []);
function renderHistory() {
  const items = state.hist === 'liked' ? getLiked() : store.get('recent', []);
  $$('#histFilters .chip-btn').forEach(b => b.classList.toggle('on', b.dataset.h === state.hist));
  $('#histEmpty').hidden = items.length > 0;
  $('#histEmptyText').textContent = state.hist === 'liked' ? 'Pulsa «Me gusta» en un video para guardarlo aquí.' : 'Los videos que abras aparecerán aquí.';
  $('#btnClearHist').hidden = state.hist !== 'history' || !items.length;
  $('#histList').innerHTML = cards('hist', items); paintIcons($('#histList'));
}

/* ============ ver video: reproductor, datos y opciones de descarga ============ */
let wCur = null;
function openWatch(r, from) {
  if (!isUrl(r.url)) return toast('Pega un enlace que empiece por http:// o https://');
  if (!r.asVideo && isShort(r) && ytId(r.url)) { if (r.title) saveHistory(r); return openShorts([r], 0); }
  if (from) state.from = from;
  wCur = r; state.info = null;
  $('#wTitle').textContent = r.title || 'Leyendo el enlace…'; $('#wTitle').classList.remove('open');
  $('#wpTtl').textContent = r.title || '';
  $('#wInfoLine').textContent = [r.views ? fmtCount(r.views) + ' vistas' : '', r.ago || ''].filter(Boolean).join(' · ');
  openDl(false);
  setChannel(r.channel || '', 0, r.channelUrl);
  $('#wLikes').textContent = 'Me gusta'; paintLike();
  $('#descBox').hidden = true; $('#dlBody').hidden = true;
  $('#dlState').innerHTML = '<span class="spin"></span>Leyendo formatos disponibles…';
  show('watch');
  $('#btnWatchBack').hidden = state.from !== 'browser';
  const id = r.id && ytId(r.url) ? r.id : ytId(r.url);
  // proporción del video: mientras llega la de verdad, se adivina (Shorts verticales; temas «- Topic», carátula cuadrada)
  setAspect(/\/shorts\/|tiktok\.com\/|instagram\.com\/reels?\//.test(r.url) || r.short ? 9 / 16 :/ - (Topic|Tema)$/i.test(r.channel || '') ? 1 : 16 / 9, r.thumbnail);
  $('#wSongVideo').hidden = !r.fromSong;
  const amb = r.thumbnail || (id ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : '');
  $('.watch-main').style.setProperty('--amb', amb ? 'url("' + String(amb).replace(/["\\]/g, '') + '")' : 'none');
  closeWpMenu(); loadComments(id);
  if (id) { playYouTube(id, r.duration, r.start || 0); if (amb && wMode === 'yt' && !W.playing()) { $('#wpPoster').src = amb; $('#wpPoster').hidden = false; } }   // la portada tapa la interfaz de YouTube hasta que suena
  else showPoster(r.thumbnail, 'Cargando…');
  if (r.title) loadRelated(r);
  else $('#wRelated').innerHTML = '';
  if (r.title) saveHistory(r);
  loadInfo(r);
}
// Videos que no son 16:9 (carátula cuadrada, Shorts verticales): el reproductor de YouTube se estrecha para que el
// video se vea entero, centrado y con su imagen difuminada a los lados (si no, se vería solo una franja ampliada).
function setAspect(ar, thumb) {
  const wp = $('#wp'), narrow = ar > 0 && ar < 1.7;
  wp.classList.toggle('narrow', narrow);
  // Shorts, TikTok, Reels y demás videos verticales: el cuadro se vuelve vertical, como un short
  wp.classList.toggle('short', ar > 0 && ar < 0.8);
  wp.style.setProperty('--ar', narrow ? String(ar) : '1.7778');
  wp.style.setProperty('--wpbg', narrow && thumb ? 'url("' + String(thumb).replace(/["\\]/g, '') + '")' : 'none');
}
async function loadInfo(r) {
  try {
    const info = await api('/api/info?url=' + encodeURIComponent(r.url));
    if (wCur !== r) return;
    state.info = info;
    if (info.aspect) setAspect(info.aspect, info.thumbnail || r.thumbnail);
    if (!r.title) { // enlace pegado: ahora sí sabemos qué es
      $('#wTitle').textContent = info.title;
      const rel = { ...r, title: info.title, channel: info.channel, channelUrl: info.channelUrl, thumbnail: info.thumbnail, duration: info.duration, id: info.id };
      saveHistory(rel); loadRelated(rel);
    }
    // otros sitios: vista directa si hay un enlace reproducible; si no, la miniatura
    if (!ytId(r.url) && !ytId(info.url)) info.stream ? playDirect(info.stream) : showPoster(info.thumbnail, info.hasVideo || info.heights.length ? 'Este sitio no permite verlo aquí. Descárgalo para verlo.' : '');
    else if (!ytId(r.url) && ytId(info.url)) playYouTube(ytId(info.url), info.duration);
    else directReady();
    afterInfo(info, r);
    setChannel(info.channel, info.followers, info.channelUrl);
    $('#wLikes').textContent = info.likes ? fmtCount(info.likes) : 'Me gusta';
    const meta = [info.views ? fmtCount(info.views) + ' vistas' : '', fmtDate(info.uploadDate), info.site].filter(Boolean).join(' · ');
    $('#wMeta').textContent = meta; $('#wDesc').innerHTML = linkify(info.description);
    $('#wInfoLine').textContent = [info.views ? fmtCount(info.views) + ' vistas' : '', fmtDate(info.uploadDate)].filter(Boolean).join(' · ');
    if (info.title) $('#wpTtl').textContent = info.title;
    $('#descBox').hidden = !meta && !info.description; collapseDesc(true);
    state.kind = info.heights.length || info.hasVideo ? state.kind : 'audio';
    state.match = null;
    pickDefaults(); renderOptions();
    $('#dlState').innerHTML = ''; $('#dlBody').hidden = false;
    findAlbumVersion(info, r);
  } catch (e) {
    if (wCur !== r) return;
    if (!r.title) { $('#wTitle').textContent = 'No se pudo abrir el enlace'; showPoster('', ''); }
    $('#dlState').innerHTML = `<p class="error">${esc(e.message)}</p><button class="btn outline" id="btnInfoRetry">Reintentar</button>`;
  }
}
// canal del video: nombre, suscriptores y su foto de YouTube (mientras llega, la inicial)
const chan = { url: '', avatar: '', tok: 0 };
async function setChannel(name, followers, url) {
  $('#wChannel').textContent = name || ''; $('#wAvatar').textContent = (name || '?').trim().charAt(0).toUpperCase();
  $('#wSubs').textContent = followers ? fmtCount(followers) + ' suscriptores' : '';
  $('.channel').hidden = !name; chan.url = url || ''; chan.avatar = ''; paintSub();
  if (!name) return;
  const tok = ++chan.tok;   // se llama dos veces (al abrir y al llegar los datos): solo vale la última
  try {
    const avatar = await channelPic(name, url);
    if (!avatar || tok !== chan.tok) return;
    chan.avatar = avatar; $('#wAvatar').insertAdjacentHTML('beforeend', avatarImg(avatar, ''));
    const subs = getSubs(), s = subs.find(x => x.name === name);   // actualiza la foto del canal guardado
    if (s && s.avatar !== avatar) { s.avatar = avatar; if (url) s.url = url; store.set('subs', subs); renderSubs(); }
  } catch { /* se queda la inicial */ }
}
function paintSub() {
  const on = getSubs().some(s => s.name === $('#wChannel').textContent), b = $('#btnSub');
  b.textContent = on ? 'Suscrito' : 'Suscribirse'; b.setAttribute('aria-pressed', on); b.classList.toggle('on', on);
}
function paintLike() {
  const on = !!wCur && getLiked().some(x => x.url === wCur.url), b = $('#btnLike');
  b.setAttribute('aria-pressed', on); b.classList.toggle('on', on);
}
// descripción: texto plano con los enlaces activos (se abren en el navegador integrado)
const linkify = t => esc(t).replace(/https?:\/\/[^\s<>"']+/g, u => `<a href="${u}" data-open="${u}">${u}</a>`);
function collapseDesc(c) {
  const box = $('#descBox'); box.classList.toggle('open', !c);
  $('#btnMore').textContent = c ? 'Mostrar más' : 'Mostrar menos'; $('#btnMore').setAttribute('aria-expanded', !c);
  requestAnimationFrame(() => { $('#btnMore').hidden = c && $('#wDesc').scrollHeight <= $('#wDesc').clientHeight + 4; });
}
async function loadRelated(r) {
  const box = $('#wRelated'); box.innerHTML = loading;
  try {
    const q = [...r.title.replace(/[\[\(].*?[\]\)]/g, '')].slice(0, 60).join('');   // por caracteres: no parte los emojis
    const { results } = await api('/api/search?q=' + encodeURIComponent(q));
    if (wCur !== r && wCur && wCur.url !== r.url) return;
    lists.related = results.filter(x => x.url !== r.url && x.id !== ytId(r.url));
    box.innerHTML = lists.related.map((x, i) => `<div class="rel-row">
      <button class="rel-item" data-watch="related:${i}"><span class="rel-thumb">${coverImg(x.thumbnail, { vid: x.id || ytId(x.url) })}${progBar(x)}${x.duration ? `<span class="vdur">${fmtDur(x.duration)}</span>` : ''}</span>
        <span class="txt"><span class="t">${esc(x.title)}</span><span class="m">${esc([x.channel, x.views ? fmtCount(x.views) + ' vistas' : '', x.ago].filter(Boolean).join(' · '))}</span></span></button>
      <button class="rel-dl" data-dlopt="related:${i}" aria-label="Descargar ${esc(x.title)}" title="Descargar">${ic('download')}</button></div>`).join('');
    paintIcons(box);
  } catch { box.innerHTML = ''; }
}

/* ============ opciones de descarga ============ */
const VIDEO_FMTS = ['mp4', 'webm', 'mkv'], AUDIO_FMTS = ['mp3', 'm4a', 'opus', 'wav', 'original'], AUDIO_Q = [128, 192, 256, 320];
const fmtName = f => (f === 'original' ? 'Original' : f.toUpperCase());
// portada, letra y SponsorBlock: se recuerda lo último que elegiste
const dlOpts = () => ({ cover: true, lyrics: true, sponsor: false, album: true, ...store.get('dlopts', {}) });
function saveOpt(k, v) { store.set('dlopts', { ...dlOpts(), [k]: v }); }

// Si el video es un videoclip, busca su grabación de álbum en YouTube Music (sin intros ni escenas, con artista y álbum).
async function findAlbumVersion(info, r) {
  if (!ytId(info.url) || info.playlistOnly || /music\.youtube\.com/.test(info.url)) return;
  try {
    const { song } = await api('/api/music/match?' + new URLSearchParams({ title: info.title, channel: info.channel, duration: info.duration || 0 }));
    if (wCur !== r || !song || song.id === info.id) return;
    state.match = song;
    $('#amCover').src = song.thumbnail; $('#amTitle').textContent = 'Versión de álbum: ' + song.title;
    $('#amSub').textContent = [artistsOf(song), song.album && song.album.name, fmtDur(song.duration)].filter(Boolean).join(' · ');
    renderOptions();
  } catch { /* sin YouTube Music: se descarga el video tal cual */ }
}
function pickDefaults() {
  const hs = state.info.heights;
  const dq = store.get('def.vq', 720);   // la calidad de Ajustes (o la más cercana por debajo)
  if (hs.length) state.vq = hs.filter(h => dq === 'best' || h <= dq).pop() || hs[0];
  else state.vq = 'best'; // enlace directo sin alturas: se descarga el archivo tal cual
}
const hLabel = h => (h === 'best' ? 'Original' : h === 2160 ? '4K' : h === 4320 ? '8K' : h + 'p');
function renderOptions() {
  const i = state.info, video = state.kind === 'video';
  $('#tabVideo').classList.toggle('on', video); $('#tabAudio').classList.toggle('on', !video);
  $('#tabVideo').setAttribute('aria-selected', video); $('#tabAudio').setAttribute('aria-selected', !video);
  $('#tabVideo').disabled = !(i.heights.length || i.hasVideo);

  const fmts = video ? VIDEO_FMTS : AUDIO_FMTS, cur = video ? state.vf : state.af;
  $('#fmtChips').innerHTML = fmts.map(f => `<button class="chip-btn ${f === cur ? 'on' : ''}" data-fmt="${f}" aria-pressed="${f === cur}">${fmtName(f)}</button>`).join('');
  const o = dlOpts();
  $('#optCover').checked = o.cover; $('#optLyrics').checked = o.lyrics; $('#optSponsor').checked = o.sponsor; $('#optAlbum').checked = o.album;
  $('#optLyricsRow').hidden = video; $('#optSponsorRow').hidden = !ytId(i.url);
  $('#albumBox').hidden = video || !state.match;

  const qs = $('#qualityTiles'); $('#qualityLabel').textContent = video ? 'Calidad' : 'Calidad del audio';
  if (video && !i.heights.length) {
    qs.innerHTML = '<button class="tile on" disabled style="grid-column:1/-1">Original<small>Se descarga con la calidad del archivo</small></button>';
  } else if (video) {
    const shown = i.heights.slice(-6);
    qs.innerHTML = shown.map(h => `<button class="tile ${h === state.vq ? 'on' : ''}" data-q="${h}" aria-pressed="${h === state.vq}">${hLabel(h)}<small>${i.sizes[h] ? '≈ ' + fmtSize(i.sizes[h]) : '&nbsp;'}</small></button>`).join('');
  } else if (state.af === 'wav') {
    qs.innerHTML = '<button class="tile on" disabled style="grid-column:1/-1">Sin pérdida<small>El WAV no usa tasa de bits</small></button>';
  } else if (state.af === 'original') {
    qs.innerHTML = '<button class="tile on" disabled style="grid-column:1/-1">Sin recomprimir<small>El audio del sitio tal cual (en YouTube, Opus o AAC): la mejor calidad posible</small></button>';
  } else {
    qs.innerHTML = AUDIO_Q.map(k => `<button class="tile ${k === state.aq ? 'on' : ''}" data-q="${k}" aria-pressed="${k === state.aq}">${k} kbps<small>${i.duration ? '≈ ' + fmtSize(i.duration * k * 125) : '&nbsp;'}</small></button>`).join('');
  }
  const q = video ? hLabel(state.vq) : (state.af === 'wav' ? 'sin pérdida' : state.af === 'original' ? 'sin recomprimir' : state.aq + ' kbps');
  $('#ctaText').textContent = `Descargar ${fmtName(video ? state.vf : state.af)} · ${q}`;
  const pl = i.playlist;
  $('#plBox').hidden = !pl; $('#btnDownload').hidden = !!i.playlistOnly;
  if (pl) {
    $('#plText').textContent = (i.playlistOnly ? 'Lista «' + pl.title + '»' : 'Este video es parte de la lista «' + pl.title + '»') + ': ' + pl.count + (pl.count === 1 ? ' elemento' : ' elementos') + '. Se usan el formato y la calidad elegidos; si un video no tiene esa calidad, se baja la más cercana por debajo.';
    $('#plCta').textContent = 'Descargar ' + (pl.count === 1 ? 'el elemento' : 'los ' + pl.count) + ' de la lista';
  }
  $('#optNote').textContent = i.isLive ? 'Es una transmisión en vivo: puede que no se pueda descargar.' : (video ? 'Los tamaños son aproximados.' : 'Se extrae el audio y se convierte al formato elegido.');
}

async function startDownload(all) {
  const i = state.info, video = state.kind === 'video', btn = $(all === true ? '#btnDownloadAll' : '#btnDownload'), o = dlOpts();
  const opts = { kind: state.kind, format: video ? state.vf : state.af, quality: video ? state.vq : state.aq, cover: o.cover, lyrics: o.lyrics, sponsor: o.sponsor && !!ytId(i.url), subs: video && !!o.subs };
  const post = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  btn.disabled = true;
  try {
    if (all === true && $('#optSync').checked) {   // la lista queda vigilada: el servidor baja lo que falte ahora y lo nuevo después
      const r = await post('/api/synced', { ...opts, url: 'https://www.youtube.com/playlist?list=' + i.playlist.id, title: i.playlist.title });
      toast('Lista guardada: ' + r.added + ' descargas en cola · la verás en Descargas'); loadJobs(); loadSynced();
      return;
    }
    const m = !video && o.album && state.match;   // versión de álbum en lugar del videoclip
    const what = all === true ? { items: i.playlist.entries.map(e => ({ url: e.url, title: e.title, thumbnail: e.thumbnail })) }
      : m ? { url: m.url, title: [artistsOf(m), m.title].join(' - '), thumbnail: m.thumbnail } : { url: i.url, title: i.title, thumbnail: i.thumbnail };
    await post('/api/download', { ...opts, ...what });
    toast(all === true ? what.items.length + ' descargas en cola · míralas en Descargas' : 'Descarga iniciada · mírala en Descargas'); loadJobs(); openDl(false);
  } catch (e) { toast(e.message); } finally { btn.disabled = false; }
}

/* ============ listas que se mantienen descargadas ============ */
async function loadSynced() {
  let list = [];
  try { list = await api('/api/synced'); } catch { return; }
  $('#syncBox').hidden = !list.length;
  $('#syncList').innerHTML = list.map(s => `
    <div class="item" data-sync="${esc(s.id)}">
      <span class="thumb">${ic('queue')}</span>
      <span class="txt"><span class="t">${esc(s.title)}</span><span class="m">${s.done} de ${s.count} descargadas · ${fmtName(s.format)}${s.lastSync ? ' · revisada ' + new Date(s.lastSync).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : ''}${s.error ? ' · ' + esc(s.error) : ''}</span></span>
      <button class="btn outline" data-act="sync-run">Revisar ahora</button>
      <button class="round-btn ghost" data-act="sync-del" aria-label="Dejar de mantener ${esc(s.title)}" title="Dejar de mantener descargada">${ic('close')}</button>
    </div>`).join('');
  paintIcons($('#syncList'));
}

/* ============ descargas ============ */
const ACTIVE = ['queued', 'downloading', 'converting', 'updating'];
const STATUS = { queued: 'En cola', downloading: 'Descargando…', converting: 'Convirtiendo…', updating: 'Actualizando yt-dlp y reintentando…', done: 'Completada', error: 'Error', canceled: 'Cancelada', paused: 'En pausa' };
let prevStatus = {};
async function loadJobs() {
  if (document.hidden) return;
  try {
    const jobs = await api('/api/jobs'); state.jobs = jobs;
    for (const j of jobs) {
      if (prevStatus[j.id] && prevStatus[j.id] !== 'done' && j.status === 'done') { toast('Listo: ' + j.title); loadFiles(); }
      prevStatus[j.id] = j.status;
    }
    const active = jobs.filter(j => ACTIVE.includes(j.status)).length;
    for (const el of [$('#navDot'), $('#topCount')]) { el.hidden = !active; el.textContent = active > 9 ? '9+' : String(active); }
    if ($('#view-downloads').classList.contains('active')) renderJobs();
  } catch { /* servidor no disponible */ }
}
function renderJobs() {
  const jobs = state.jobs.filter(j => j.status !== 'canceled');
  $('#jobEmpty').hidden = jobs.length > 0;
  const running = jobs.filter(j => ACTIVE.includes(j.status) || j.status === 'paused'), ended = jobs.filter(j => !running.includes(j));
  const canPause = jobs.some(j => j.status === 'downloading' || j.status === 'queued'), canResume = jobs.some(j => j.status === 'paused');
  $('#jobTools').hidden = !jobs.length;
  $('#jobTools').innerHTML = (canPause ? '<button class="btn secondary" data-jall="pause">' + ic('pause') + 'Pausar todo</button>' : '') +
    (canResume ? '<button class="btn primary" data-jall="resume">' + ic('play') + 'Reanudar todo</button>' : '') +
    (ended.length ? '<button class="btn outline" data-jall="clear">Limpiar terminadas</button>' : '');
  paintIcons($('#jobTools'));
  const item = j => {
    const active = ACTIVE.includes(j.status);
    const q = j.kind === 'audio' ? (['wav', 'original'].includes(j.format) ? '' : ' · ' + j.quality + ' kbps') : ' · ' + (j.quality === 'best' ? 'máxima' : hLabel(j.quality));
    const pct = j.status === 'converting' ? 100 : Math.round(j.percent);
    const extra = j.status === 'downloading' ? [j.speed, j.eta ? 'quedan ' + j.eta : ''].filter(Boolean).join(' · ') : j.waiting === 'wifi' ? 'esperando Wi-Fi' : '';
    return `<div class="item job ${j.status === 'error' ? 'err' : ''}" data-job="${j.id}">
      <div class="head">
        <span class="thumb">${j.thumbnail ? coverImg(j.thumbnail, { vid: ytId(j.url || '') }) : ic(j.kind === 'audio' ? 'music' : 'video')}</span>
        <span class="txt"><span class="t">${esc(j.title)}</span><span class="m">${fmtName(j.format)}${q}</span></span>
      </div>
      ${j.status === 'error' ? `<p class="error">${esc(j.error || 'La descarga falló.')}</p>` : `
      <div><div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="width:${j.status === 'done' ? 100 : pct}%"></div></div>
      <div class="stat"><span>${STATUS[j.status]}${extra ? ' · ' + esc(extra) : ''}</span><b>${j.status === 'done' ? '100' : pct}%</b></div></div>`}
      <div class="actions">
        ${(j.status === 'downloading' || j.status === 'queued') && !(j.format === 'mp3' && j.status === 'converting') ? `<button class="btn secondary" data-act="pause">${ic('pause')}Pausar</button>` : ''}
        ${j.status === 'paused' ? `<button class="btn primary" data-act="resume">${ic('play')}Reanudar</button>` : ''}
        ${active ? `<button class="btn outline" data-act="cancel">Cancelar</button>` : ''}
        ${j.status === 'done' && j.file ? `<a class="btn primary" href="${esc(j.dl || '/files/' + encodeURIComponent(j.file) + '?dl=1')}" download>${ic('download')}Guardar</a><button class="btn secondary" data-act="play" data-file="${esc(j.file)}">${ic('play')}Reproducir</button>` : ''}
        ${j.status === 'error' ? `<button class="btn primary" data-act="retry">Reintentar</button>` : ''}
        ${!active ? `<button class="btn secondary" data-act="remove">Quitar</button>` : ''}
      </div></div>`;
  };
  $('#jobList').innerHTML = (running.length ? (ended.length ? '<h2 class="sub-title job-h">En curso · ' + running.length + '</h2>' : '') + running.map(item).join('') : '') +
    (ended.length ? (running.length ? '<h2 class="sub-title job-h">Terminadas · ' + ended.length + '</h2>' : '') + ended.map(item).join('') : '');
  paintIcons($('#jobList'));
}

/* ============ biblioteca ============ */
async function loadFiles() {
  try { state.files = await api('/api/files'); renderFiles(); renderSubs(); paintAccountButton(); } catch { /* sin servidor */ }
}
// portada de un archivo: la guardada junto a él, o la miniatura del sitio
const coverOf = f => (f.cover ? '/files/' + encodeURIComponent(f.cover) + (f.private && state.pv ? '?pv=' + encodeURIComponent(state.pv) : '') : f.thumbnail || '');
// datos para el respaldo de la carátula de un archivo (miniatura del video y búsqueda en iTunes)
const fileArt = f => ({ vid: ytId(f.url || ''), title: f.kind === 'audio' ? f.title || cleanName(f.name) : '', artist: String(f.artist || '').split(/\s*,\s*/)[0] });
// Biblioteca por apartados: la música (audio) por un lado y los videos según de dónde vienen (YouTube, Shorts,
// TikTok, Instagram, Facebook u otros), sin mezclarse.
const LIB_SECTIONS = [['audio', 'Música'], ['youtube', 'YouTube'], ['shorts', 'Shorts'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['other', 'Otros videos']];
function libSection(f) {
  if (f.kind === 'audio') return 'audio';
  const u = String(f.url || '').toLowerCase();
  if (/youtube\.com\/shorts\//.test(u)) return 'shorts';
  if (/(youtube\.com|youtu\.be)\//.test(u)) return 'youtube';
  if (/tiktok\.com\//.test(u)) return 'tiktok';
  if (/instagram\.com\//.test(u)) return 'instagram';
  if (/(facebook\.com|fb\.watch|fb\.com)\//.test(u)) return 'facebook';
  return 'other';
}
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const LIB_SORT = {
  new: (a, b) => b.mtime - a.mtime, old: (a, b) => a.mtime - b.mtime, size: (a, b) => b.size - a.size, dur: (a, b) => (b.duration || 0) - (a.duration || 0),
  name: (a, b) => (a.title || cleanName(a.name)).localeCompare(b.title || cleanName(b.name), 'es', { sensitivity: 'base' })
};
function libList() {
  const q = fold($('#libQ').value.trim()), by = LIB_SORT[$('#libSort').value] || LIB_SORT.new;
  const base = state.filter === 'private' ? state.privFiles || [] : state.files.filter(f => libSection(f) === state.filter);
  return base.filter(f => !q || fold([f.title, f.name, f.artist, f.album].join(' ')).includes(q)).sort(by);
}
function renderLibFilters() {
  const count = {};
  for (const f of state.files) { const s = libSection(f); count[s] = (count[s] || 0) + 1; }
  if (state.filter === 'private' && !state.pv) state.filter = 'audio';
  if (state.filter !== 'private' && (!LIB_SECTIONS.some(([k]) => k === state.filter) || (!count[state.filter] && state.files.length))) state.filter = (LIB_SECTIONS.find(([k]) => count[k]) || ['audio'])[0];
  $('#libFilters').innerHTML = LIB_SECTIONS.filter(([k]) => count[k] || k === state.filter).map(([k, n]) =>
    `<button class="chip-btn ${k === state.filter ? 'on' : ''}" data-f="${k}" aria-pressed="${k === state.filter}">${n}<span class="cnt">${count[k] || 0}</span></button>`).join('') +
    `<button class="chip-btn lock-chip ${state.filter === 'private' ? 'on' : ''}" data-f="private" aria-pressed="${state.filter === 'private'}">${ic('lock')}Privado${state.pv ? '<span class="cnt">' + (state.privFiles || []).length + '</span>' : ''}</button>`;
  paintIcons($('#libFilters'));
}
function renderFiles() {
  renderLibFilters();
  const priv = state.filter === 'private', all = priv ? state.privFiles || [] : state.files, list = libList();
  $('#libEmpty').hidden = all.length > 0 || priv;
  $('#libTools').hidden = !all.length;
  $('#libInfo').innerHTML = priv
    ? `${ic('lock')} Carpeta privada · ${all.length} archivo${all.length === 1 ? '' : 's'}${all.length ? ' · ' + fmtSize(all.reduce((s, f) => s + f.size, 0)) : ''} <button class="link-btn" data-lib="lock">Cerrar con llave</button>${all.length ? '' : '<br>Mueve aquí archivos desde el menú ⋮ de cada uno: no salen en la biblioteca ni en la galería del teléfono.'}`
    : all.length ? esc(`${all.length} archivo${all.length === 1 ? '' : 's'} · ${fmtSize(all.reduce((s, f) => s + f.size, 0))}`) : '';
  if (priv) paintIcons($('#libInfo'));
  if (all.length && !list.length) { $('#libList').innerHTML = '<p class="muted small">Nada coincide con «' + esc($('#libQ').value.trim()) + '».</p>'; return; }
  const grid = store.get('libView', 'list') === 'grid' && state.filter !== 'audio', act = sel.on ? 'pick' : 'play';
  const lb = $('#libList'); lb.classList.toggle('lib-grid', grid); lb.classList.toggle('lib-vert', grid && state.filter === 'shorts'); lb.classList.toggle('lib-sel', sel.on);
  const vb = $('#libViewBtn'); vb.hidden = state.filter === 'audio'; const vi = vb.querySelector('i'); if (vi.dataset.icon !== (grid ? 'list' : 'grid')) { vi.dataset.icon = grid ? 'list' : 'grid'; delete vi.dataset.done; paintIcons(vb); } vb.setAttribute('aria-label', grid ? 'Ver en lista' : 'Ver en cuadrícula');
  lb.innerHTML = list.map((f, i) => { const on = sel.names.has(f.name), name = esc(f.title || cleanName(f.name)); return `
    <div class="item file ${window.player && window.player.current === f.name ? 'playing' : ''} ${on ? 'picked' : ''}" data-file="${esc(f.name)}">
      ${sel.on ? `<span class="fcheck" aria-hidden="true">${on ? ic('check') : ''}</span>` : ''}
      <button class="thumb lib-cover" data-act="${act}" data-i="${i}" aria-label="${sel.on ? (on ? 'Quitar de la selección: ' : 'Seleccionar: ') : 'Reproducir '}${name}" ${sel.on ? `aria-pressed="${on}"` : ''}>${coverOf(f) || f.kind === 'audio' ? coverImg(coverOf(f), fileArt(f)) : ic('video')}${f.kind === 'video' && f.duration ? `<span class="vdur">${fmtDur(f.duration)}</span>` : ''}<span class="lib-play">${ic('play')}</span></button>
      <button class="txt lib-txt" data-act="${act}" data-i="${i}" tabindex="-1" aria-hidden="true"><span class="t">${name}</span><span class="m">${esc([f.artist, f.album].filter(Boolean).join(' · '))}${f.artist || f.album ? '<br>' : ''}${f.ext.toUpperCase()} · ${fmtSize(f.size)}${f.duration ? ' · ' + fmtDur(f.duration) : ''}${f.lyrics ? ' · con letra' : ''}</span></button>
      ${sel.on ? '' : `<button class="round-btn ghost" data-act="more" data-file="${esc(f.name)}" aria-label="Más opciones de ${name}">${ic('more')}</button>`}
    </div>`; }).join('');
  paintSel();
  paintIcons($('#libList'));
}
// Reproducir desde Descargas (un solo archivo) o desde la Biblioteca (la lista visible queda como cola).
function play(name) {
  const list = libList(), i = list.findIndex(f => f.name === name);
  if (i >= 0) return player.playList(list, i);
  const f = state.files.find(x => x.name === name) || { name, title: cleanName(name), kind: /\.(mp3|m4a|opus|wav|ogg|aac|flac)$/i.test(name) ? 'audio' : 'video', artist: '' };
  player.playList([f], 0);
}

/* ============ reproductor propio (YouTube IFrame Player API, sin la interfaz de YouTube) ============ */
let yt = null, ytReady = null, wTimer = 0, wDur = 0, wVid = '';
function loadYT() {
  if (ytReady) return ytReady;
  return ytReady = new Promise((ok, fail) => {
    if (window.YT && YT.Player) return ok();
    window.onYouTubeIframeAPIReady = ok;
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { ytReady = null; fail(new Error('Sin conexión con YouTube')); };
    document.head.appendChild(s);
  });
}
const fmtClock = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function wState(msg) { const e = $('#wpState'); e.hidden = !msg; e.innerHTML = msg || ''; }
// Dos formas de ver el video con los mismos controles: el reproductor de YouTube incrustado, o el enlace directo
// (yt-dlp) en un <video> propio cuando YouTube no deja verlo incrustado, se atasca o pone anuncios.
let wMode = 'none', wWatchdog = 0, wFellBack = false;   // 'yt' | 'direct' | 'none'
// calidad elegida (vista directa unida con ffmpeg: el video empieza en wOff), repetir, subtítulos y modo cine
let wMux = null, wOff = 0, wSeekTo = -1, muxT = 0;
let wLoop = store.get('w.loop', false), wCC = store.get('w.cc', ''), wCine = store.get('w.cine', false), wQ = store.get('w.q', 'auto');
const wv2 = $('#wpVideo');
const W = {
  playing: () => (wMode === 'direct' ? !wv2.paused && !wv2.ended : wMode === 'yt' && yt && yt.getPlayerState && yt.getPlayerState() === 1),
  time: () => (wMode === 'direct' ? (wMux ? (wSeekTo >= 0 ? wSeekTo : wOff + wv2.currentTime) : wv2.currentTime) : wMode === 'yt' && yt && yt.getCurrentTime ? yt.getCurrentTime() : 0),
  dur: () => (wMode === 'direct' ? (wMux ? (state.info && state.info.duration) || 0 : wv2.duration || 0) : wMode === 'yt' && yt && yt.getDuration ? yt.getDuration() : 0),
  play: () => { if (window.player) player.pause(); wMode === 'direct' ? wv2.play().catch(() => {}) : wMode === 'yt' && yt && yt.playVideo(); },
  pause: () => { if (wMode === 'direct') wv2.pause(); else if (yt && yt.pauseVideo) try { yt.pauseVideo(); } catch { /* aún cargando */ } },
  seek: t => { wMode === 'direct' ? (wMux ? muxSeek(t) : (wv2.currentTime = t)) : wMode === 'yt' && yt && yt.seekTo(t, true); },
  muted: () => (wMode === 'direct' ? wv2.muted : !!(yt && yt.isMuted && yt.isMuted())),
  setMuted: m => { wv2.muted = m; if (yt && yt.mute) m ? yt.mute() : yt.unMute(); },
  setVolume: v => { wv2.volume = v / 100; if (yt && yt.setVolume) yt.setVolume(v); }
};
let wRate = +store.get('w.rate', 1) || 1;
function applyRate() {
  if (wMode === 'yt' && yt && yt.getPlaybackRate && yt.getPlaybackRate() !== wRate) yt.setPlaybackRate(wRate);
  if (wMode === 'direct' && wv2.playbackRate !== wRate) wv2.playbackRate = wRate;
}
function wPaint() {
  if (wMode === 'none') return;
  applyRate();   // cada video nuevo arranca a la velocidad elegida
  if (Date.now() - progT > 5000) { progT = Date.now(); saveProgress(); if (W.playing() && Date.now() - mediaT > 5000) videoMedia(); }
  const t = W.time(), d = wDur = W.dur() || wDur;
  if (document.activeElement !== $('#wpSeek')) $('#wpSeek').value = d ? Math.round(t / d * 1000) : 0;
  $('#wpSeek').style.setProperty('--p', (d ? t / d * 100 : 0) + '%');
  $('#wpTime').textContent = fmtClock(t) + ' / ' + fmtClock(d);
  $('#wpSeek').setAttribute('aria-valuetext', fmtClock(t) + ' de ' + fmtClock(d));
}
function wIcon() {
  const playing = W.playing();
  const pb = $('#pipPlay'); pb.innerHTML = ic(playing ? 'pause' : 'play'); pb.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir'); paintIcons(pb);
  const b = $('#wpPlay'); b.innerHTML = ic(playing ? 'pause' : 'play'); b.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir'); paintIcons(b);
  $('#wp').classList.toggle('paused', !playing);
  const bb = $('#wpBig'); bb.innerHTML = ic(playing ? 'pause' : 'play'); bb.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir'); paintIcons(bb);
  wpUi(true); pipAuto(); videoMedia();
}
function wMuteIcon() { const b = $('#wpMute'); b.innerHTML = ic(W.muted() ? 'mute' : 'volume'); paintIcons(b); }
function wReset() {   // deja el cuadro listo para mostrar otro video
  clearTimeout(wWatchdog); if (yt && yt.stopVideo) try { yt.stopVideo(); } catch { /* aún cargando */ }
  wv2.pause(); wv2.removeAttribute('src'); wv2.load(); wv2.hidden = true;
  wMux = null; wOff = 0; wSeekTo = -1; clearTimeout(muxT); clearTracks(); paintQ();
  $('#wp').classList.remove('poster', 'direct'); $('#ytHost').hidden = true; $('#wpPoster').hidden = true; wFellBack = false;
}
// sin vista previa posible: se muestra la miniatura y un aviso
function showPoster(src, msg) {
  wReset(); wVid = ''; wMode = 'none';
  $('#wp').classList.add('poster');
  $('#wpPoster').hidden = !src; if (src) $('#wpPoster').src = src;
  wState(msg ? esc(msg) : '');
}
// el enlace directo, en el <video> propio
function playDirect(stream, note, from) {
  const keep = from || 0;
  wReset(); wMode = 'direct'; wVid = 'direct:' + stream.url;
  $('#wp').classList.add('direct'); wv2.hidden = false;
  wv2.volume = +$('#wpVol').value / 100; wv2.src = stream.url;
  wv2.addEventListener('loadedmetadata', () => { if (keep > 1) wv2.currentTime = keep; }, { once: true });
  wState('<span class="spin"></span>Cargando…');
  W.play();
  if (note) toast(note);
}
// Si YouTube incrustado falla o no arranca en 9 segundos, se pasa al enlace directo (en cuanto se conozca).
let wPendingReason = '';
const ytBlocked = new Set();   // videos que YouTube ya no dejó ver incrustados: van directo a la vista directa
function fallBack(reason) {
  if (wMode !== 'yt' || wFellBack === true) return;
  if (!state.info) {   // aún no se conoce el enlace directo: se hará al llegar los datos (directReady)
    wFellBack = 'pending'; wPendingReason = reason;
    if (reason === 'error') wState('<span class="spin"></span>YouTube no deja ver este video aquí. Preparando la vista directa…');
    return;
  }
  const s = state.info.stream;
  if (reason === 'error' && wVid) ytBlocked.add(wVid);
  if (!s) { if (reason === 'error') wState('Este video no se puede ver aquí.<br>Puedes descargarlo y verlo desde tu biblioteca.'); return; }
  wFellBack = true;
  playDirect(s, 'YouTube no dejaba verlo aquí: se reproduce directo' + (s.height ? ' (' + s.height + 'p)' : ''), W.time());
}
function armWatchdog(id) {
  clearTimeout(wWatchdog);
  wWatchdog = setTimeout(() => { if (wVid === id && wMode === 'yt' && !(W.playing() && W.time() > 0.3)) fallBack('stall'); }, 9000);
}
async function playYouTube(id, duration, start = 0) {
  if (window.player) player.pause();   // no dos cosas sonando a la vez
  if (wVid === id && wMode !== 'none') { W.play(); return; }   // el mismo video otra vez: sigue donde iba
  wReset(); wVid = id; wMode = 'yt';
  $('#ytHost').hidden = false;
  wState('<span class="spin"></span>Cargando…'); $('#wpSeek').value = 0; $('#wpTime').textContent = '0:00 / ' + fmtClock(duration);
  if (ytBlocked.has(id)) return fallBack('error');
  try { await loadYT(); } catch (e) { return fallBack('error'); }   // sin la API de YouTube: vista directa
  if (wVid !== id) return;
  armWatchdog(id);
  ccDone = '';
  if (yt && yt.loadVideoById) { $('#ytHost').hidden = false; yt.loadVideoById(start > 1 ? { videoId: id, startSeconds: start } : id); return; }
  yt = new YT.Player('ytHost', {
    videoId: id, width: '100%', height: '100%',
    playerVars: { controls: 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: 1, fs: 0, iv_load_policy: 3, autoplay: 1, origin: location.origin, ...(start > 1 ? { start: Math.floor(start) } : {}) },
    events: {
      onReady: e => { e.target.setVolume(+$('#wpVol').value); if (wMode === 'yt') wState(''); wTimer = setInterval(wPaint, 250); wIcon(); },
      onStateChange: e => {
        if (wMode !== 'yt') { if (e.data === 1) yt.stopVideo(); return; }
        wState(e.data === 3 ? '<span class="spin"></span>' : ''); wIcon(); ytWait(e.data);
        if (e.data === 0 && wLoop) { yt.seekTo(0, true); yt.playVideo(); }   // repetir
        if (e.data === 1 && wCC && ccDone !== wVid) applyCC();            // los subtítulos se ponen al empezar a sonar
      },
      onError: () => fallBack('error')
    }
  });
}
// cuando llegan los datos del video: si estaba esperando para pasar al enlace directo, lo hace ya
function directReady() {
  if (wFellBack !== 'pending' || wMode !== 'yt') return;
  wFellBack = false;
  if (wPendingReason === 'error' || !(W.playing() && W.time() > 0.3)) fallBack(wPendingReason);   // si entretanto arrancó, se queda con YouTube
}
/* ---- calidad, subtítulos, repetir, modo cine y TV ---- */
let ccDone = '';
function afterInfo(info, r) {
  if (wMode === 'direct' && !wMux) addTracks();
  if (!$('#wpMenu').hidden) renderWpMenu();
  const qs = (info.mux && info.mux.heights) || [];
  if (wQ === 'auto' || !qs.length || wMux) return;
  // la calidad que elegiste la última vez (o la más cercana por debajo)
  const q = qs.filter(h => h <= +wQ).pop() || qs[0];
  playMux(q, Math.max(W.time(), r.start || 0));
}
function paintQ() { const b = $('#wpQ'); if (b) b.textContent = wMux ? (wMux.q >= 720 ? 'HD' : wMux.q + '') : ''; }
function playMux(q, t) {
  const m = state.info && state.info.mux;
  if (!m) return;
  if (window.player) player.pause();
  const vol = +$('#wpVol').value;
  wReset(); wMode = 'direct'; wMux = { key: m.key, q }; wOff = Math.max(0, Math.floor(t || 0)); wVid = 'mux:' + m.key + ':' + q;
  $('#wp').classList.add('direct'); wv2.hidden = false; wv2.volume = vol / 100;
  wv2.src = '/api/mux/' + m.key + '?h=' + q + '&t=' + wOff;
  addTracks(); paintQ();
  wState('<span class="spin"></span>Cargando ' + q + 'p…');
  W.play();
}
// Con una calidad elegida, buscar es pedir el video desde ese segundo; los toques seguidos se juntan en una sola petición.
function muxSeek(t) {
  const d = W.dur();
  wSeekTo = Math.max(0, Math.min(t, d ? d - 1 : t));
  clearTimeout(muxT);
  muxT = setTimeout(() => { if (wMux) playMux(wMux.q, wSeekTo); }, 400);
}
function setQuality(q) {
  wQ = q; store.set('w.q', q); closeWpMenu();
  const t = W.time(), info = state.info || {}, id = ytId((wCur && wCur.url) || '') || ytId(info.url || '');
  if (q !== 'auto') return playMux(+q, t);
  if (!wMux) return;
  if (id) { wReset(); wVid = ''; playYouTube(id, info.duration, t); }
  else if (info.stream) playDirect(info.stream, '', t);
}
wv2.addEventListener('ended', () => { if (wLoop && wMux) playMux(wMux.q, 0); });
wv2.addEventListener('playing', () => { wSeekTo = -1; });

// subtítulos: en la vista directa, pistas <track> con los de yt-dlp; en el reproductor de YouTube, los suyos
function clearTracks() { wv2.querySelectorAll('track').forEach(t => t.remove()); }
function addTracks() {
  clearTracks();
  for (const c of (state.info && state.info.captions) || []) {
    const t = document.createElement('track');
    t.kind = 'subtitles'; t.label = c.name; t.srclang = c.lang; t.src = c.url;
    wv2.appendChild(t);
  }
  applyCC();
}
function ccPick(langs) {   // el idioma elegido; si no está, español; si no, el primero
  const want = wCC || 'es';
  return langs.find(l => l === want) || langs.find(l => l.startsWith(want.slice(0, 2))) || langs.find(l => l.startsWith('es')) || langs[0] || '';
}
function applyCC() {
  $('#wpCC').classList.toggle('on', !!wCC); $('#wpCC').setAttribute('aria-pressed', !!wCC);
  if (wMode === 'direct') {
    const tracks = [...wv2.textTracks], lang = ccPick(tracks.map(t => t.language));
    tracks.forEach(t => { t.mode = wCC && t.language === lang ? 'showing' : 'disabled'; });
    return;
  }
  if (wMode !== 'yt' || !yt || !yt.loadModule) return;
  try {
    if (!wCC) { yt.unloadModule('captions'); yt.unloadModule('cc'); ccDone = ''; return; }
    yt.loadModule('captions'); ccDone = wVid;
    setTimeout(() => {
      try {
        const list = (yt.getOption('captions', 'tracklist') || []).map(t => t.languageCode);
        yt.setOption('captions', 'track', { languageCode: ccPick(list.length ? list : [wCC || 'es']) });
      } catch { /* sin subtítulos */ }
    }, 700);
  } catch { /* el reproductor aún carga */ }
}
function setCC(lang) {
  wCC = lang; store.set('w.cc', lang); if (lang) store.set('w.ccLang', lang);
  applyCC(); if (!$('#wpMenu').hidden) renderWpMenu();
  toast(lang ? 'Subtítulos activados' : 'Subtítulos desactivados');
}
$('#wpCC').addEventListener('click', () => setCC(wCC ? '' : store.get('w.ccLang', 'es')));

// repetir el video
function paintLoop() { $('#wpLoop').classList.toggle('on', wLoop); $('#wpLoop').setAttribute('aria-pressed', wLoop); wv2.loop = wLoop && !wMux; }
$('#wpLoop').addEventListener('click', () => { wLoop = !wLoop; store.set('w.loop', wLoop); paintLoop(); toast(wLoop ? 'Repetir el video: activado' : 'Repetir el video: desactivado'); });

// modo cine: colores y contraste más vivos y la luz del video alrededor (como el modo ambiente de YouTube)
function paintCine() { $('#wp').classList.toggle('cine', wCine); $('.watch-main').classList.toggle('cine', wCine); }
function setCine(on) { wCine = on; store.set('w.cine', on); paintCine(); }

// menú de calidad, subtítulos y modo cine
function renderWpMenu() {
  const info = state.info || {}, qs = (info.mux && info.mux.heights) || [], caps = info.captions || [];
  const cur = wMux ? String(wMux.q) : 'auto', ccNow = wCC ? ccPick(caps.map(c => c.lang)) : '';
  $('#wpMenu').innerHTML =
    '<div class="wm-sec"><span class="wm-label">Calidad</span><div class="wm-chips">' +
      ['auto', ...qs.slice().reverse()].map(q => '<button class="chip-btn ' + (String(q) === cur ? 'on' : '') + '" data-wq="' + q + '">' + (q === 'auto' ? 'Auto' : q + 'p' + (q >= 720 ? ' HD' : '')) + '</button>').join('') +
    '</div>' + (!state.info ? '<p class="muted small">Leyendo las calidades…</p>' : !qs.length ? '<p class="muted small">Este video no trae otras calidades.</p>' : '') + '</div>' +
    '<div class="wm-sec"><span class="wm-label">Subtítulos</span><div class="wm-chips"><button class="chip-btn ' + (!wCC ? 'on' : '') + '" data-wcc="">Desactivados</button>' +
      (caps.length ? caps : [{ lang: 'es', name: 'Español' }]).map(c => '<button class="chip-btn ' + (wCC && ccNow === c.lang ? 'on' : '') + '" data-wcc="' + esc(c.lang) + '">' + esc(c.name) + '</button>').join('') +
    '</div></div>' +
    '<div class="wm-sec"><span class="wm-label">Velocidad</span><div class="wm-chips">' + [0.5, 0.75, 1, 1.25, 1.5, 2].map(r => '<button class="chip-btn ' + (r === wRate ? 'on' : '') + '" data-wr="' + r + '">' + (r === 1 ? 'Normal' : String(r).replace('.', ',') + '×') + '</button>').join('') + '</div></div>' +
    '<div class="wm-sec"><label class="wm-switch"><input type="checkbox" id="wmCine"' + (wCine ? ' checked' : '') + '><span><b>Modo cine</b><small class="muted">Colores y contraste más vivos, con la luz del video alrededor</small></span></label></div>';
}
function closeWpMenu() { $('#wpMenu').hidden = true; $('#wpSet').setAttribute('aria-expanded', 'false'); }
$('#wpSet').addEventListener('click', e => {
  e.stopPropagation();
  if (!$('#wpMenu').hidden) return closeWpMenu();
  renderWpMenu(); $('#wpMenu').hidden = false; $('#wpSet').setAttribute('aria-expanded', 'true');
});
$('#wpMenu').addEventListener('click', e => {
  e.stopPropagation();
  const q = e.target.closest('[data-wq]'), c = e.target.closest('[data-wcc]'), r = e.target.closest('[data-wr]');
  if (r) { wRate = +r.dataset.wr; store.set('w.rate', wRate); applyRate(); renderWpMenu(); return toast(wRate === 1 ? 'Velocidad normal' : 'Velocidad ' + String(wRate).replace('.', ',') + '×'); }
  if (q) return setQuality(q.dataset.wq === 'auto' ? 'auto' : +q.dataset.wq);
  if (c) return setCC(c.dataset.wcc);
});
$('#wpMenu').addEventListener('change', e => { if (e.target.id === 'wmCine') setCine(e.target.checked); });

// ver en el TV: en el teléfono, duplicar la pantalla o abrir el video en la app de YouTube (que tiene Chromecast)
$('#wpTv').addEventListener('click', () => {
  const info = state.info || {}, id = ytId((wCur && wCur.url) || '') || ytId(info.url || ''), t = Math.floor(W.time());
  const url = id ? 'https://www.youtube.com/watch?v=' + id + (t > 2 ? '&t=' + t + 's' : '') : (wCur && wCur.url) || '';
  if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cast', url, title: $('#wTitle').textContent })); return; }
  if (wMode === 'direct' && wv2.remote && wv2.remote.prompt) return wv2.remote.prompt().catch(() => window.open(url, '_blank', 'noopener'));
  window.open(url, '_blank', 'noopener');
});
paintLoop(); paintCine();

/* ---- comentarios de YouTube ---- */
let cmTok = 0;
function resetComments() { $('#wComments').hidden = true; $('#wComments').classList.remove('open'); $('#cmHead').setAttribute('aria-expanded', 'false'); $('#cmList').innerHTML = ''; $('#cmCount').textContent = ''; }
const cmHtml = x => '<div class="cm">' +
  (x.avatar ? '<img class="cm-av" src="' + esc(x.avatar) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="cm-av"></span>') +
  '<div class="cm-body"><div class="cm-meta"><b>' + esc(x.author) + '</b>' + (x.owner ? '<span class="cm-badge">Autor</span>' : '') + (x.pinned ? '<span class="cm-badge">Fijado</span>' : '') + '<span class="muted">' + esc(x.time) + '</span></div>' +
  '<p class="cm-text">' + linkify(x.text) + '</p>' +
  '<div class="cm-foot muted small">' + (x.likes ? '<span>' + ic('thumb') + esc(x.likes) + '</span>' : '') + (x.replies && x.replies !== '0' ? '<span>' + esc(x.replies) + ' respuestas</span>' : '') + '</div></div></div>';
async function loadComments(id) {
  const tok = ++cmTok;
  resetComments();
  if (!id) return;
  try {
    const c = await api('/api/comments/' + id);
    if (tok !== cmTok) return;
    $('#wComments').hidden = false;
    if (c.disabled || !c.items.length) { $('#cmCount').textContent = 'Desactivados'; $('#cmList').innerHTML = '<p class="muted small">Los comentarios de este video están desactivados.</p>'; return; }
    $('#cmCount').textContent = c.count;
    $('#cmList').innerHTML = c.items.map(cmHtml).join('');
    paintIcons($('#cmList'));
  } catch { if (tok === cmTok) resetComments(); }
}
$('#cmHead').addEventListener('click', () => {
  const open = !$('#wComments').classList.contains('open');
  $('#wComments').classList.toggle('open', open); $('#cmHead').setAttribute('aria-expanded', open);
});

/* ---- Canción | Video: pasar entre una canción de la biblioteca y su video, en el mismo punto ---- */
// En la pantalla de reproducción, «Video» pone el videoclip en el lugar de la carátula, sin salir de la canción.
// - Si el archivo salió de ese mismo video, el video va en silencio siguiendo al audio (mismo sonido, sincronizado).
// - Si la canción era una pista de solo audio de YouTube Music, se busca su videoclip oficial y, en cuanto empieza a
//   verse, suena él desde el mismo punto (los botones de la pantalla y de la barra lo manejan mientras tanto).
// Se ve con el reproductor de YouTube; si el dueño no deja verlo incrustado (muchos videoclips oficiales), con el
// enlace directo en un <video>, como en la página del video. Mientras carga, la canción sigue sonando.
const npv = { on: false, mode: '', yt: null, kind: '', live: false, tok: 0, timer: 0, err: 0 };
const npMedia = () => $('#media');
const npBlocked = new Set();
const ytIdOf = u => { const m = String(u || '').match(/(?:[?&]v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/); return m ? m[1] : ''; };
function npvToggleUi(video) {
  $$('#npSongVideo [data-sv]').forEach(b => { const on = (b.dataset.sv === 'video') === video; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
}
const npvYtOk = () => npv.yt && typeof npv.yt.getCurrentTime === 'function';
// la caja toma la forma del video (16:9 o 4:3), con el mismo ancho que la barra de tiempo
function npvShape(ar) { $('#npVid').style.aspectRatio = ar && ar < 1.55 ? String(Math.max(1, ar)) : ''; }
// lo mismo para los dos reproductores
const NV = {
  el: () => $('#npDirect'),
  ok: () => npv.kind === 'direct' ? !!NV.el().getAttribute('src') : npv.kind === 'yt' && npvYtOk(),
  playing: () => npv.kind === 'direct' ? !NV.el().paused : [1, 3].includes(npv.yt.getPlayerState()),
  play: () => { if (npv.kind === 'direct') NV.el().play().catch(() => {}); else npv.yt.playVideo(); },
  pause: () => { try { if (npv.kind === 'direct') NV.el().pause(); else if (npvYtOk()) npv.yt.pauseVideo(); } catch { /* sin video */ } },
  time: () => npv.kind === 'direct' ? NV.el().currentTime || 0 : npv.yt.getCurrentTime() || 0,
  dur: () => npv.kind === 'direct' ? NV.el().duration || 0 : npv.yt.getDuration() || 0,
  seek: t => { if (npv.kind === 'direct') NV.el().currentTime = t; else npv.yt.seekTo(t, true); },
  rate: r => { try { if (npv.kind === 'direct') NV.el().playbackRate = r; else if (npv.yt.getPlaybackRate() !== r) npv.yt.setPlaybackRate(r); } catch { /* velocidad no admitida */ } },
  sound: () => {   // en silencio si sigue al audio (o aún no se ve); con su sonido si suena él
    const quiet = npv.mode !== 'own' || !npv.live, vol = npMedia().volume || 1;
    if (npv.kind === 'direct') { NV.el().muted = quiet; NV.el().volume = vol; }
    else if (npvYtOk()) { if (quiet) npv.yt.mute(); else { npv.yt.unMute(); npv.yt.setVolume(Math.round(vol * 100)); } }
  }
};
const ownLive = () => npv.on && npv.mode === 'own' && npv.live && NV.ok();
function npvIcon() {
  if (!ownLive()) return;
  const playing = NV.playing();
  $$('[data-pc="toggle"]').forEach(b => { b.innerHTML = ic(playing ? 'pause' : 'play'); b.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir'); paintIcons(b); });
  $('#np').classList.toggle('playing', playing);
}
function npvTick() {
  if (!npv.on || !NV.ok()) return;
  const m = npMedia();
  if (npv.mode === 'sync') {   // el video sigue al audio
    if (m.paused) { if (NV.playing()) NV.pause(); }
    else if (!NV.playing()) NV.play();
    if (Math.abs(NV.time() - m.currentTime) > 0.6) NV.seek(m.currentTime);
    NV.rate(m.playbackRate);
  } else if (ownLive()) {   // tiempos del videoclip en la pantalla y en la barra
    const t = NV.time(), d = NV.dur(), p = d ? t / d : 0;
    for (const id of ['#pbSeek', '#npSeek']) { const r = $(id); if (document.activeElement !== r) r.value = Math.round(p * 1000); r.style.setProperty('--p', p * 100 + '%'); }
    $('#npCur').textContent = fmtClock(t); $('#npDur').textContent = fmtClock(d); $('#pbTime').textContent = fmtClock(t) + ' / ' + fmtClock(d);
    npvIcon();
  }
}
// el video ya se ve: si es el videoclip con su sonido, la canción se pausa y él sigue desde donde iba la canción
function npvLive() {
  $('#np').classList.remove('mv-wait');
  if (npv.live || !npv.on) return;
  npv.live = true;
  if (npv.mode === 'own') {
    const m = npMedia();
    if (!m.paused) { const t = m.currentTime; player.pause(); NV.seek(t); } else NV.pause();
    NV.sound(); npvIcon();
  }
}
// enlace directo (yt-dlp) cuando YouTube no deja verlo incrustado
async function npvDirect(id, tok) {
  npBlocked.add(id); npv.kind = 'direct'; npv.live = false; $('#np').classList.add('mv-wait', 'mv-direct');
  try { if (npvYtOk()) npv.yt.stopVideo(); } catch { /* sin video */ }
  let info = null;
  try { info = await api('/api/info?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id)); } catch { /* sin conexión */ }
  if (tok !== npv.tok) return;
  if (!info || !info.stream) { toast('Este video no se puede ver aquí.'); return npvStop(true); }
  const v = NV.el();
  v.src = info.stream.url;
  v.addEventListener('loadedmetadata', () => {
    if (tok !== npv.tok) return;
    if (v.videoWidth && v.videoHeight) npvShape(v.videoWidth / v.videoHeight);
    v.currentTime = npMedia().currentTime || 0;
  }, { once: true });
  NV.sound(); NV.play();
}
async function npvStart(f) {
  const tok = ++npv.tok, np = $('#np'), m = npMedia();
  if (npv.mode === 'own' && npv.live && m.paused) m.play().catch(() => {});   // venía de un videoclip con su sonido: vuelve la canción
  npv.on = true; npv.mode = ''; npv.live = false; npvToggleUi(true); npvShape(0);
  np.classList.add('mv', 'mv-wait'); np.classList.remove('mv-direct'); $('#npVid').hidden = false;
  let r = null, why = '';
  try { r = await api('/api/music/mv?' + new URLSearchParams({ id: ytIdOf(f.url), title: f.title || cleanName(f.name), artist: f.artist || '' })); } catch (e) { why = e.message; }
  if (tok !== npv.tok) return;
  if (!r || !r.id) { toast(/videoclip/.test(why) ? why : 'Sin conexión: no se pudo buscar el video.'); return npvStop(true); }
  npv.mode = r.same ? 'sync' : 'own'; npvShape(r.aspect);
  clearInterval(npv.timer); npv.timer = setInterval(npvTick, 400);
  if (npBlocked.has(r.id) || r.embed === false) return npvDirect(r.id, tok);
  try { await loadYT(); } catch { return npvDirect(r.id, tok); }
  if (tok !== npv.tok) return;
  npv.kind = 'yt'; NV.el().removeAttribute('src');
  const start = Math.max(0, m.currentTime || 0);
  if (npvYtOk()) { npv.yt.loadVideoById({ videoId: r.id, startSeconds: start }); NV.sound(); return; }
  npv.yt = new YT.Player('npYtHost', {
    videoId: r.id, width: '100%', height: '100%',
    playerVars: { controls: 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: 1, fs: 0, iv_load_policy: 3, autoplay: 1, origin: location.origin, start: Math.floor(start) },
    events: {
      onReady: e => { NV.sound(); if (npv.on && npv.kind === 'yt') e.target.playVideo(); else e.target.pauseVideo(); },
      onStateChange: e => {
        if (!npv.on || npv.kind !== 'yt') { if (e.data === 1) e.target.pauseVideo(); return; }
        if (e.data === 1) npvLive();
        if (e.data === 0 && ownLive()) player.next();   // terminó el videoclip: la siguiente canción
        npvIcon();
      },
      onError: e => {
        npv.err = e.data;
        if (!npv.on || npv.kind !== 'yt') return;
        npvDirect(ytIdOf(npv.yt.getVideoUrl && npv.yt.getVideoUrl()) || r.id, npv.tok);
      }
    }
  });
}
function npvStop(resume) {
  const wasOwn = ownLive(), was = npv.on;
  let t = 0; try { if (NV.ok()) t = NV.time(); } catch { /* sin video */ }
  NV.pause();
  npv.on = false; npv.mode = ''; npv.kind = ''; npv.live = false; npv.tok++; clearInterval(npv.timer);
  NV.el().removeAttribute('src'); NV.el().load();
  $('#np').classList.remove('mv', 'mv-wait', 'mv-direct'); $('#npVid').hidden = true; npvToggleUi(false); npvShape(0);
  if (!was) return;
  const m = npMedia();
  if (wasOwn && resume) { const d = player.duration; player.resume(d ? Math.min(t, d - 1) : t); }
  else { m.dispatchEvent(new Event('pause')); m.dispatchEvent(new Event('timeupdate')); }   // repinta los botones de la canción
}
window.npLeave = resume => npvStop(resume);
// otra canción con «Video» puesto: su videoclip (si no tiene, vuelve la carátula)
window.npSongChanged = f => {
  if (!npv.on) return;
  if (!(f && f.kind === 'audio' && /youtube\.com|youtu\.be/.test(f.url || ''))) return npvStop(false);
  NV.pause();
  npv.live = false;   // la nueva canción suena hasta que se vea su videoclip
  npvStart(f);
};
$('#npSongVideo').addEventListener('click', e => {
  const b = e.target.closest('[data-sv]'), f = window.player && player.file;
  if (!b || !f) return;
  if (b.dataset.sv === 'video') { if (!npv.on) npvStart(f); }
  else if (npv.on) npvStop(true);
});
{
  const v = $('#npDirect');
  v.addEventListener('playing', () => { if (npv.kind === 'direct') npvLive(); });
  v.addEventListener('waiting', () => { if (npv.kind === 'direct' && ownLive()) $('#np').classList.add('mv-wait'); });
  ['play', 'pause'].forEach(ev => v.addEventListener(ev, () => { if (npv.kind === 'direct') npvIcon(); }));
  v.addEventListener('ended', () => { if (npv.kind === 'direct' && ownLive()) player.next(); });
}
// tocar el videoclip: pausa o sigue
$('#npVid').addEventListener('click', () => {
  if (!npv.on) return;
  if (ownLive()) { if (NV.playing()) NV.pause(); else NV.play(); }
  else player.toggle();
});
// con el videoclip sonando, reproducir/pausa y la barra de tiempo lo manejan a él
window.addEventListener('click', e => {
  if (!ownLive()) return;
  const b = e.target.closest('[data-pc="toggle"]'); if (!b) return;
  e.stopImmediatePropagation();
  if (NV.playing()) NV.pause(); else NV.play();
}, true);
window.addEventListener('input', e => {
  if (!ownLive() || !e.target.matches('#npSeek, #pbSeek')) return;
  e.stopImmediatePropagation();
  const d = NV.dur(); if (d) NV.seek(e.target.value / 1000 * d);
}, true);
$('#wSongVideo').addEventListener('click', e => {
  const b = e.target.closest('[data-sv]'), name = wCur && wCur.fromSong;
  if (!b || b.dataset.sv !== 'song' || !name) return;
  const t = W.time(); W.pause();
  show(state.from && state.from !== 'watch' ? state.from : 'library');
  if (player.current === name) player.resume(t); else { play(name); setTimeout(() => player.resume(t), 300); }
});

// Pausa el video de la página de video (p. ej. al poner música de la biblioteca) y cierra su ventanilla.
function stopWatch() { clearTimeout(wWatchdog); W.pause(); exitPip(); }

/* ============ ventanilla: el video sigue en una esquina al cambiar de pantalla ============ */
// El reproductor no se mueve de sitio en la página (si se moviera, el de YouTube se recargaría): solo cambia de forma
// con CSS y queda fijo abajo a la derecha, por encima de lo demás.
let pip = false;
function enterPip() {
  pip = true; $('#view-watch').classList.add('pip'); document.body.classList.add('has-pip');
  $('#pipTitle').textContent = $('#wTitle').textContent; wIcon();
}
function exitPip() { if (!pip) return; pip = false; $('#view-watch').classList.remove('pip'); document.body.classList.remove('has-pip'); }
$('#pipExpand').addEventListener('click', () => show('watch'));
$('#pipPlay').addEventListener('click', () => $('#wpPlay').click());
$('#pipClose').addEventListener('click', () => stopWatch());
wv2.addEventListener('playing', () => { wState(''); wIcon(); });
wv2.addEventListener('waiting', () => wState('<span class="spin"></span>'));
['play', 'pause', 'ended'].forEach(ev => wv2.addEventListener(ev, wIcon));
wv2.addEventListener('timeupdate', wPaint);
wv2.addEventListener('error', () => { if (wMode === 'direct' && wv2.getAttribute('src')) showPoster(state.info && state.info.thumbnail, 'No se pudo reproducir aquí. Puedes descargarlo y verlo desde tu biblioteca.'); });
$('#wp').addEventListener('keydown', e => {
  if (wMode === 'none' || e.target.matches('input')) return;
  const k = e.key, t = W.time();
  if (k === 'ArrowRight') W.seek(t + 5); else if (k === 'ArrowLeft') W.seek(t - 5);
  else if (k === 'f') $('#wpFull').click(); else if (k === 'm') $('#wpMute').click(); else return;
  e.preventDefault(); wPaint();
});
$('#wpPlay').addEventListener('click', () => { if (wMode === 'none') return; W.playing() ? W.pause() : W.play(); setTimeout(wIcon, 300); });
let tapSum = 0, tapSide = '', tapTimer = 0;
// Toques sobre el video: en el teléfono un toque muestra u oculta los controles y el doble toque a un lado salta
// 10 s (cada toque seguido del mismo lado, 10 más); con el ratón, un clic reproduce o pausa y el doble clic en el
// centro pone la pantalla completa. Con la pantalla bloqueada, solo aparece el candado.
let lastTap = { t: 0, side: '' }, singleT = 0, noClickUntil = 0;
const seekRun = { side: '', until: 0, sum: 0 };
$('#wpShield').addEventListener('click', e => {
  if (pip) return show('watch');
  if (!$('#wpMenu').hidden) return closeWpMenu();
  if (wMode === 'none' || Date.now() < noClickUntil) return;
  if ($('#wp').classList.contains('locked')) return flashUnlock();
  if (!e.detail) return $('#wpPlay').click();   // con el teclado (sin coordenadas)
  const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
  const side = x < 0.35 ? 'L' : x > 0.65 ? 'R' : 'C', now = Date.now();
  if (side !== 'C' && seekRun.side === side && now < seekRun.until) { clearTimeout(singleT); return seekTap(side); }
  if (now - lastTap.t < 320 && lastTap.side === side) {
    clearTimeout(singleT); lastTap.t = 0;
    if (side === 'C') return coarse ? $('#wpPlay').click() : toggleFull();
    return seekTap(side);
  }
  lastTap = { t: now, side };
  clearTimeout(singleT);
  singleT = setTimeout(() => {
    if (coarse) wpUi($('#wp').classList.contains('idle'));
    else { $('#wpPlay').click(); wpUi(true); }
  }, coarse ? 260 : 230);
});
function seekTap(side) {
  const now = Date.now();
  seekRun.sum = seekRun.side === side && now < seekRun.until ? seekRun.sum + 10 : 10;
  seekRun.side = side; seekRun.until = now + 750;
  const d = W.dur();
  W.seek(Math.max(0, Math.min(W.time() + (side === 'R' ? 10 : -10), d ? d - 0.5 : 1e9))); wPaint();
  const el = $(side === 'R' ? '#wpTapR' : '#wpTapL');
  el.querySelector('span').textContent = (side === 'R' ? '+' : '−') + seekRun.sum + ' s';
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => { $('#wpTapL').classList.remove('on'); $('#wpTapR').classList.remove('on'); }, 900);
}
$('#wpSeek').addEventListener('input', e => { if (wMode !== 'none' && wDur) { W.seek(e.target.value / 1000 * wDur); wPaint(); } });
$('#wpVol').addEventListener('input', e => { W.setVolume(+e.target.value); if (+e.target.value) W.setMuted(false); wMuteIcon(); });
$('#wpMute').addEventListener('click', () => { W.setMuted(!W.muted()); wMuteIcon(); });
$('#wpFull').addEventListener('click', () => toggleFull());
$('#btnWatchBack').addEventListener('click', () => show('browser'));
$('#btnLike').addEventListener('click', () => {
  if (!wCur) return;
  const item = histItem(state.info ? { ...wCur, title: state.info.title, channel: state.info.channel, thumbnail: state.info.thumbnail, duration: state.info.duration } : wCur);
  if (!item.title) return;
  const list = getLiked(), on = list.some(x => x.url === item.url);
  store.set('liked', on ? list.filter(x => x.url !== item.url) : [item, ...list].slice(0, 200));
  paintLike(); toast(on ? 'Quitado de Me gusta' : 'Guardado en Historial → Me gusta');
});
$('#btnShare').addEventListener('click', () => {
  const i = state.info || {}, w = wCur || {};
  shareLink({ url: i.url || w.url, title: i.title || w.title || $('#wTitle').textContent, thumbnail: i.thumbnail || w.thumbnail });
});
$('#btnSub').addEventListener('click', () => {
  const name = $('#wChannel').textContent; if (!name) return;
  const subs = getSubs(), on = subs.some(s => s.name === name);
  store.set('subs', on ? subs.filter(s => s.name !== name) : [...subs, { name, url: chan.url, avatar: chan.avatar }]);
  paintSub(); renderSubs(); toast(on ? 'Ya no sigues a ' + name : 'Siguiendo a ' + name + ': aparece en la fila de artistas del Inicio');
});
$('#btnMore').addEventListener('click', () => collapseDesc($('#descBox').classList.contains('open')));

/* ============ navegador integrado (solo app de escritorio) ============ */
const desktop = !!(window.tonea && window.tonea.isElectron);
let wv = null, wvReady = false;
const SITE_START = 'https://www.youtube.com';
const VIDEO_URL = /(youtube\.com\/(watch|shorts|live)|youtu\.be\/|vimeo\.com\/\d|tiktok\.com\/.*\/video\/|instagram\.com\/(reel|p|tv)\/|facebook\.com\/.*\/(videos|watch)|twitch\.tv\/(videos|\w+\/clip)|dailymotion\.com\/video|soundcloud\.com\/[^/]+\/[^/]+|x\.com\/.*\/status|twitter\.com\/.*\/status)/i;
const SITES = [['YouTube', 'https://www.youtube.com'], ['Vimeo', 'https://vimeo.com'], ['TikTok', 'https://www.tiktok.com'], ['Instagram', 'https://www.instagram.com'], ['Facebook', 'https://www.facebook.com'], ['SoundCloud', 'https://soundcloud.com'], ['X', 'https://x.com'], ['Twitch', 'https://www.twitch.tv']];
function normalizeAddress(v) {
  v = v.trim(); if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) && !/\s/.test(v)) return 'https://' + v;
  return 'https://www.google.com/search?q=' + encodeURIComponent(v);
}
let brBusy = false;
function updateBrowserButton() {
  const url = wv && wvReady ? wv.getURL() : '', ok = VIDEO_URL.test(url);
  $('#brDownloadText').textContent = brBusy ? 'Abriendo…' : ok ? 'Descargar este video' : 'Descargar de esta página';
}
function pauseBrowserMedia() {   // evita que el video siga sonando al salir del navegador
  if (wv && wvReady) wv.executeJavaScript('document.querySelectorAll("video,audio").forEach(m=>m.pause())').catch(() => {});
}
function updateNavState() {
  if (!wv || !wvReady) return;
  $('#brBack').disabled = !wv.canGoBack(); $('#brFwd').disabled = !wv.canGoForward();
  const url = wv.getURL(); if (document.activeElement !== $('#brUrl')) $('#brUrl').value = url === 'about:blank' ? '' : url;
  updateBrowserButton();
}
function ensureWebview(startUrl) {
  if (wv) return wv;
  wv = document.createElement('webview');
  wv.setAttribute('partition', 'persist:tonea-browser');
  wv.setAttribute('src', startUrl);
  wv.addEventListener('dom-ready', () => {
    wvReady = true;
    if (pendingNav) { const u = pendingNav; pendingNav = null; if (wv.getURL() !== u) wv.loadURL(u).catch(() => {}); }
    updateNavState();
  });
  ['did-navigate', 'did-navigate-in-page', 'did-stop-loading'].forEach(e => wv.addEventListener(e, updateNavState));
  wv.addEventListener('did-start-loading', () => $('#brReload').classList.add('on'));
  wv.addEventListener('did-stop-loading', () => $('#brReload').classList.remove('on'));
  wv.addEventListener('did-fail-load', ev => { if (ev.errorCode !== -3 && ev.isMainFrame) toast('No se pudo cargar la página.'); });
  $('#brFrame').appendChild(wv);
  return wv;
}
let pendingUrl = null, pendingNav = null;
function openSite(url) {
  if (!desktop) { window.open(url, '_blank', 'noopener'); return; }
  const existed = !!wv;
  pendingUrl = url; show('browser'); $('#brUrl').value = url;
  if (existed) { if (wvReady) wv.loadURL(url).catch(() => {}); else pendingNav = url; }   // -3 = carga interrumpida por otra: es normal
}
function fitBrowser() {
  $('#brNote').hidden = desktop; $('#brFrame').hidden = !desktop;
  $('#brDownload').hidden = !desktop; $('.browser-bar').hidden = !desktop;
  if (desktop && !wv) ensureWebview(pendingUrl || SITE_START);
  pendingUrl = null;
  paintIcons($('#view-browser'));
}

/* ============ cuenta ============ */
// (perfiles, PIN y Google: profiles.js)
// Enlace y QR para usar Tonea desde el teléfono (solo los da el servidor a este mismo PC: llevan la clave de acceso).
async function loadPhone() {
  const el = $('#phoneBody');
  let r;
  try { r = await api('/api/lan'); } catch { el.innerHTML = ''; return; }
  const head = '<h3>Usar desde el teléfono</h3>';
  const qr = (l, name) => `<figure class="qr"><div>${l.svg}</div><figcaption><code>${esc(l.url)}</code><span class="muted">${esc(name)}</span><button class="btn outline" data-copy="${esc(l.url)}">Copiar enlace</button></figcaption></figure>`;
  let html = head;
  // por Internet (túnel HTTPS de Cloudflare)
  const n = r.internet;
  if (n) {
    html += '<h4 class="ph-sub">' + ic('globe') + 'Por Internet (HTTPS)</h4>';
    if (n.url) html += '<p class="muted small">Funciona fuera de casa y con datos móviles. Ábrelo en el navegador del teléfono e instálalo (menú → <b>Instalar app</b>): así Tonea aparece al pulsar <b>Compartir</b> en YouTube.' +
      (n.mode === 'rapido' ? ' Esta dirección cambia cada vez que se abre Tonea; para una fija, mira el README.' : '') + '</p>' + qr(n, n.mode === 'rapido' ? 'Túnel rápido de Cloudflare' : 'Túnel de Cloudflare');
    else html += '<p class="muted small">' + (n.status === 'error' ? 'El túnel no se pudo abrir: ' + esc(n.error) + '. Se reintenta solo.' : 'Abriendo el túnel de Cloudflare…') + '</p>';
  }
  if (r.exposed) {
    html += (n ? '<h4 class="ph-sub">' + ic('home') + 'En la misma Wi-Fi</h4>' : '') + '<p class="muted small">En la app Tonea del teléfono ve a <b>Ajustes → Conectar con Tonea del PC</b> y escanea el código. Si hay varios, el primero suele ser tu Wi-Fi.</p>' + r.links.map(l => qr(l, l.name)).join('');
  }
  if (!r.exposed && !n) html += '<p class="muted small">Actívalo en <b>Ajustes → Este PC</b>: «Usar Tonea desde el teléfono» (en la misma Wi-Fi) o «Usar Tonea fuera de casa» (por internet, con HTTPS). Se aplica al reiniciar Tonea.</p><button class="btn outline" data-open-settings>' + ic('gear') + 'Abrir Ajustes</button>';
  el.innerHTML = html + '<div id="secBody" class="sec"></div>';
  paintIcons(el);
  if (n && !n.url && n.status !== 'off') { clearTimeout(phoneTimer); phoneTimer = setTimeout(() => { if (!$('#sheetAccount').hidden) loadPhone(); }, 2500); }
  loadSecurity();
}
let phoneTimer = 0;

/* ============ seguridad (solo en el PC) ============ */
// Lo que ha pasado con las cuentas (intentos fallidos, bloqueos, dispositivos nuevos), las sesiones abiertas fuera
// del PC y dos botones de emergencia: cerrar esas sesiones y cambiar la clave de acceso.
const SEC_EV = {
  'pin-incorrecto': ['PIN incorrecto', 'bad'], 'bloqueo-perfil': ['Perfil bloqueado por intentos', 'bad'], 'bloqueo-dispositivo': ['Dispositivo bloqueado por intentos', 'bad'],
  'clave-incorrecta': ['Clave de acceso incorrecta', 'bad'], 'bloqueo-clave': ['Dispositivo bloqueado (clave)', 'bad'], 'origen-bloqueado': ['Petición de otra web bloqueada', 'bad'],
  'dispositivo-nuevo': ['Dispositivo nuevo con la clave', ''], 'ytm-conectado': ['YouTube Music conectado', ''], 'entrada': ['Entrada en un perfil', ''], 'pin-cambiado': ['PIN cambiado', ''], 'perfil-borrado': ['Perfil borrado', ''],
  'sesiones-cerradas': ['Sesiones cerradas', ''], 'clave-cambiada': ['Clave de acceso cambiada', '']
};
const VIA = { internet: 'por Internet', wifi: 'por Wi-Fi', pc: 'en el PC' };
async function loadSecurity() {
  const el = $('#secBody'); if (!el) return;
  let r; try { r = await api('/api/security'); } catch { el.innerHTML = ''; return; }
  const when = t => new Date(t).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  const away = r.sessions.filter(x => x.via !== 'pc');
  const bad = r.log.filter(e => (SEC_EV[e.ev] || [])[1] === 'bad' && Date.now() - new Date(e.t) < 7 * 864e5).length;
  el.innerHTML = '<h3>' + ic('lock') + 'Seguridad</h3>' +
    (r.noPin.length && (r.exposed || r.tunnel) ? '<p class="sec-warn small">' + ic('alert') + 'Sin PIN: <b>' + r.noPin.map(esc).join(', ') + '</b>. Cualquiera con la clave de acceso puede entrar en ' + (r.noPin.length > 1 ? 'esos perfiles' : 'ese perfil') + '. Ponle un PIN en «Editar perfil».</p>' : '') +
    '<p class="muted small">' + (bad ? '<b class="sec-bad">' + bad + ' intento' + (bad > 1 ? 's' : '') + ' fallido' + (bad > 1 ? 's' : '') + '</b> en los últimos 7 días. ' : 'Ningún intento fallido en los últimos 7 días. ') +
    away.length + (away.length === 1 ? ' sesión' : ' sesiones') + ' abierta' + (away.length === 1 ? '' : 's') + ' fuera del PC.</p>' +
    (r.log.length ? '<details class="sec-log"><summary>Actividad reciente</summary><ul>' + r.log.slice(0, 15).map(e => {
      const [txt, cls] = SEC_EV[e.ev] || [e.ev, ''];
      return `<li class="${cls}"><b>${esc(txt)}${e.perfil ? ' · ' + esc(e.perfil) : ''}</b><small class="muted">${when(e.t)} · ${esc(VIA[e.via] || '')}${e.ip && e.via !== 'pc' ? ' · ' + esc(e.ip) : ''}</small></li>`;
    }).join('') + '</ul></details>' : '') +
    '<div class="sec-acts">' + (away.length ? '<button class="btn outline" data-sec="logout">Cerrar las sesiones de otros dispositivos</button>' : '') +
    ((r.exposed || r.tunnel) && !r.fixedKey ? '<button class="btn outline danger" data-sec="newkey">Cambiar la clave de acceso</button>' : '') + '</div>';
  paintIcons(el);
}
$('#phoneBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-sec]'); if (!b) return;
  if (b.dataset.sec === 'logout') {
    if (!(await uiConfirm({ title: 'Cerrar las otras sesiones', text: 'Los teléfonos y otros dispositivos tendrán que volver a elegir perfil (y escribir su PIN). Este PC sigue como está.', ok: 'Cerrar sesiones', icon: 'lock' }))) return;
    try { const r = await api('/api/security/logout-others', { method: 'POST' }); toast(r.closed + (r.closed === 1 ? ' sesión' : ' sesiones') + ' cerrada' + (r.closed === 1 ? '' : 's')); } catch (er) { toast(er.message); }
  } else {
    if (!(await uiConfirm({ title: 'Cambiar la clave de acceso', text: 'Úsalo si crees que alguien más tiene tu enlace o tu código QR. Todos los teléfonos dejarán de entrar hasta que vuelvan a escanear el código nuevo.', ok: 'Cambiar la clave', danger: true, icon: 'lock' }))) return;
    try { await api('/api/security/new-key', { method: 'POST' }); toast('Clave cambiada: vuelve a escanear el código en tus teléfonos'); } catch (er) { toast(er.message); }
  }
  loadPhone();
});
$('#phoneBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  toast((await copyText(b.dataset.copy)) ? 'Enlace copiado' : 'No se pudo copiar');
});

/* ============ eventos ============ */
document.addEventListener('click', async ev => {
  const t = ev.target.closest('button, a, [data-go], [data-open]'); if (!t) return;
  if (t.dataset.open) { ev.preventDefault(); return openSite(t.dataset.open); }
  if (t.id === 'btnInfoRetry') { $('#dlState').innerHTML = '<span class="spin"></span>Leyendo formatos disponibles…'; return loadInfo(wCur); }
  if (t.dataset.go) return show(t.dataset.go);
  if (t.dataset.view) return show(t.dataset.view);
  if (t.dataset.watch) { const [name, i] = t.dataset.watch.split(':'), r = lists[name][+i]; if (r) return openWatch(r, currentView === 'watch' ? undefined : currentView); }
  if (t.dataset.dlopt) { const [name, i] = t.dataset.dlopt.split(':'), r = (lists[name] || [])[+i]; if (r) return openGrabFor(r); }
  if (t.dataset.cmenu) { const [name, i] = t.dataset.cmenu.split(':'), r = (lists[name] || [])[+i]; if (r) return cardMenu(r); }
  if (t.dataset.jall) return jobsAll(t.dataset.jall);
  if (t.dataset.status !== undefined) return openStatuses();
  if (t.dataset.short) { const [name, i] = t.dataset.short.split(':'); return openShorts(lists[name] || [], +i); }
  if (t.dataset.shgrab) { const [name, i] = t.dataset.shgrab.split(':'), r = (lists[name] || [])[+i]; if (r) return window.toneaShared(r.url); }
  if (t.dataset.shlink !== undefined) return openSheet('account', true);
  if (t.dataset.shscroll) { const row = t.parentNode.querySelector('.shorts-row'); return row.scrollBy({ left: +t.dataset.shscroll * row.clientWidth * 0.85, behavior: 'smooth' }); }
  if (t.dataset.feed) { if (currentView !== feedView()) show(feedView()); return runFeed(t.dataset.feed); }
  if (t.dataset.asearch) { inp.value = t.dataset.asearch; $('#btnClear').hidden = false; return search(t.dataset.asearch, 'song'); }
  const item = attr => { const [name, i] = t.dataset[attr].split(':'); return (lists[name] || [])[+i]; };
  // descarga rápida del audio de un video del inicio
  if (t.dataset.qv) { const r = item('qv'); if (r) return quickAudio([{ url: r.url, title: r.title, artists: r.channel ? [r.channel] : [], thumbnail: r.thumbnail }]); }
  if (t.id === 'btnGoDl' && phoneUi()) return openDl(true);
  if (t.id === 'btnGoDl') { const d = $('.dl'); d.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return (($('#btnDownload:not([hidden])') || $('#tabVideo')) || d).focus({ preventScroll: true }); }
  if (t.id === 'artistMore') return $('#artistRow').scrollBy({ left: $('#artistRow').clientWidth * 0.8, behavior: 'smooth' });
  if (t.dataset.song) { const s = item('song'); if (s) return openWatch(songToWatch(s), currentView === 'watch' ? undefined : currentView); }
  if (t.dataset.qdl) { const s = item('qdl'); if (s) return quickAudio([s]); }
  if (t.dataset.album) { const a = item('album'); if (a) return openAlbum(a.id); }
  if (t.dataset.ytm === 'login' && canYtmLogin()) return window.toneaYtmLogin();
  if (t.dataset.artist) { const a = item('artist'); if (a) return openArtist(a.id); }
  if (t.dataset.st) return lastQuery && search(lastQuery, t.dataset.st);
  if (t.dataset.alfmt) { state.af = t.dataset.alfmt; return renderAlbumFmt(); }
  if (t.dataset.back !== undefined) return show(state.back && !['album', 'artist'].includes(state.back) ? state.back : 'home');
  if (t.dataset.fmt) { state[state.kind === 'video' ? 'vf' : 'af'] = t.dataset.fmt; return renderOptions(); }
  if (t.dataset.q) { state[state.kind === 'video' ? 'vq' : 'aq'] = Number(t.dataset.q); return renderOptions(); }
  if (t.dataset.theme) { theme.id = t.dataset.theme; applyTheme(); return renderThemeSheet(); }
  if (t.dataset.f) {
    if (t.dataset.f === 'private') return state.pv ? (state.filter = 'private', loadPrivFiles()) : openPrivate();
    state.filter = t.dataset.f; store.set('libSection', state.filter); return renderFiles();
  }
  if (t.dataset.lib === 'lock') { lockPrivate(); return toast('Carpeta privada cerrada'); }
  if (t.dataset.h) { state.hist = t.dataset.h; return renderHistory(); }
  const act = t.dataset.act;
  if (act === 'play') return t.dataset.i !== undefined ? player.playList(libList(), +t.dataset.i) : play(t.dataset.file);
  if (act === 'sync-run' || act === 'sync-del') {
    const id = t.closest('[data-sync]').dataset.sync;
    try {
      if (act === 'sync-del') { await api('/api/synced/' + id, { method: 'DELETE' }); toast('La lista ya no se mantendrá descargada (lo bajado se queda)'); }
      else { t.disabled = true; const r = await api('/api/synced/' + id + '/run', { method: 'POST' }); toast(r.added ? r.added + ' canciones nuevas en cola' : 'La lista ya estaba al día'); loadJobs(); }
    } catch (e) { toast(e.message); }
    return loadSynced();
  }
  if (act === 'delete') {
    const nm = t.dataset.file.replace(/\.[^.]+$/, '');
    if (!(await uiConfirm({ title: 'Eliminar del disco', text: '«' + nm + '» se borrará de tu carpeta de descargas. No se puede deshacer.', ok: 'Eliminar', danger: true }))) return;
    try { await api('/api/files/' + encodeURIComponent(t.dataset.file), { method: 'DELETE' }); toast('Archivo eliminado'); loadFiles(); } catch (e) { toast(e.message); }
    return;
  }
  if (act === 'retry') {
    try { await api('/api/jobs/' + t.closest('[data-job]').dataset.job + '/retry', { method: 'POST' }); toast('Reintentando descarga'); loadJobs(); } catch (e) { toast(e.message); }
    return;
  }
  if (act === 'pause' || act === 'resume') {
    try { await api('/api/jobs/' + t.closest('[data-job]').dataset.job + '/' + act, { method: 'POST' }); toast(act === 'pause' ? 'Descarga en pausa' : 'Descarga reanudada'); loadJobs(); } catch (e) { toast(e.message); }
    return;
  }
  if (act === 'more') return fileMenu(t.dataset.file);
  if (act === 'pick') { const f = libList()[+t.dataset.i]; if (f) { sel.names.has(f.name) ? sel.names.delete(f.name) : sel.names.add(f.name); renderFiles(); } return; }
  if (act === 'cancel' || act === 'remove') {
    const id = t.closest('[data-job]').dataset.job;
    try { await api('/api/jobs/' + id, { method: 'DELETE' }); loadJobs(); } catch (e) { toast(e.message); }
  }
});

$('#btnMenu').addEventListener('click', () => setWide(!$('#app').classList.contains('wide')));
$('#btnTheme').addEventListener('click', () => openSheet('settings', true));
$('#btnAccount').addEventListener('click', () => openSheet('account', true));
// la ✕ de cada panel lo cierra (antes solo la tenían Tema y Cuenta: Ajustes, Compartir, Descargar y el menú de acciones
// solo se cerraban tocando fuera o con Esc)
for (const k of Object.keys(SHEETS)) { const b = $(SHEETS[k][1]); if (b) b.addEventListener('click', () => openSheet(k, false)); }
$('#overlay').addEventListener('click', closeSheets);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('#np').hidden && !$('#np').classList.contains('pip')) player.collapse(); else closeSheets(); }
  else if (e.key === '/' && !e.target.matches('input, textarea')) { e.preventDefault(); $('#inpSearch').focus(); }
});
// opciones de descarga: se guardan al cambiarlas
[['#optCover', 'cover'], ['#optLyrics', 'lyrics'], ['#optSponsor', 'sponsor'], ['#optAlbum', 'album']].forEach(([sel, k]) => $(sel).addEventListener('change', e => { saveOpt(k, e.target.checked); if (k === 'album') renderOptions(); }));
$('#btnAlbumDl').addEventListener('click', () => { const a = state.album; if (a) quickAudio(a.tracks, 'Álbum «' + a.title + '» (' + a.tracks.length + ' canciones)'); });

// navegador integrado
$('#brBack').addEventListener('click', () => wv && wv.canGoBack() && wv.goBack());
$('#brFwd').addEventListener('click', () => wv && wv.canGoForward() && wv.goForward());
$('#brReload').addEventListener('click', () => wv && wvReady && wv.reload());
$('#brClose').addEventListener('click', () => show('explore'));
$('#brForm').addEventListener('submit', e => { e.preventDefault(); const u = normalizeAddress($('#brUrl').value); if (u) { $('#brUrl').blur(); openSite(u); } });
$('#brDownload').addEventListener('click', () => {
  const u = wv && wvReady ? wv.getURL() : ''; if (!u || u === 'about:blank') return toast('Abre primero la página del video.');
  pauseBrowserMedia(); openWatch({ url: u }, 'browser');
});
$('#brOpenExternal').addEventListener('click', () => window.open(SITE_START, '_blank', 'noopener'));

$('#tabVideo').addEventListener('click', () => { state.kind = 'video'; renderOptions(); });
$('#tabAudio').addEventListener('click', () => { state.kind = 'audio'; renderOptions(); });
$('#btnDownload').addEventListener('click', () => startDownload(false));
$('#btnDownloadAll').addEventListener('click', () => startDownload(true));
$('#btnUpdYtdlp').addEventListener('click', async e => {
  const b = e.currentTarget; b.disabled = true; b.textContent = 'Buscando…';
  try { toast((await api('/api/ytdlp/update', { method: 'POST' })).message); } catch (err) { toast(err.message); }
  finally { b.disabled = false; b.textContent = 'Buscar actualización de yt-dlp'; loadHealth(); }
});
$('#btnClearHist').addEventListener('click', () => { store.set('recent', []); renderHistory(); });

// barra superior: busca, o abre el video si es un enlace
const inp = $('#inpSearch');
inp.addEventListener('input', () => { $('#btnClear').hidden = !inp.value; askSuggest(); });
inp.addEventListener('focus', askSuggest);
inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) closeSuggest(); }, 120));
inp.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); moveSuggest(e.key === 'ArrowDown' ? 1 : -1); }
  else if (e.key === 'Escape' && !sugBox.hidden) { e.preventDefault(); e.stopPropagation(); inp.value = sugTyped || inp.value; closeSuggest(); }
});
sugBox.addEventListener('mousedown', e => e.preventDefault());   // que la barra no pierda el foco al tocar la lista
sugBox.addEventListener('click', e => {
  const del = e.target.closest('[data-sdel]'), fill = e.target.closest('[data-sfill]'), li = e.target.closest('[data-si]');
  if (del) { const q = sugItems[+del.dataset.sdel].q; store.set('searches', recentSearches().filter(x => x !== q)); return askSuggest(); }
  if (fill) { inp.value = sugItems[+fill.dataset.sfill].q + ' '; $('#btnClear').hidden = false; inp.focus(); return askSuggest(); }
  if (li) pickSuggest(sugItems[+li.dataset.si].q);
});
$('#btnClear').addEventListener('click', () => { inp.value = ''; $('#btnClear').hidden = true; inp.focus(); });
$('#formSearch').addEventListener('submit', e => { e.preventDefault(); submitBar(inp.value); });
// Inicio del teléfono: solo el logo y la búsqueda
$('#heroSearch').addEventListener('submit', e => { e.preventDefault(); const v = $('#heroInp').value.trim(); if (!v) return; inp.value = v; $('#btnClear').hidden = false; $('#heroInp').blur(); submitBar(v); });
$('#heroPaste').addEventListener('click', () => $('#btnPaste').click());
$('#btnPaste').addEventListener('click', async () => {
  try {
    const txt = (await navigator.clipboard.readText()).trim();
    if (!txt) return toast('El portapapeles está vacío. Copia primero un enlace.');
    inp.value = txt; $('#btnClear').hidden = false; submitBar(txt);
  } catch { toast('No pude leer el portapapeles. Pega el enlace en la barra (Ctrl+V).'); inp.focus(); }
});
// ofrece el enlace copiado (si el navegador deja leer el portapapeles sin preguntar)
let clipUrl = '';
async function checkClip() {
  const chip = $('#pasteChip');
  try {
    if (currentView !== 'home' || document.hidden) return;
    const t = (await navigator.clipboard.readText()).trim();
    const u = /^https?:\/\/\S+$/i.test(t) ? new URL(t) : null;
    if (!u || t === store.get('lastClip', '')) { chip.hidden = true; return; }
    clipUrl = t; $('#pasteHost').textContent = u.hostname.replace(/^www\./, ''); chip.hidden = false;
  } catch { chip.hidden = true; }
}
$('#pasteChip').addEventListener('click', () => { store.set('lastClip', clipUrl); $('#pasteChip').hidden = true; openWatch({ url: clipUrl }, 'home'); });
addEventListener('focus', checkClip); document.addEventListener('visibilitychange', checkClip);

/* ============ Descargar con Tonea (menú Compartir del teléfono) ============ */
// La app de Android llama a window.toneaShared con lo compartido (texto con un enlace). Se elige video o audio y la
// calidad, y se descarga en segundo plano (la app avisa con una notificación al terminar).
let grab = null;
window.toneaShared = text => {
  const m = String(text || '').match(/https?:\/\/[^\s<>"']+/);
  if (!m) return toast('No encontré un enlace en lo que compartiste.');
  const url = m[0].replace(/[),.;!?]+$/, '');
  grab = { url, info: null, error: '', kind: /music\.youtube\.com|soundcloud\.com/.test(url) ? 'audio' : 'video', q: store.get('grab.q', 720), aq: store.get('grab.aq', 192) };
  openSheet('grab', true);
  loadGrab(grab);
};
async function loadGrab(g) {
  try {
    const info = await api('/api/info?url=' + encodeURIComponent(g.url));
    if (grab !== g) return;
    g.info = info;
    if (!info.heights.length && !info.hasVideo) g.kind = 'audio';
    const hs = grabHeights(info);
    if (hs.length && !hs.includes(g.q)) g.q = hs.filter(h => h <= g.q).pop() || hs[0];
  } catch (e) { if (grab !== g) return; g.error = e.message; }
  if (grab === g && !$('#sheetGrab').hidden) renderGrab();
}
const grabHeights = info => [...new Set(info.heights.map(h => [144, 240, 360, 480, 720, 1080, 1440].find(q => h <= q) || 1440))].filter(h => h >= 240);
function renderGrab() {
  const g = grab, box = $('#grabBody');
  if (!g) { box.innerHTML = ''; return; }
  const i = g.info, pre = g.pre || {}, thumb = (i && i.thumbnail) || pre.thumbnail || '';
  const head = '<div class="share-prev">' + (thumb ? '<img src="' + esc(thumb) + '" alt="" referrerpolicy="no-referrer">' : '<span class="grab-ph">' + ic('link') + '</span>') +
    '<span><b>' + esc((i && i.title) || pre.title || 'Leyendo el enlace…') + '</b><small class="muted">' + esc((i && [i.channel, i.site].filter(Boolean).join(' · ')) || pre.channel || g.url) + '</small></span></div>';
  if (g.error) { box.innerHTML = head + '<p class="error">' + esc(g.error) + '</p><button class="btn outline" data-grab="retry">Reintentar</button>'; paintIcons(box); return; }
  if (!i) { box.innerHTML = head + '<p class="muted small"><span class="spin"></span>Leyendo formatos disponibles…</p>'; paintIcons(box); return; }
  const hs = grabHeights(i), video = g.kind === 'video';
  box.innerHTML = head +
    (hs.length || i.hasVideo ? '<div class="segmented grab-kind" role="tablist" aria-label="Video o audio"><button role="tab" data-grab="video" class="' + (video ? 'on' : '') + '" aria-selected="' + video + '">Video</button><button role="tab" data-grab="audio" class="' + (!video ? 'on' : '') + '" aria-selected="' + !video + '">Audio (MP3)</button></div>' : '') +
    '<span class="label">Calidad</span><div class="wm-chips">' +
    (video ? (hs.length ? hs : [720]).map(h => '<button class="chip-btn ' + (h === g.q ? 'on' : '') + '" data-grabq="' + h + '">' + h + 'p' + (h >= 720 ? ' HD' : '') + '</button>').join('')
           : [128, 192, 320].map(q => '<button class="chip-btn ' + (q === g.aq ? 'on' : '') + '" data-grabaq="' + q + '">' + q + ' kbps</button>').join('')) +
    '</div><button class="btn primary grab-go" data-grab="go">' + ic('download') + 'Descargar ' + (video ? 'video' : 'MP3') + '</button>' +
    '<button class="btn outline" data-grab="watch">Ver en Tonea</button>' +
    '<p class="muted small">Se descarga en segundo plano: puedes volver a la otra app. Te avisamos con una notificación al terminar.</p>';
  paintIcons(box);
}
$('#grabBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-grab], [data-grabq], [data-grabaq]'), g = grab;
  if (!b || !g) return;
  if (b.dataset.grabq) { g.q = +b.dataset.grabq; store.set('grab.q', g.q); return renderGrab(); }
  if (b.dataset.grabaq) { g.aq = +b.dataset.grabaq; store.set('grab.aq', g.aq); return renderGrab(); }
  const act = b.dataset.grab;
  if (act === 'retry') { g.error = ''; renderGrab(); return loadGrab(g); }
  if (act === 'video' || act === 'audio') { g.kind = act; return renderGrab(); }
  if (act === 'watch') { openSheet('grab', false); return openWatch({ url: g.info.url || g.url, title: g.info.title, channel: g.info.channel, thumbnail: g.info.thumbnail, duration: g.info.duration }, currentView); }
  if (act === 'go') {
    const i = g.info, video = g.kind === 'video', o = dlOpts();
    b.disabled = true;
    try {
      await api('/api/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        url: i.url || g.url, title: i.title, thumbnail: i.thumbnail, kind: g.kind, format: video ? 'mp4' : 'mp3', quality: video ? g.q : g.aq,
        cover: o.cover, lyrics: o.lyrics, sponsor: false, subs: video && !!o.subs }) });
      openSheet('grab', false); grab = null;
      toast('Descargando en segundo plano: ' + (i.title || 'tu ' + (video ? 'video' : 'canción')));
      loadJobs();
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'download-started' }));
    } catch (err) { b.disabled = false; toast(err.message); }
  }
});

/* ============ Inicio minimalista en el teléfono ============ */
// En el teléfono, Inicio es solo el logo y la búsqueda; tus recomendaciones, las categorías y Música pasan a Explorar
// (arriba, mientras no busques nada).
const feedView = () => (heroMode ? 'explore' : 'home');
function exploreResults(on) {
  const box = $('#exploreFeed');
  if (!heroMode || !box) return;
  box.hidden = on;
  $('#searchTitle').closest('.panel').hidden = !on;
}
if (heroMode) {
  document.body.classList.add('hero', 'at-home');
  $('#homeHero').hidden = false;
  const box = document.createElement('div');
  box.id = 'exploreFeed'; box.className = 'explore-feed';
  for (const el of [$('#artistBox'), $('#cats'), $('#view-home > .hsec:not(#songsBox)'), $('#songsBox')]) if (el) box.appendChild(el);
  $('#view-explore').prepend(box);
  exploreResults(false);
}

/* ============ arranque ============ */
$('#sitesGrid').innerHTML = SITES.map(([n, u]) => `<button class="site" data-open="${u}"><b>${n[0]}</b>${n}</button>`).join('');
if (!desktop) $('#sitesHint').textContent = 'Se abren en otra pestaña: copia el enlace del video y pégalo en la barra de arriba. (Para abrirlos dentro de Tonea usa la app de escritorio.)';
applyTheme(); renderCats(); renderSubs(); paintIcons(); initProfiles(); loadAccount();
setWide(store.get('wide', true));
booted = true; checkClip();
runFeed('trend'); loadSongCards();
setInterval(loadJobs, 1200); loadJobs(); loadFiles();
const startView = location.hash.slice(1);
if (['home', 'explore', 'downloads', 'library', 'history', 'browser'].includes(startView) && !(startView === 'browser' && !desktop)) show(startView);
function loadHealth(warn) {
  return api('/api/health').then(h => {
    $('#ytdlpInfo').textContent = h.ytdlp ? 'yt-dlp ' + h.ytdlpVersion + (h.updating ? ' (actualizando…)' : '') + (h.cookies ? ' · cookies: ' + h.cookies : '') : 'yt-dlp no está instalado';
    if (warn && (!h.ytdlp || !h.ffmpeg)) toast('Faltan herramientas: ejecuta "npm run setup".');
  }).catch(() => {});
}
loadHealth(true);

/* ============ Shorts: estante de miniaturas verticales y visor a pantalla completa ============ */
// Como en YouTube, los Shorts no se ven como un video más: el estante (y el apartado «Shorts») muestra miniaturas
// verticales que se deslizan de lado, y al tocar una se abre el visor: un short por pantalla, que se repite, con los
// botones a un lado y el canal y el título abajo. El siguiente sale al deslizar hacia arriba (o con las flechas, la
// rueda del ratón o el teclado) y no se acaban: son la cadena de shorts relacionados que usa YouTube.
function isShort(r) { return !!(r && (r.short || /youtube\.com\/shorts\//.test(r.url || ''))); }
function shortId(r) { return ytId(r.url) || (/^[\w-]{11}$/.test(r.id || '') ? r.id : ''); }
const shortPoster = (r, cls) => { const id = shortId(r); return '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="' + esc(r.thumbnail || 'https://i.ytimg.com/vi/' + id + '/frame0.jpg') + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=\'https://i.ytimg.com/vi/' + esc(id) + '/hqdefault.jpg\'">'; };
function shortCards(name, items) {
  lists[name] = items;
  return items.map((r, i) => '<div class="shcard">' +
    '<button class="shthumb" data-short="' + name + ':' + i + '" aria-label="Ver el short ' + esc(r.title) + '">' + shortPoster(r) + (r.fresh ? '<span class="sh-new">Nuevo</span>' : '') + '</button>' +
    '<div class="shmeta"><button class="shtxt" data-short="' + name + ':' + i + '" tabindex="-1" aria-hidden="true"><span class="t">' + esc(r.title) + '</span>' +
    (r.views ? '<span class="m">' + fmtCount(r.views) + ' vistas</span>' : r.channel ? '<span class="m">' + esc(r.channel) + '</span>' : '') + '</button>' +
    '<button class="shmore" data-shgrab="' + name + ':' + i + '" aria-label="Descargar ' + esc(r.title) + '" title="Descargar">' + ic('download') + '</button></div></div>').join('');
}
function shelfArrows(row) {
  const w = row.parentNode, max = row.scrollWidth - row.clientWidth - 4;
  w.querySelector('.prev').hidden = row.scrollLeft <= 4;
  w.querySelector('.next').hidden = row.scrollLeft >= max;
}
document.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('shorts-row')) shelfArrows(e.target); }, true);
// Estante de Shorts dentro del feed (después de la primera tanda de videos). En «Para ti» son los tuyos: los de tu
// inicio de YouTube y los últimos de tus suscripciones (Google vinculado) o de los canales que sigues en Tonea; en las
// demás categorías, los del buscador de YouTube para esa categoría.
let shelfTok = 0;
const mineSubs = () => getSubs().filter(s => s.url).map(s => s.url).slice(0, 20).join('|');
const shortsTitle = src => src === 'subs' ? 'Shorts de tus suscripciones' : src === 'home' ? 'Shorts para ti' : 'Shorts';
async function addShortsShelf(key, q, fromFeed) {
  const tok = ++shelfTok, items = [], seen = new Set(), mine = key === 'trend';
  const add = r => { const id = shortId(r); if (id && !seen.has(id)) { seen.add(id); items.push({ ...r, id }); } };
  (fromFeed || []).forEach(add);
  let src = fromFeed && fromFeed.length ? 'home' : 'search';
  try {
    const r = await api('/api/shorts?' + new URLSearchParams(mine ? { mine: 1, q: 'shorts', subs: mineSubs() } : { q: key.startsWith('sub:') ? q + ' shorts' : q }));
    if (mine && r.source !== 'search') src = src === 'home' ? 'home' : r.source;
    r.items.forEach(add);
  } catch {}
  if (tok !== shelfTok || feedKey !== key || !items.length) return;
  const feed = $('#feed'), all = $$('.vcard', feed);
  const html = '<section class="shorts-shelf" aria-label="Shorts"><div class="sh-head"><i class="sh-ic" data-icon="shorts"></i><h2>' + shortsTitle(src) + '</h2>' +
    (src !== 'search' ? '<button class="sh-all" data-feed="shorts">Ver todos</button>' : '') + '</div>' +
    '<div class="sh-wrap"><button class="sh-arrow prev" data-shscroll="-1" aria-label="Shorts anteriores" hidden>' + ic('left') + '</button>' +
    '<div class="shorts-row">' + shortCards('shelfShorts', items.slice(0, 30)) + '</div>' +
    '<button class="sh-arrow next" data-shscroll="1" aria-label="Más Shorts">' + ic('right') + '</button></div></section>';
  if (all.length > 6) all[6].insertAdjacentHTML('beforebegin', html); else feed.insertAdjacentHTML('beforeend', html);
  const sec = $('.shorts-shelf', feed);
  paintIcons(sec);
  requestAnimationFrame(() => shelfArrows($('.shorts-row', sec)));
}
// El apartado «Shorts»: los tuyos en cuadrícula (si el perfil no tiene tu cuenta vinculada, lo dice y ofrece vincularla).
async function loadShortsFeed() {
  const c = CATS.find(x => x.id === 'shorts');
  markFeed('shorts', c.title, c.sub);
  const feed = $('#feed'); feed.classList.add('sgrid'); feed.innerHTML = loading;
  try {
    const r = await api('/api/shorts?' + new URLSearchParams({ mine: 1, q: 'shorts', subs: mineSubs() }));
    if (feedKey !== 'shorts') return;
    $('#feedTitle').textContent = shortsTitle(r.source);
    $('#feedSub').textContent = r.source === 'subs' ? 'Lo último de los canales a los que estás suscrito' : r.source === 'home' ? 'De tu inicio de YouTube y de tus suscripciones' : 'Populares ahora';
    const note = r.linked ? '' : '<div class="sh-link"><span class="sh-link-ic">' + ic('user') + '</span><p><b>Estos no son los Shorts de tu cuenta.</b><br>Vincula tu cuenta de Google y aquí saldrán los de tus suscripciones de YouTube.</p><button class="btn" data-shlink>Vincular cuenta</button></div>';
    feed.innerHTML = note + (r.items.length ? shortCards('feedShorts', r.items) : '<div class="empty"><p>No hay Shorts ahora mismo.</p></div>');
    paintIcons(feed);
  } catch (e) { if (feedKey !== 'shorts') return; feed.innerHTML = ''; $('#feedError').textContent = e.message; $('#feedError').hidden = false; }
}

/* ---- el visor ---- */
const shv = { items: [], i: -1, seed: '', next: '', done: false, more: null, yt: null, mode: 'yt', cur: '', timer: 0, dog: 0, muted: store.get('shv.muted', false), cm: false, after: null, wheel: 0 };
const shvRoot = $('#shorts'), shvFeed = $('#shvFeed'), shvVid = $('#shvVideo');
const shvSlide = i => $('.shv-slide[data-i="' + i + '"]', shvFeed);
const shvHandle = r => { const m = /\/(@[^/?#]+)/.exec(r.channelUrl || ''); return m ? decodeURIComponent(m[1]) : r.channel || ''; };
function shvSlideHtml(r, i) {
  return '<section class="shv-slide" data-i="' + i + '"><div class="shv-frame"><div class="shv-clip">' + shortPoster(r, 'shv-poster') +
    '<button class="shv-tap" data-shv="toggle" aria-label="Pausar o reproducir"></button>' +
    '<span class="spin shv-spin"></span><span class="shv-paused" aria-hidden="true">' + ic('play') + '</span>' +
    '<p class="shv-err">Este short no se puede ver aquí.<br>Puedes descargarlo con el botón de la derecha.</p>' +
    '<div class="shv-top"><button class="shv-ctl" data-shv="toggle" aria-label="Pausar o reproducir">' + ic('pause') + '</button>' +
    '<button class="shv-ctl" data-shv="mute" aria-label="Silenciar">' + ic(shv.muted ? 'mute' : 'volume') + '</button></div>' +
    '<div class="shv-info"><div class="shv-chan">' + chanAv(r.channel, r.channelUrl, 'shv-av') + '<b>' + esc(shvHandle(r)) + '</b></div><p class="shv-title">' + esc(r.title || '') + '</p></div>' +
    '<div class="shv-bar" data-shv="seek" role="slider" aria-label="Avance del short"><i></i></div></div>' +
    '<div class="shv-rail">' +
    '<button data-shv="dl" aria-label="Descargar">' + ic('download') + '<span>Descargar</span></button>' +
    '<button data-shv="cm" aria-label="Comentarios">' + ic('chat2') + '<span>Comentarios</span></button>' +
    '<button data-shv="share" aria-label="Compartir">' + ic('share') + '<span>Compartir</span></button>' +
    '<button data-shv="video" aria-label="Ver como video">' + ic('video') + '<span>Ver video</span></button>' +
    '</div></div></section>';
}
// añade shorts al final (sin repetir); devuelve cuántos entraron
function shvAppend(list) {
  const seen = new Set(shv.items.map(r => r.id)), add = [];
  for (const r of list || []) { const id = shortId(r); if (id && !seen.has(id)) { seen.add(id); add.push({ ...r, id, url: r.url || 'https://www.youtube.com/shorts/' + id }); } }
  if (!add.length) return 0;
  const start = shv.items.length;
  shv.items.push(...add);
  shvFeed.insertAdjacentHTML('beforeend', add.map((r, k) => shvSlideHtml(r, start + k)).join(''));
  for (let k = 0; k < add.length; k++) shvIO.observe(shvSlide(start + k));
  paintIcons(shvFeed);
  return add.length;
}
// más shorts relacionados cuando quedan pocos por delante
async function shvMore(tries = 0) {
  if (shv.more || shv.done || !shv.seed || tries > 3) return;
  const seed = shv.seed;
  shv.more = api('/api/shorts/seq?' + (shv.next ? 'next=' + encodeURIComponent(shv.next) : 'id=' + seed)).catch(() => null);
  const r = await shv.more;
  shv.more = null;
  if (shv.seed !== seed) return;
  if (!r) { shv.done = true; return; }
  shv.next = r.next || '';
  if (!shv.next) shv.done = true;
  if (!shvAppend(r.items) || shv.items.length - shv.i < 4) shvMore(tries + 1);
}
// cuál se ve: el que ocupa la pantalla
const shvIO = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) shvActivate(+e.target.dataset.i); }, { root: shvFeed, threshold: 0.6 });
let shvMoveT = 0;
shvFeed.addEventListener('scroll', () => { shvRoot.classList.add('moving'); clearTimeout(shvMoveT); shvMoveT = setTimeout(() => shvRoot.classList.remove('moving'), 140); }, { passive: true });
// con el ratón, cada giro de la rueda pasa un short entero (como en YouTube)
shvFeed.addEventListener('wheel', e => {
  if (Math.abs(e.deltaY) < 4) return;
  e.preventDefault();
  if (Date.now() - shv.wheel < 450) return;
  shv.wheel = Date.now(); shvGo(e.deltaY > 0 ? 1 : -1);
}, { passive: false });
function shvGo(d) {
  const n = Math.max(0, Math.min(shv.items.length - 1, shv.i + d));
  if (n !== shv.i) shvFeed.scrollTo({ top: n * shvFeed.clientHeight, behavior: 'smooth' });
}
function openShorts(items, i = 0) {
  const list = (items || []).slice(i).filter(r => shortId(r));
  if (!list.length) return;
  if (window.player) player.pause();
  try { W.pause(); } catch {}
  shvIO.disconnect();
  shv.items = []; shv.i = -1; shv.next = ''; shv.done = false; shv.more = null; shv.seed = shortId(list[0]);
  shvFeed.innerHTML = '';
  shvRoot.hidden = false; document.body.classList.add('shv-open'); document.documentElement.classList.add('shv-lock');
  shvCm(false);
  shvAppend(list);
  shvFeed.scrollTop = 0;
  if (!history.state || !history.state.shorts) history.pushState({ shorts: 1 }, '');
  shvActivate(0);
  clearInterval(shv.timer); shv.timer = setInterval(shvPaint, 250);
  if (!list[0].title || !list[0].channel) fillShort(shv.items[0]);   // abierto desde un enlace: faltan el título y el canal
  if (shv.items.length < 5) shvMore();
  $('#shvClose').focus();
}
async function fillShort(r) {
  try {
    const m = await api('/api/shorts/one/' + r.id);
    Object.assign(r, { title: r.title || m.title, channel: r.channel || m.channel, channelUrl: r.channelUrl || m.channelUrl });
    const el = shvSlide(shv.items.indexOf(r));
    if (el) { $('.shv-title', el).textContent = r.title; $('.shv-chan', el).innerHTML = chanAv(r.channel, r.channelUrl, 'shv-av') + '<b>' + esc(shvHandle(r)) + '</b>'; }
  } catch {}
}
function closeShorts() {
  shvRoot.hidden = true; document.body.classList.remove('shv-open'); document.documentElement.classList.remove('shv-lock');
  shvRoot.classList.remove('live', 'paused', 'moving');
  shv.seed = ''; shv.cur = ''; shv.i = -1; clearInterval(shv.timer); clearTimeout(shv.dog);
  try { if (shv.yt && shv.yt.stopVideo) shv.yt.stopVideo(); } catch {}
  shvVid.pause(); shvVid.removeAttribute('src'); shvVid.load();
  shvIO.disconnect(); shvFeed.innerHTML = ''; shvCm(false);
  const fn = shv.after; shv.after = null;
  if (fn) fn();
}
// salir del visor (con el botón Atrás del teléfono también): se cierra al volver en el historial
function shvLeave(fn) { shv.after = fn || null; if (history.state && history.state.shorts) history.back(); else closeShorts(); }
addEventListener('popstate', () => { if (!shvRoot.hidden) closeShorts(); });
$('#shvClose').addEventListener('click', () => shvLeave());

function shvActivate(i) {
  if (i === shv.i || !shv.items[i]) return;
  const old = shvSlide(shv.i); if (old) old.classList.remove('on', 'err');
  shv.i = i;
  const r = shv.items[i], el = shvSlide(i);
  el.classList.add('on');
  shvRoot.classList.remove('live', 'paused');
  shvRoot.style.setProperty('--amb', 'url("' + String(r.thumbnail || 'https://i.ytimg.com/vi/' + r.id + '/frame0.jpg').replace(/["\\]/g, '') + '")');
  $('#shvUp').disabled = i === 0;
  if (shv.cm) shvCm(true);
  if (shv.items.length - i < 4) shvMore();
  shvPlay(r);
}
// reproductor: el de YouTube incrustado (uno solo, que cambia de short) o, si YouTube no deja, el enlace directo
const S = {
  yt: () => shv.mode === 'yt' && shv.yt && shv.yt.getPlayerState,
  play() { if (S.yt()) shv.yt.playVideo(); else if (shv.mode === 'direct') shvVid.play().catch(() => {}); },
  pause() { if (S.yt()) shv.yt.pauseVideo(); else shvVid.pause(); },
  playing: () => S.yt() ? shv.yt.getPlayerState() === 1 : shv.mode === 'direct' && !shvVid.paused,
  time: () => S.yt() ? shv.yt.getCurrentTime() || 0 : shvVid.currentTime || 0,
  dur: () => S.yt() ? shv.yt.getDuration() || 0 : shvVid.duration || 0,
  seek(t) { if (S.yt()) shv.yt.seekTo(t, true); else if (shv.mode === 'direct') shvVid.currentTime = t; },
  mute(m) { if (S.yt()) m ? shv.yt.mute() : shv.yt.unMute(); shvVid.muted = m; }
};
function shvLive(on) {
  shvRoot.classList.toggle('live', on);
  const p = !S.playing();
  shvRoot.classList.toggle('paused', on && p);
  const el = shvSlide(shv.i), b = el && $('.shv-top [data-shv="toggle"]', el);
  if (b) { b.innerHTML = ic(p ? 'play' : 'pause'); paintIcons(b); }
}
async function shvPlay(r) {
  const id = r.id;
  shv.cur = id;
  shvVid.pause(); shvVid.hidden = true; $('#shvPlayer').classList.remove('direct');
  clearTimeout(shv.dog);
  if (r.blocked) return shvDirect(r);
  shv.mode = 'yt';
  try { await loadYT(); } catch { return shvDirect(r); }
  if (shv.cur !== id) return;
  // si en 9 segundos no arranca, el enlace directo
  shv.dog = setTimeout(() => { if (shv.cur === id && shv.mode === 'yt' && !shvRoot.classList.contains('live')) shvDirect(r); }, 9000);
  if (shv.yt && shv.yt.loadVideoById) { shv.yt.loadVideoById(id); S.mute(shv.muted); return; }
  shv.yt = new YT.Player('shvHost', {
    videoId: id, width: '100%', height: '100%',
    playerVars: { controls: 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: 1, fs: 0, iv_load_policy: 3, autoplay: 1, origin: location.origin },
    events: {
      onReady: e => { if (shv.muted) e.target.mute(); else e.target.unMute(); if (shv.mode === 'yt' && shv.cur) e.target.playVideo(); else e.target.stopVideo(); },
      onStateChange: e => {
        if (shv.mode !== 'yt' || shvRoot.hidden) { if (e.data === 1) e.target.stopVideo(); return; }
        if (e.data === 0) { e.target.seekTo(0, true); e.target.playVideo(); return; }   // los shorts se repiten
        if (e.data === 1) shvLive(true);
        else if (e.data === 2 && shvRoot.classList.contains('live')) shvLive(true);
      },
      onError: () => { const c = shv.items[shv.i]; if (c && c.id === shv.cur) { c.blocked = true; shvDirect(c); } }
    }
  });
}
async function shvDirect(r) {
  const id = r.id;
  shv.mode = 'direct'; clearTimeout(shv.dog);
  try { if (shv.yt && shv.yt.stopVideo) shv.yt.stopVideo(); } catch {}
  $('#shvPlayer').classList.add('direct');
  try {
    const info = await api('/api/info?url=' + encodeURIComponent(r.url));
    if (shv.cur !== id) return;
    if (!info.stream) throw new Error('sin enlace');
    shvVid.hidden = false; shvVid.muted = shv.muted; shvVid.src = info.stream.url;
    shvVid.play().catch(() => {});
  } catch { if (shv.cur === id) { const el = shvSlide(shv.i); if (el) el.classList.add('err'); } }
}
shvVid.addEventListener('playing', () => { if (shv.mode === 'direct') shvLive(true); });
shvVid.addEventListener('pause', () => { if (shv.mode === 'direct' && shvRoot.classList.contains('live')) shvLive(true); });
function shvPaint() {
  const el = shvSlide(shv.i); if (!el) return;
  const d = S.dur(), t = S.time();
  $('.shv-bar i', el).style.width = d ? Math.min(100, t / d * 100) + '%' : '0';
}
async function shvShare(r) {
  const url = 'https://www.youtube.com/shorts/' + r.id;
  if (navigator.share) { try { await navigator.share({ title: r.title, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  toast((await copyText(url)) ? 'Enlace del short copiado' : 'No se pudo copiar el enlace');
}
// comentarios del short que se está viendo (a la derecha en el PC, abajo en el teléfono)
async function shvCm(open) {
  shv.cm = open; $('#shvCm').hidden = !open; shvRoot.classList.toggle('cm-open', open);
  const list = $('#shvCmList');
  if (!open) return;
  const r = shv.items[shv.i]; if (!r || list.dataset.id === r.id) return;
  const id = r.id; list.dataset.id = id; list.innerHTML = loading; $('#shvCmCount').textContent = '';
  try {
    const c = await api('/api/comments/' + id);
    if (list.dataset.id !== id) return;
    if (c.disabled || !c.items.length) { list.innerHTML = '<p class="muted small">Los comentarios de este short están desactivados.</p>'; return; }
    $('#shvCmCount').textContent = c.count;
    list.innerHTML = c.items.map(cmHtml).join(''); paintIcons(list);
  } catch { if (list.dataset.id === id) list.innerHTML = '<p class="muted small">No se pudieron cargar los comentarios.</p>'; }
}
$('#shvCmClose').addEventListener('click', () => shvCm(false));
shvRoot.addEventListener('click', e => {
  const b = e.target.closest('[data-shv]'); if (!b) return;
  const r = shv.items[shv.i], act = b.dataset.shv;
  if (act === 'up') return shvGo(-1);
  if (act === 'down') return shvGo(1);
  if (!r) return;
  if (act === 'toggle') { if (shv.mode === 'yt' && !shvRoot.classList.contains('live')) return; S.playing() ? S.pause() : S.play(); return setTimeout(() => shvLive(true), 200); }
  if (act === 'mute') {
    shv.muted = !shv.muted; store.set('shv.muted', shv.muted); S.mute(shv.muted);
    $$('.shv-top [data-shv="mute"]', shvFeed).forEach(x => { x.innerHTML = ic(shv.muted ? 'mute' : 'volume'); paintIcons(x); });
    return;
  }
  if (act === 'seek') { const rc = b.getBoundingClientRect(); return S.seek(S.dur() * Math.max(0, Math.min(1, (e.clientX - rc.left) / rc.width))); }
  if (act === 'dl') { S.pause(); return window.toneaShared(r.url); }
  if (act === 'cm') return shvCm(!shv.cm);
  if (act === 'share') return shvShare(r);
  if (act === 'video') { const v = { ...r, asVideo: true }; return shvLeave(() => openWatch(v, currentView)); }
});
document.addEventListener('keydown', e => {
  if (shvRoot.hidden || !$('#overlay').hidden || !$('#dlgScrim').hidden || (e.target.matches && e.target.matches('input, textarea'))) return;
  if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); shvGo(1); }
  else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); shvGo(-1); }
  else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); if (shv.items[shv.i]) { S.playing() ? S.pause() : S.play(); setTimeout(() => shvLive(true), 200); } }
  else if (e.key === 'm') { const m = $('.shv-slide.on .shv-top [data-shv="mute"]', shvFeed); if (m) m.click(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (shv.cm) shvCm(false); else shvLeave(); }
}, true);

/* ============ espacio libre, menú de cada archivo, carpeta privada y Ajustes ============ */
async function loadStorage() {
  try {
    const s = await api('/api/storage');
    state.storage = s;
    const el = $('#storageInfo');
    if (el) { el.hidden = !s.total; el.innerHTML = s.total ? ic('disc') + ' Espacio libre: <b>' + fmtSize(s.free) + '</b> de ' + fmtSize(s.total) + '<span class="bar"><i style="width:' + Math.round((1 - s.free / s.total) * 100) + '%"></i></span>' : ''; paintIcons(el); }
    return s;
  } catch { return null; }
}
// panel de acciones genérico (título + contenido); los botones llevan data-a y se atienden en actClick
let actCtx = null;
function actionSheet(title, html, ctx) {
  actCtx = ctx || null;
  $('#actTitle').textContent = title; $('#actBody').innerHTML = html; paintIcons($('#actBody'));
  openSheet('actions', true);
  const inp = $('#actBody input:not([type=checkbox])'); if (inp) setTimeout(() => { inp.focus(); inp.select && inp.select(); }, 60);
}
const actBtn = (a, icon, label, cls = '') => '<button class="act-row ' + cls + '" data-a="' + a + '">' + ic(icon) + '<span>' + label + '</span></button>';
const fileByName = n => (state.filter === 'private' ? state.privFiles || [] : state.files).find(f => f.name === n);
const pvq = (sep = '?') => state.pv ? sep + 'pv=' + encodeURIComponent(state.pv) : '';
function fileMenu(name) {
  const f = fileByName(name); if (!f) return;
  const priv = !!f.private, video = f.kind === 'video';
  actionSheet(f.title || cleanName(f.name),
    '<div class="act-list">' +
    actBtn('rename', 'edit', 'Renombrar') +
    (video ? actBtn('mp3', 'music', 'Convertir a MP3') : '') +
    (f.url ? actBtn('share', 'share', 'Compartir el enlace') : '') +
    (priv ? actBtn('unhide', 'lock', 'Sacar de la carpeta privada') : actBtn('hide', 'lock', 'Mover a la carpeta privada')) +
    (!RN() ? actBtn('save', 'download', 'Guardar en el dispositivo') : '') +
    actBtn('info', 'info', 'Información') +
    actBtn('delete', 'trash', 'Eliminar', 'danger') + '</div>', { file: f });
}
const reloadLib = () => (state.filter === 'private' ? loadPrivFiles() : loadFiles());
async function actClick(a, b) {
  const f = actCtx && actCtx.file;
  const post = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  try {
    if (a === 'rename') return actionSheet('Renombrar', '<label class="act-field"><span class="label">Nombre</span><input id="actName" type="text" maxlength="150" value="' + esc(f.title || cleanName(f.name)) + '"></label><button class="btn primary" data-a="rename-go">Guardar</button>', actCtx);
    if (a === 'rename-go') { const r = await post('/api/files/' + encodeURIComponent(f.name) + '/rename' + pvq(), { name: $('#actName').value }); openSheet('actions', false); toast('Renombrado'); if (window.player && player.current === f.name) toast('Se verá con el nombre nuevo la próxima vez que lo reproduzcas'); return reloadLib(r); }
    if (a === 'mp3') { openSheet('actions', false); await post('/api/files/' + encodeURIComponent(f.name) + '/mp3' + pvq()); toast('Convirtiendo a MP3: míralo en Descargas'); return loadJobs(); }
    if (a === 'share') { openSheet('actions', false); return shareLink({ url: f.url, title: f.title || cleanName(f.name), thumbnail: f.thumbnail }); }
    if (a === 'save') { openSheet('actions', false); const l = document.createElement('a'); l.href = f.dl || '/files/' + encodeURIComponent(f.name) + '?dl=1'; l.download = ''; document.body.appendChild(l); l.click(); l.remove(); return; }
    // tarjetas de video
    const r = actCtx && actCtx.card;
    if (a === 'c-dl') { openSheet('actions', false); return openGrabFor(r); }
    if (a === 'c-mp3') { openSheet('actions', false); return quickAudio([{ url: r.url, title: r.title, artists: r.channel ? [r.channel] : [], thumbnail: r.thumbnail }]); }
    if (a === 'c-watch') { openSheet('actions', false); return openWatch(r, currentView === 'watch' ? undefined : currentView); }
    if (a === 'c-share') { openSheet('actions', false); return shareLink(r); }
    if (a === 'c-copy') { openSheet('actions', false); return toast((await copyText(r.url)) ? 'Enlace copiado' : 'No se pudo copiar'); }
    // estados de WhatsApp
    if (a === 'st-pick') { const k = +b.dataset.k; actCtx.picked.has(k) ? actCtx.picked.delete(k) : actCtx.picked.add(k); b.classList.toggle('on', actCtx.picked.has(k)); return paintStatusBtn(); }
    if (a === 'st-save' || a === 'st-all') {
      const items = a === 'st-all' ? actCtx.items : actCtx.items.filter((x, k) => actCtx.picked.has(k));
      if (!items.length) return toast('Toca los estados que quieras guardar');
      const res = await post('/api/statuses/save', { items: items.map(x => ({ d: x.d, name: x.name })) });
      openSheet('actions', false); return toast(res.saved + (res.saved === 1 ? ' estado guardado' : ' estados guardados') + ' · en la galería, carpeta «Estados de WhatsApp»');
    }
    if (a === 'hide') {
      if (!(await api('/api/private')).hasPin) return pinSheet('create', { then: 'hide', file: f });
      await post('/api/files/' + encodeURIComponent(f.name) + '/private', { hide: true }); openSheet('actions', false); toast('Movido a la carpeta privada'); return loadFiles();
    }
    if (a === 'unhide') { await post('/api/files/' + encodeURIComponent(f.name) + '/private' + pvq(), { hide: false }); openSheet('actions', false); toast('Devuelto a la biblioteca'); loadFiles(); return loadPrivFiles(); }
    if (a === 'info') {
      const row = (k, v) => v ? '<div class="info-row"><span class="muted">' + k + '</span><span>' + esc(String(v)) + '</span></div>' : '';
      return actionSheet('Información', '<div class="info-list">' + row('Título', f.title || cleanName(f.name)) + row('Artista', f.artist) + row('Álbum', f.album) + row('Formato', f.ext.toUpperCase()) + row('Tamaño', fmtSize(f.size)) +
        row('Duración', f.duration ? fmtDur(f.duration) : '') + row('Descargado', new Date(f.mtime).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })) + row('Archivo', f.name) + row('Origen', f.url) + row('Letra', f.lyrics ? 'Sí' : '') + '</div>', actCtx);
    }
    if (a === 'delete') {
      openSheet('actions', false);
      if (!(await uiConfirm({ title: 'Eliminar del disco', text: '«' + (f.title || cleanName(f.name)) + '» se borrará de tu carpeta de descargas. No se puede deshacer.', ok: 'Eliminar', danger: true }))) return;
      await api('/api/files/' + encodeURIComponent(f.name) + pvq(), { method: 'DELETE' }); toast('Archivo eliminado'); return reloadLib();
    }
    // PIN
    if (a === 'pin-go') {
      const mode = actCtx.mode, pin = $('#pinA').value.trim();
      if (mode === 'unlock') { const r = await post('/api/private/unlock', { pin }); openSheet('actions', false); unlockPrivate(r.token); return; }
      if (!/^\d{4,8}$/.test(pin)) return pinErr('El PIN debe tener de 4 a 8 números.');
      if (pin !== $('#pinB').value.trim()) return pinErr('Los dos PIN no coinciden.');
      await post('/api/private/pin', { pin, old: mode === 'change' ? $('#pinOld').value.trim() : undefined });
      openSheet('actions', false); toast(mode === 'change' ? 'PIN cambiado' : 'Carpeta privada lista');
      const then = actCtx.then, file = actCtx.file;
      if (then === 'hide' && file) { await post('/api/files/' + encodeURIComponent(file.name) + '/private', { hide: true }); toast('Movido a la carpeta privada'); loadFiles(); }
      if (then === 'open') { const r = await post('/api/private/unlock', { pin }); unlockPrivate(r.token); }
      return;
    }
  } catch (e) { if (a === 'pin-go') pinErr(e.message); else toast(e.message); }
}
function pinErr(msg) { const e = $('#pinErr'); if (e) { e.textContent = msg; e.hidden = false; } }
$('#actBody').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) actClick(b.dataset.a, b); });
$('#actBody').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); const b = $('#actBody [data-a$="-go"]'); if (b) b.click(); } });
const pinInput = (id, label) => '<label class="act-field"><span class="label">' + label + '</span><input id="' + id + '" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" class="pin-in"></label>';
function pinSheet(mode, extra) {
  const body = mode === 'unlock'
    ? '<p class="muted small">Pon tu PIN para ver los archivos de tu carpeta privada.</p>' + pinInput('pinA', 'PIN')
    : (mode === 'change' ? pinInput('pinOld', 'PIN actual') : '<p class="muted small">Lo que muevas a la carpeta privada no sale en la biblioteca ni en la galería del teléfono, y para verlo hace falta este PIN (de 4 a 8 números). No lo olvides: sin él no se puede abrir.</p>') +
      pinInput('pinA', mode === 'change' ? 'PIN nuevo' : 'PIN') + pinInput('pinB', 'Repite el PIN');
  actionSheet(mode === 'unlock' ? 'Carpeta privada' : mode === 'change' ? 'Cambiar el PIN' : 'Crea tu carpeta privada',
    body + '<p class="error" id="pinErr" hidden></p><button class="btn primary" data-a="pin-go">' + (mode === 'unlock' ? 'Abrir' : 'Guardar PIN') + '</button>', { mode, ...(extra || {}) });
}
async function openPrivate() {
  try { const s = await api('/api/private'); pinSheet(s.hasPin ? 'unlock' : 'create', s.hasPin ? {} : { then: 'open' }); } catch (e) { toast(e.message); }
}
let pvTimer = 0;
function unlockPrivate(token) {
  state.pv = token; window.toneaPv = token; state.filter = 'private';
  clearTimeout(pvTimer); pvTimer = setTimeout(() => { if (state.pv === token) { lockPrivate(); toast('La carpeta privada se cerró sola (30 minutos)'); } }, 29 * 60000);
  if (currentView !== 'library') show('library');
  loadPrivFiles();
}
function lockPrivate() {
  state.pv = null; window.toneaPv = null; state.privFiles = []; clearTimeout(pvTimer);
  if (state.filter === 'private') state.filter = store.get('libSection', 'audio');
  renderFiles();
}
async function loadPrivFiles() {
  if (!state.pv) return renderFiles();
  try { state.privFiles = await api('/api/files?pv=' + encodeURIComponent(state.pv)); renderFiles(); }
  catch (e) { lockPrivate(); toast(e.message); }
}
$('#libQ').addEventListener('input', () => renderFiles());
$('#libSort').value = store.get('libSort', 'new');
$('#libSort').addEventListener('change', () => { store.set('libSort', $('#libSort').value); renderFiles(); });

// Ajustes: calidad y audio por defecto, descargas a la vez, subtítulos, espacio, carpeta privada y apariencia
async function renderSettings() {
  const box = $('#settingsBody'), o = dlOpts(), vq = store.get('def.vq', 720), aq = store.get('def.aq', 192);
  const chips = (key, list, cur, fmt) => '<div class="wm-chips">' + list.map(v => '<button class="chip-btn ' + (String(v) === String(cur) ? 'on' : '') + '" data-set="' + key + '" data-v="' + v + '">' + fmt(v) + '</button>').join('') + '</div>';
  const sw = (id, on, title, sub) => '<label class="wm-switch"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span><b>' + title + '</b><small class="muted">' + sub + '</small></span></label>';
  // «Este PC»: carpeta de descargas, usar desde el teléfono o fuera de casa y abrir al iniciar Windows (solo en el PC)
  const deskBox = (d, di) => !d ? '' :
    '<span class="label">Este PC</span>' +
    '<div class="set-row"><span class="muted small">Las descargas se guardan en<br><span class="set-path">' + esc(d.downloadDir) + '</span></span>' + (window.tonea && window.tonea.desk ? '<button class="btn outline" data-set="folder">' + ic('library') + 'Cambiar</button>' : '') + '</div>' +
    (d.downloadDir !== d.defaultDir ? '<button class="set-link" data-set="folder-reset">Volver a la carpeta predeterminada</button>' : '') +
    sw('setLan', d.lan, 'Usar Tonea desde el teléfono', 'En la misma Wi-Fi, con la clave de acceso (la ves en tu cuenta → Teléfono)') +
    sw('setTunnel', d.tunnel, 'Usar Tonea fuera de casa', 'Por internet, con un enlace HTTPS seguro de Cloudflare (la primera vez descarga su programa, unos 56 MB)') +
    (di && di.packaged ? sw('setAuto', di.autostart, 'Abrir Tonea al iniciar Windows', 'Arranca escondida en la bandeja del sistema, lista para descargar') : '') +
    (d.restart ? '<div class="set-restart"><span>Los cambios se aplican al reiniciar Tonea.</span>' + (window.tonea && window.tonea.desk ? '<button class="btn" data-set="restart">' + ic('reload') + 'Reiniciar ahora</button>' : '') + '</div>' : '') +
    (di && di.version ? '<p class="muted small set-version">Tonea ' + esc(di.version) + '</p>' : '');
  const draw = (par, st, hasPin, di) => {
    box.innerHTML =
      '<span class="label">Calidad de video al descargar</span>' + chips('vq', [360, 480, 720, 1080, 1440, 'best'], vq, v => v === 'best' ? 'Máxima' : v + 'p') +
      '<span class="label">Audio MP3</span>' + chips('aq', [128, 192, 256, 320], aq, v => v + ' kbps') +
      '<span class="label">Descargas a la vez</span>' + chips('par', [1, 2, 3, 4], par.parallel, v => String(v)) +
      (par.android ? '<label class="wm-switch"><input type="checkbox" id="setWifi"' + (par.wifiOnly ? ' checked' : '') + '><span><b>Descargar solo con Wi-Fi</b><small class="muted">Con datos móviles, las descargas esperan en la cola hasta que vuelva el Wi-Fi</small></span></label>' : '') +
      '<label class="wm-switch"><input type="checkbox" id="setSubs"' + (o.subs ? ' checked' : '') + '><span><b>Subtítulos dentro de los videos</b><small class="muted">En español o, si no hay, en inglés (también los automáticos)</small></span></label>' +
      '<label class="wm-switch"><input type="checkbox" id="setSponsor"' + (o.sponsor ? ' checked' : '') + '><span><b>Quitar patrocinios</b><small class="muted">Recorta los anuncios dentro de los videos de YouTube (SponsorBlock)</small></span></label>' +
      '<span class="label">Almacenamiento</span><p class="muted small set-storage">' + (st && st.total ? 'Libre: <b>' + fmtSize(st.free) + '</b> de ' + fmtSize(st.total) + '<br><span class="set-path">' + esc(st.dir) + '</span>' : 'No se pudo leer el espacio libre.') + '</p>' +
      '<span class="label">Carpeta privada</span><div class="set-row"><span class="muted small">' + (hasPin ? 'Protegida con PIN.' : 'Esconde archivos con un PIN.') + '</span><button class="btn outline" data-set="pin">' + (hasPin ? 'Cambiar PIN' : 'Crear PIN') + '</button></div>' +
      deskBox(par.desk, di) +
      '<span class="label">Apariencia</span><div class="set-row"><span class="muted small">Tema: ' + esc((THEMES.find(t => t.id === theme.id) || THEMES[0]).name) + '</span><button class="btn outline" data-set="theme">' + ic('palette') + 'Tema y colores</button></div>';
    paintIcons(box);
  };
  draw(state.settings || { parallel: 2 }, state.storage, false);
  const [s, st, pv, di] = await Promise.all([api('/api/settings').catch(() => ({ parallel: 2 })), loadStorage(), api('/api/private').catch(() => ({ hasPin: false })),
    window.tonea && window.tonea.desk ? window.tonea.desk.info().catch(() => null) : null]);
  state.settings = s;
  if (!$('#sheetSettings').hidden) draw(s, st, pv.hasPin, di);
}
$('#settingsBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-set]'); if (!b) return;
  const k = b.dataset.set, v = b.dataset.v;
  if (k === 'theme') return openSheet('theme', true);
  if (k === 'folder' || k === 'folder-reset') {
    const d = state.settings && state.settings.desk;
    const dir = k === 'folder' ? await window.tonea.desk.pickFolder(d && d.downloadDir) : '';
    if (k === 'folder' && !dir) return;
    try { state.settings = await putSettings({ downloadDir: dir }); } catch (err) { return toast(err.message); }
    toast('Carpeta guardada: se usará al reiniciar Tonea'); return renderSettings();
  }
  if (k === 'restart') {
    const j = await api('/api/jobs').catch(() => null);
    const busy = j && (j.jobs || j).filter ? (j.jobs || j).filter(x => x.status === 'running' || x.status === 'queued').length : 0;
    if (busy) return toast('Espera a que terminen las descargas (' + busy + ') o páusalas antes de reiniciar.');
    return window.tonea.desk.relaunch();
  }
  if (k === 'pin') { const s = await api('/api/private').catch(() => ({})); return pinSheet(s.hasPin ? 'change' : 'create'); }
  if (k === 'vq') { const q = v === 'best' ? 'best' : +v; store.set('def.vq', q); store.set('grab.q', q === 'best' ? 2160 : q); }
  if (k === 'aq') { store.set('def.aq', +v); store.set('grab.aq', +v); state.aq = +v; }
  if (k === 'par') { try { await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parallel: +v }) }); } catch (err) { return toast(err.message); } }
  b.parentNode.querySelectorAll('.chip-btn').forEach(x => x.classList.toggle('on', x === b));
  toast('Guardado');
});
const putSettings = body => api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
$('#settingsBody').addEventListener('change', async e => {
  const id = e.target.id;
  if (id === 'setLan' || id === 'setTunnel') {
    try { state.settings = await putSettings(id === 'setLan' ? { lan: e.target.checked } : { tunnel: e.target.checked }); } catch (err) { e.target.checked = !e.target.checked; return toast(err.message); }
    toast('Guardado: se aplicará al reiniciar Tonea'); return renderSettings();
  }
  if (id === 'setAuto') { const on = await window.tonea.desk.autostart(e.target.checked).catch(() => false); return toast(on ? 'Tonea se abrirá al iniciar Windows' : 'Tonea ya no se abrirá al iniciar Windows'); }
  if (e.target.id === 'setWifi') api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ wifiOnly: e.target.checked }) }).then(s => { state.settings = s; toast(s.wifiOnly ? 'Las descargas esperarán al Wi-Fi' : 'Se descargará también con datos móviles'); loadJobs(); }).catch(err => toast(err.message));
  if (e.target.id === 'setSubs') { saveOpt('subs', e.target.checked); toast(e.target.checked ? 'Los videos se descargarán con subtítulos' : 'Videos sin subtítulos'); }
  if (e.target.id === 'setSponsor') { saveOpt('sponsor', e.target.checked); toast(e.target.checked ? 'Se quitarán los patrocinios' : 'Videos completos, con patrocinios'); }
});

/* ============ reproductor de video: controles, gestos, pantalla completa, ventana flotante ============ */
const rnPost = m => { try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch { /* fuera de la app */ } };
// Atrás del teléfono (y del navegador): cierra lo último que se abrió (hoja de descarga, pantalla completa…)
const backStack = []; let ignorePop = 0;
function pushBack(name, close) { history.pushState({ tonea: name }, ''); backStack.push({ name, close }); }
function popBack(name) {
  const i = backStack.map(b => b.name).lastIndexOf(name); if (i < 0) return;
  backStack.splice(i, 1);
  if (history.state && history.state.tonea === name) { ignorePop++; history.back(); }
}
addEventListener('popstate', () => { if (ignorePop) { ignorePop--; return; } const b = backStack.pop(); if (b) b.close(); });

// hoja de descarga (en el teléfono)
function openDl(on) {
  const d = $('#dlSheet'); if (!d) return;
  const was = d.classList.contains('open');
  if (on === was) return;
  d.classList.toggle('open', on); $('#dlScrim').hidden = !on;
  document.documentElement.classList.toggle('dl-lock', on);
  if (on) { pushBack('dl', () => openDl(false)); setTimeout(() => (($('#btnDownload:not([hidden])') || $('#tabVideo')) || d).focus({ preventScroll: true }), 80); }
  else popBack('dl');
}
$('#dlScrim').addEventListener('click', () => openDl(false));
$('#btnCloseDl').addEventListener('click', () => openDl(false));
$('#wTitle').addEventListener('click', () => $('#wTitle').classList.toggle('open'));

// controles que se ocultan solos a los 3 s mientras suena
let uiT = 0;
function wpUi(on) {
  const wp = $('#wp');
  clearTimeout(uiT);
  wp.classList.toggle('idle', !on && W.playing());
  if (on && W.playing()) uiT = setTimeout(() => { if (W.playing() && $('#wpMenu').hidden && !wp.querySelector('.wp-bar:hover, .wp-top:hover, .wp-bar:focus-within, .wp-top:focus-within')) wp.classList.add('idle'); }, 3000);
}
$('#wp').addEventListener('pointerdown', e => { if (e.target.closest('.wp-bar, .wp-top, .wp-center')) wpUi(true); });
// solo los movimientos de verdad (el navegador manda movimientos falsos cuando cambia lo que hay bajo el ratón)
let lastMove = '';
$('#wp').addEventListener('mousemove', e => { const k = e.screenX + ',' + e.screenY; if (coarse || k === lastMove) return; lastMove = k; wpUi(true); });
$('#wp').addEventListener('focusin', () => wpUi(true));
$('#wpBig').addEventListener('click', () => { $('#wpPlay').click(); wpUi(true); });
$('#wpRew').addEventListener('click', () => { seekTap('L'); wpUi(true); });
$('#wpFwd').addEventListener('click', () => { seekTap('R'); wpUi(true); });
$('#wpNext').addEventListener('click', () => { const r = (lists.related || [])[0]; if (r) openWatch(r); else toast('Todavía no hay un video siguiente'); });
$('#wpBack').addEventListener('click', () => { if (isFull()) return toggleFull(); show(state.from && state.from !== 'watch' ? state.from : 'home'); });
$('#wpMore').addEventListener('click', e => { e.stopPropagation(); $('#wpSet').click(); });

// YouTube incrustado enseña su botón rojo y su pantalla mientras carga: se tapa con la portada hasta que suena
function ytWait(st) {
  if (wMode !== 'yt') return;
  const wait = st === -1 || st === 5 || st === 0 || (st === 3 && W.time() < 0.6);
  $('#wpPoster').hidden = !wait || !$('#wpPoster').getAttribute('src');
}

// bloqueo de la pantalla (para que no se toque sin querer)
function flashUnlock() { const b = $('#wpUnlock'); b.hidden = false; clearTimeout(b._t); b._t = setTimeout(() => { b.hidden = true; }, 2500); }
$('#wpLock').addEventListener('click', () => { $('#wp').classList.add('locked'); wpUi(false); flashUnlock(); });
$('#wpUnlock').addEventListener('click', () => { $('#wp').classList.remove('locked'); $('#wpUnlock').hidden = true; wpUi(true); });

// pantalla completa: gira a horizontal si el video es horizontal (en el teléfono lo hace la app)
const isFull = () => !!document.fullscreenElement || $('#wp').classList.contains('fs-fake');
const wpAspect = () => { const i = state.info; return i && i.width && i.height ? i.width / i.height : $('#wp').classList.contains('short') ? 9 / 16 : 16 / 9; };
async function toggleFull() {
  const wp = $('#wp');
  if (isFull()) {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    wp.classList.remove('fs-fake'); afterFull(false); return;
  }
  // En la app de Android no se usa la pantalla completa del WebView: al abrirla, el WebView devuelve la orientación a
  // «libre» y el teléfono no gira. Ahí se ocupa toda la pantalla con CSS y la app gira y oculta las barras.
  let ok = false;
  if (!RN() && wp.requestFullscreen) { try { await wp.requestFullscreen({ navigationUI: 'hide' }); ok = true; } catch { /* la vista no lo permite */ } }
  if (!ok) wp.classList.add('fs-fake');
  afterFull(true);
}
function afterFull(on) {
  const wp = $('#wp'), land = wpAspect() >= 1;
  wp.style.setProperty('--ar', wpAspect().toFixed(4));
  wp.classList.toggle('fs', on);
  if (RN()) { rnPost({ type: 'orientation', mode: on ? (land ? 'landscape' : 'portrait') : 'auto' }); if (on) rnPost({ type: 'levels-get' }); else rnPost({ type: 'brightness', reset: true }); }
  else if (screen.orientation && screen.orientation.lock) { if (on && land) screen.orientation.lock('landscape').catch(() => {}); else if (!on) { try { screen.orientation.unlock(); } catch { /* sin bloqueo */ } } }
  if (!on) { wp.classList.remove('locked'); $('#wpUnlock').hidden = true; wp.style.removeProperty('--dim'); }
  const b = $('#wpFull'); b.innerHTML = ic(on ? 'shrink' : 'expand'); b.setAttribute('aria-label', on ? 'Salir de la pantalla completa' : 'Pantalla completa'); paintIcons(b);
  if (on) pushBack('fs', () => { if (isFull()) toggleFull(); }); else popBack('fs');
  wpUi(true);
}
document.addEventListener('fullscreenchange', () => { const wp = $('#wp'); if (!document.fullscreenElement && wp.classList.contains('fs') && !wp.classList.contains('fs-fake')) afterFull(false); });

// gestos en pantalla completa (táctil): deslizar arriba/abajo a la izquierda = brillo, a la derecha = volumen
const levels = { volume: null, brightness: null };
window.toneaLevels = l => { if (l) Object.assign(levels, l); };
let gest = null, postT = 0, postLast = null;
function throttlePost(m) {
  postLast = m;
  if (Date.now() - postT > 60) { postT = Date.now(); rnPost(m); postLast = null; }
  else setTimeout(() => { if (postLast) { rnPost(postLast); postLast = null; postT = Date.now(); } }, 70);
}
const curVol = () => RN() ? (levels.volume != null ? levels.volume : 0.6) : (W.muted() ? 0 : +$('#wpVol').value / 100);
const curBri = () => RN() ? (levels.brightness != null ? levels.brightness : 0.6) : 1 - (+$('#wp').style.getPropertyValue('--dim') || 0) / 0.8;
function setLevel(kind, v) {
  if (kind === 'v') {
    if (RN()) { levels.volume = v; throttlePost({ type: 'volume', value: +v.toFixed(3) }); }
    else { W.setVolume(Math.round(v * 100)); $('#wpVol').value = Math.round(v * 100); W.setMuted(v === 0); wMuteIcon(); }
  } else if (RN()) { levels.brightness = v; throttlePost({ type: 'brightness', value: +Math.max(0.02, v).toFixed(3) }); }
  else $('#wp').style.setProperty('--dim', ((1 - v) * 0.8).toFixed(3));   // en el navegador: oscurecer el video
  const el = $('#wpLevel'), icon = el.querySelector('i');
  const want = kind === 'v' ? (v ? 'volume' : 'mute') : 'sun';
  if (icon.dataset.icon !== want) { icon.dataset.icon = want; delete icon.dataset.done; paintIcons(el); }
  el.querySelector('span').textContent = Math.round(v * 100) + '%';
  el.style.setProperty('--v', v * 100 + '%');
  el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 900);
}
const shield = $('#wpShield');
shield.addEventListener('pointerdown', e => {
  if (!coarse || !isFull() || $('#wp').classList.contains('locked')) return;
  const r = shield.getBoundingClientRect();
  gest = { x: e.clientX, y: e.clientY, kind: e.clientX - r.left < r.width / 2 ? 'b' : 'v', h: r.height, on: false, start: 0, id: e.pointerId };
});
shield.addEventListener('pointermove', e => {
  if (!gest || e.pointerId !== gest.id) return;
  const dx = e.clientX - gest.x, dy = e.clientY - gest.y;
  if (!gest.on) {
    if (Math.abs(dy) < 14 || Math.abs(dy) < Math.abs(dx)) return;
    gest.on = true; gest.start = gest.kind === 'v' ? curVol() : curBri();
    try { shield.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
  }
  setLevel(gest.kind, Math.max(0, Math.min(1, gest.start - dy / (gest.h * 0.7))));
});
const endGest = () => { if (gest && gest.on) noClickUntil = Date.now() + 350; gest = null; };
shield.addEventListener('pointerup', endGest); shield.addEventListener('pointercancel', endGest);

// ventana flotante del sistema (en la app del teléfono) y la automática al salir de la app con un video sonando
if (RN()) $('#wpPipBtn').hidden = false;
const pipSize = () => { const a = wpAspect(); return { w: Math.round(a * 1000), h: 1000 }; };
$('#wpPipBtn').addEventListener('click', () => rnPost({ type: 'pip', ...pipSize() }));
window.toneaPipChanged = on => { $('#wp').style.setProperty('--ar', wpAspect().toFixed(4)); document.body.classList.toggle('in-pip', !!on); if (on) { closeWpMenu(); openDl(false); } };
let pipAutoOn = null;
function pipAuto() {
  if (!RN()) return;
  const on = wMode !== 'none' && W.playing();
  if (on === pipAutoOn) return;
  pipAutoOn = on; rnPost({ type: 'pip-auto', on, ...pipSize() });
}

// controles en la notificación y la pantalla de bloqueo del teléfono (música de la biblioteca o el video)
let mediaLast = '', mediaOwner = '', mediaT = 0;
window.toneaMediaOut = m => {
  if (m && m.owner) mediaOwner = m.owner;
  if (!RN()) return;
  const { owner, ...rest } = m || {};
  const msg = m ? { type: 'media', ...rest, artwork: rest.artwork ? new URL(rest.artwork, location.href).href : '', duration: Math.round(rest.duration || 0), position: Math.round(rest.position || 0) } : { type: 'media', clear: true };
  const k = JSON.stringify(msg); if (k === mediaLast) return;
  mediaLast = k; rnPost(msg);
};
function videoMedia() {
  if (!wCur || wMode === 'none') return;
  if (!W.playing() && mediaOwner === 'music') return;   // la música manda si el video está parado
  if (window.player && player.playing) return;
  mediaT = Date.now();
  window.toneaMediaOut({ title: $('#wTitle').textContent || wCur.title || '', artist: wCur.channel || (state.info && state.info.channel) || '', artwork: wCur.thumbnail || (state.info && state.info.thumbnail) || '', playing: W.playing(), duration: W.dur(), position: W.time(), kind: 'video', owner: 'video' });
}
window.toneaMediaCmd = cmd => {
  const music = mediaOwner === 'music' && window.player && player.file;
  const seekTo = /^seek:/.test(cmd) ? +cmd.slice(5) : null;
  if (music) {
    if (cmd === 'toggle' || (cmd === 'play' && !player.playing) || (cmd === 'pause' && player.playing)) player.toggle();
    else if (cmd === 'next') player.next(); else if (cmd === 'prev') player.prev();
    else if (seekTo != null) player.seek(seekTo);
    return;
  }
  if (wMode === 'none') return;
  if (cmd === 'toggle') W.playing() ? W.pause() : W.play();
  else if (cmd === 'play') W.play(); else if (cmd === 'pause') W.pause();
  else if (cmd === 'next') $('#wpNext').click(); else if (cmd === 'prev') W.seek(0);
  else if (seekTo != null) W.seek(seekTo);
  setTimeout(wIcon, 300);
};
// cuánto llevas de cada video (para la barra roja de las tarjetas)
let progT = 0;
function saveProgress() {
  const id = wCur && (wCur.id && ytId(wCur.url) === wCur.id ? wCur.id : ytId(wCur.url || ''));
  if (!id || !W.playing()) return;
  const d = W.dur(), t = W.time(); if (!d || d < 30) return;
  const all = store.get('wprog', {});
  all[id] = { t: Math.round(t), d: Math.round(d), at: Date.now() };
  const keys = Object.keys(all); if (keys.length > 400) keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - 400).forEach(k => delete all[k]);
  store.set('wprog', all);
}
function progBar(r) {
  const id = r && (r.id && /^[\w-]{11}$/.test(r.id) ? r.id : ytId(r.url || ''));
  const p = id && store.get('wprog', {})[id];
  if (!p || !p.d || p.t / p.d > 0.95 || p.t < 10) return '';
  return '<span class="vprog"><i style="width:' + Math.round(p.t / p.d * 100) + '%"></i></span>';
}

/* ============ tarjetas, biblioteca, descargas, inicio y estados de WhatsApp ============ */
// En las tarjetas, como en YouTube: el canal en una línea y «vistas · hace X» en la siguiente
function metaLines(r) {
  const stats = [r.views ? fmtCount(r.views) + ' vistas' : '', r.ago].filter(Boolean).join(' · ');
  return (r.channel ? '<span class="m">' + esc(r.channel) + '</span>' : '') + (stats ? '<span class="m">' + esc(stats) + '</span>' : '');
}
function cardMeta(r) { return [r.channel, r.views ? fmtCount(r.views) + ' vistas' : '', r.ago].filter(Boolean).join(' · '); }
function skel(n) { return Array.from({ length: n }, () => '<div class="vcard skel" aria-hidden="true"><div class="vthumb sk"></div><div class="vinfo"><span class="chav sk"></span><span class="sk-lines"><i class="sk"></i><i class="sk"></i></span></div></div>').join(''); }
// ↓ de una tarjeta: la hoja «Descargar» con video o MP3 y la calidad (con el título y la miniatura desde ya)
function openGrabFor(r) {
  window.toneaShared(r.url);
  if (grab && !grab.info) { grab.pre = { title: r.title, thumbnail: r.thumbnail, channel: r.channel }; renderGrab(); }
}
function cardMenu(r) {
  actionSheet(r.title || 'Video', '<div class="act-list">' +
    actBtn('c-dl', 'download', 'Descargar (video o MP3)') + actBtn('c-mp3', 'music', 'Descargar el MP3 ya') + actBtn('c-watch', 'play', 'Ver') +
    actBtn('c-share', 'share', 'Compartir') + actBtn('c-copy', 'copy', 'Copiar el enlace') + '</div>', { card: r });
}
// descargas: todas a la vez
async function jobsAll(what) {
  const jobs = state.jobs || [];
  const pick = what === 'pause' ? jobs.filter(j => j.status === 'downloading' || j.status === 'queued') : what === 'resume' ? jobs.filter(j => j.status === 'paused') : jobs.filter(j => ['done', 'error'].includes(j.status));
  for (const j of pick) {
    try { await api('/api/jobs/' + j.id + (what === 'clear' ? '' : '/' + what), { method: what === 'clear' ? 'DELETE' : 'POST' }); } catch { /* ya cambió */ }
  }
  toast(what === 'pause' ? 'Descargas en pausa' : what === 'resume' ? 'Descargas reanudadas' : 'Lista limpia');
  loadJobs();
}
// selección de varios archivos
function selMode(on) { if (sel.on === on) return; sel.on = on; sel.names.clear(); if (currentView === 'library') renderFiles(); else paintSel(); }
function paintSel() {
  $('#selBar').hidden = !sel.on;
  document.body.classList.toggle('selecting', sel.on);
  $('#selCount').textContent = sel.names.size + (sel.names.size === 1 ? ' seleccionado' : ' seleccionados');
  $('#selPriv').setAttribute('aria-label', state.filter === 'private' ? 'Sacar de la carpeta privada' : 'Mover a la carpeta privada');
  $('#libSelBtn').classList.toggle('on', sel.on);
}
$('#libSelBtn').addEventListener('click', () => selMode(!sel.on));
$('#selCancel').addEventListener('click', () => selMode(false));
$('#selAll').addEventListener('click', () => { const l = libList(); if (sel.names.size === l.length) sel.names.clear(); else l.forEach(f => sel.names.add(f.name)); renderFiles(); });
$('#libViewBtn').addEventListener('click', () => { store.set('libView', store.get('libView', 'list') === 'grid' ? 'list' : 'grid'); renderFiles(); });
$('#selDel').addEventListener('click', async () => {
  const names = [...sel.names]; if (!names.length) return toast('Toca los archivos que quieras eliminar');
  if (!(await uiConfirm({ title: 'Eliminar ' + names.length + (names.length === 1 ? ' archivo' : ' archivos'), text: 'Se borrarán de tu carpeta de descargas. No se puede deshacer.', ok: 'Eliminar', danger: true }))) return;
  let ok = 0;
  for (const n of names) { try { await api('/api/files/' + encodeURIComponent(n) + pvq(), { method: 'DELETE' }); ok++; } catch { /* sigue con los demás */ } }
  toast(ok + (ok === 1 ? ' archivo eliminado' : ' archivos eliminados')); selMode(false); reloadLib();
});
$('#selPriv').addEventListener('click', async () => {
  const names = [...sel.names]; if (!names.length) return toast('Toca los archivos que quieras mover');
  const out = state.filter === 'private';
  if (!out && !(await api('/api/private')).hasPin) return pinSheet('create');
  let ok = 0;
  for (const n of names) { try { await api('/api/files/' + encodeURIComponent(n) + '/private' + (out ? pvq() : ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hide: !out }) }); ok++; } catch { /* sigue */ } }
  toast(ok + (out ? ' devueltos a la biblioteca' : ' movidos a la carpeta privada')); selMode(false); loadFiles(); if (out) loadPrivFiles();
});
// inicio: accesos rápidos sin videos (sitios, lo último descargado y los estados de WhatsApp en el teléfono)
function renderHeroQuick() {
  const box = $('#heroQuick'); if (!box) return;
  const recent = (state.files || []).slice().sort((a, b) => b.mtime - a.mtime).slice(0, 6);
  box.innerHTML =
    '<div class="hq-sites" role="group" aria-label="Descargar de">' + SITES.slice(0, 6).map(([n, u]) => '<button class="hq-site" data-open="' + u + '" title="' + n + '"><b>' + n[0] + '</b><span>' + n + '</span></button>').join('') +
    (state.settings && state.settings.android ? '<button class="hq-site wa" data-status="" title="Estados de WhatsApp"><b>' + ic('chat') + '</b><span>Estados</span></button>' : '') + '</div>' +
    (recent.length ? '<div class="hq-recent"><span class="label">Lo último que descargaste</span><div class="hq-row">' + recent.map(f => '<button class="hq-file" data-act="play" data-file="' + esc(f.name) + '" title="' + esc(f.title || cleanName(f.name)) + '"><span class="hq-cover">' + (coverOf(f) || f.kind === 'audio' ? coverImg(coverOf(f), fileArt(f)) : ic('video')) + '</span><span class="hq-t">' + esc(f.title || cleanName(f.name)) + '</span></button>').join('') + '</div></div>' : '');
  paintIcons(box);
}
api('/api/settings').then(s => { state.settings = s; if (currentView === 'home') renderHeroQuick(); }).catch(() => {});
// estados de WhatsApp: verlos y guardarlos (en la app del teléfono)
function paintStatusBtn() { const b = $('#actBody [data-a="st-save"]'); if (b) b.textContent = 'Guardar' + (actCtx.picked.size ? ' (' + actCtx.picked.size + ')' : ''); }
async function openStatuses() {
  let r;
  try { r = await api('/api/statuses'); } catch (e) { return toast(e.message); }
  if (!r.available) return actionSheet('Estados de WhatsApp', '<p class="muted small">No encontré los estados de WhatsApp en este teléfono. Abre WhatsApp, mira algún estado y vuelve a intentarlo (Tonea necesita el permiso de acceso a todos los archivos).</p>');
  if (!r.items.length) return actionSheet('Estados de WhatsApp', '<p class="muted small">No hay estados ahora mismo. Mira algunos en WhatsApp y vuelve.</p>');
  actionSheet('Estados de WhatsApp', '<p class="muted small">Toca los que quieras guardar. Se guardan en la galería, en la carpeta «Estados de WhatsApp».</p><div class="st-grid">' +
    r.items.map((x, k) => '<button class="st-item" data-a="st-pick" data-k="' + k + '" aria-label="' + (x.kind === 'video' ? 'Video' : 'Foto') + (x.saved ? ' (ya guardado)' : '') + '">' +
      (x.kind === 'video' ? '<video src="' + esc(x.src) + '#t=0.5" preload="metadata" muted playsinline></video><span class="st-badge">' + ic('play') + '</span>' : '<img src="' + esc(x.src) + '" alt="" loading="lazy">') +
      (x.saved ? '<span class="st-saved">Guardado</span>' : '') + '<span class="st-check">' + ic('check') + '</span></button>').join('') + '</div>' +
    '<div class="st-actions"><button class="btn secondary" data-a="st-all">Guardar todos</button><button class="btn primary" data-a="st-save">Guardar</button></div>', { items: r.items, picked: new Set() });
}

// Compartido desde otra app del teléfono (Tonea instalada como app, menú Compartir → Tonea): llega como ?url=… o
// ?text=… (YouTube manda el enlace dentro del texto). Con un enlace, se abre el video; con solo texto, se busca.
(function sharedIn() {
  const q = new URLSearchParams(location.search);
  if (!['url', 'text', 'title'].some(k => q.has(k))) return;
  const all = ['url', 'text', 'title'].map(k => q.get(k) || '').join(' ').trim();
  ['url', 'text', 'title'].forEach(k => q.delete(k));
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  const m = /https?:\/\/[^\s<>"']+/i.exec(all);
  if (m) { inp.value = m[0]; $('#btnClear').hidden = false; openWatch({ url: m[0] }, 'home'); }
  else if (all) { inp.value = all; $('#btnClear').hidden = false; search(all); }
})();

// «Abrir Ajustes» desde la cuenta (usar Tonea desde el teléfono o fuera de casa)
$('#phoneBody').addEventListener('click', e => { if (e.target.closest('[data-open-settings]')) openSheet('settings', true); });
