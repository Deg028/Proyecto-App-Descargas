// Tonea de escritorio (Electron): ventana de la app + navegador integrado para YouTube y otros sitios.
const { app, BrowserWindow, shell, session, Tray, Menu, ipcMain, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');

// Con --lan (Iniciar Tonea.cmd lan / npm run app:lan) el teléfono puede usar Tonea en la misma Wi-Fi, con clave de acceso.
process.env.HOST = process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1';
// Con --tunnel (Iniciar Tonea internet.cmd) se abre además un túnel HTTPS de Cloudflare para usar Tonea fuera de casa.
if (process.argv.includes('--tunnel')) process.env.TONEA_TUNNEL = '1';
// Una carga interrumpida por otra (ERR_ABORTED, -3) es normal al navegar rápido: no debe tumbar la app.
process.on('unhandledRejection', e => console.warn('aviso:', e && e.message ? e.message : e));
const arg = n => { const a = process.argv.find(x => x.startsWith('--' + n + '=')); return a ? a.split('=').slice(1).join('=') : ''; };
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const isHttp = u => /^https?:\/\//i.test(u);

// Medición del arranque (--timing): escribe cuánto tarda cada paso y se cierra. TONEA_USERDATA: otra carpeta de
// datos de Electron, para medir con Tonea abierta.
const TIMING = process.argv.includes('--timing');
const mark = n => { if (TIMING) console.log('TIEMPO ' + n + ' ' + Math.round(process.uptime() * 1000) + ' ms'); };
if (process.env.TONEA_USERDATA) app.setPath('userData', process.env.TONEA_USERDATA);
if (process.platform === 'win32') app.setAppUserModelId('app.tonea.escritorio');   // su propio icono y nombre en la barra de tareas
if (!app.requestSingleInstanceLock()) app.quit();

// Todo lo que se abra dentro del navegador integrado se queda en la app (sin ventanas nuevas).
app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  contents.setWindowOpenHandler(({ url }) => { if (isHttp(url)) contents.loadURL(url); return { action: 'deny' }; });
  contents.on('will-navigate', (ev, url) => { if (!isHttp(url)) ev.preventDefault(); });
});

async function createWindow() {
  mark('electron listo');
  // La ventana sale primero (con el color de fondo de Tonea) y el servidor arranca mientras tanto.

  const win = new BrowserWindow({
    width: Number(arg('size').split('x')[0]) || 1180, height: Number(arg('size').split('x')[1]) || 860, minWidth: 380, minHeight: 600, backgroundColor: '#16100D', autoHideMenuBar: true, title: 'Tonea', icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, webviewTag: true, backgroundThrottling: !arg('shot') }
  });
  mark('ventana visible');
  const { start, PORT } = require('./server');
  const origin = 'http://127.0.0.1:' + PORT;
  mark('servidor cargado');
  try { await start(); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; }
  mark('servidor escuchando');

  session.fromPartition('persist:tonea-browser').setUserAgent(CHROME_UA);
  // La página de Google para vincular un perfil (google.com/device) se abre en el navegador del sistema:
  // Google no permite iniciar sesión en vistas incrustadas.
  const GOOGLE_DEVICE = /^https:\/\/(www\.)?google\.com\/device(\/|\?|$)/i;
  // Compartir: WhatsApp, Telegram, X, Facebook y el correo se abren en el navegador o la app del sistema
  const SHARE_OUT = /^(https:\/\/(wa\.me|t\.me|x\.com|www\.facebook\.com)\/|mailto:)/i;
  win.webContents.setWindowOpenHandler(({ url }) => { if (GOOGLE_DEVICE.test(url) || SHARE_OUT.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(origin)) e.preventDefault(); });
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload; prefs.nodeIntegration = false; prefs.contextIsolation = true;
    params.partition = 'persist:tonea-browser';
    if (params.src && !isHttp(params.src) && params.src !== 'about:blank') e.preventDefault();
  });

  if (process.argv.includes('--debug')) win.webContents.openDevTools({ mode: 'detach' });   // depuración: consola y red de la app
  const shot = arg('shot');
  if (shot) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (arg('runfile')) { // pruebas: guion a ejecutar (si falla, se informa y se sigue: la captura y el cierre no se bloquean)
        try { console.log('RUN ' + await win.webContents.executeJavaScript(fs.readFileSync(arg('runfile'), 'utf8'))); } catch (e) { console.log('RUN ERROR ' + (e && e.message)); }
      }
      await new Promise(r => setTimeout(r, 1500)); // deja repintar antes de capturar
      win.webContents.invalidate();
      fs.writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
      if (arg('probe')) { // diagnóstico: estado y captura del navegador integrado
        const info = await win.webContents.executeJavaScript(`(() => { const w = document.querySelector('webview'); if (!w) return null; try { return { id: w.getWebContentsId(), url: w.getURL(), title: w.getTitle(), loading: w.isLoading() }; } catch (e) { return { error: String(e) }; } })()`);
        console.log('PROBE ' + JSON.stringify(info));
        if (info && info.id) { const { webContents } = require('electron'); fs.writeFileSync(shot.replace(/\.png$/, '-guest.png'), (await webContents.fromId(info.id).capturePage()).toPNG()); }
      }
      app.quit();
    }, Number(arg('wait')) || 3000));
  }
  mark('ventana creada');
  if (TIMING) win.webContents.once('did-finish-load', async () => {
    mark('página cargada');
    await new Promise(r => setTimeout(r, 1500));
    const p = await win.webContents.executeJavaScript('JSON.stringify(Object.fromEntries(performance.getEntriesByType("paint").map(e => [e.name, Math.round(e.startTime)])))');
    console.log('TIEMPO pintura (desde que la página empieza) ' + p);
    if (process.env.TONEA_TIMING_DETAIL) console.log('DETALLE ' + await win.webContents.executeJavaScript('JSON.stringify({ nav: (({ responseEnd, domInteractive, domContentLoadedEventEnd, loadEventEnd }) => ({ responseEnd, domInteractive, domContentLoadedEventEnd, loadEventEnd }))(performance.getEntriesByType("navigation")[0].toJSON()), res: performance.getEntriesByType("resource").map(r => [r.name.replace(location.origin, ""), Math.round(r.startTime), Math.round(r.duration)]).sort((x, y) => y[2] - x[2]).slice(0, 12), lt: performance.getEntriesByType("longtask").length })'));
    app.quit();
  });
  win.loadURL(origin + (arg('view') ? '#' + arg('view') : ''));
  setupPlayer(win);
}

// Reproductor: icono en la bandeja con los controles, la ventana se esconde (en vez de cerrarse) mientras suena
// música, y mini reproductor (una tira pequeña siempre encima, abajo a la derecha).
let tray = null;
function setupPlayer(win) {
  let song = { title: '', artist: '', playing: false }, normal = null;
  const cmd = c => win.webContents.send('player-cmd', c);
  const showWin = () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'public', 'icon-192.png')).resize({ width: 16, height: 16 }));
  const menu = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: song.title ? (song.title + (song.artist ? ' · ' + song.artist : '')).slice(0, 64) : 'Nada sonando', enabled: false },
    { type: 'separator' },
    { label: song.playing ? 'Pausar' : 'Reproducir', enabled: !!song.title, click: () => cmd('toggle') },
    { label: 'Siguiente', enabled: !!song.title, click: () => cmd('next') },
    { label: 'Anterior', enabled: !!song.title, click: () => cmd('prev') },
    { type: 'separator' },
    { label: 'Mostrar Tonea', click: showWin },
    { label: 'Salir', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
  tray.setToolTip('Tonea'); menu();
  tray.on('click', showWin);
  ipcMain.on('player-state', (_e, s) => { song = s || song; tray.setToolTip(song.title ? 'Tonea · ' + song.title : 'Tonea'); menu(); });
  app.on('second-instance', showWin);
  app.on('before-quit', () => { app.isQuitting = true; });
  win.on('close', e => {
    if (song.playing && !app.isQuitting) { e.preventDefault(); win.hide(); tray.displayBalloon && tray.displayBalloon({ title: 'Tonea sigue sonando', content: 'Está en la bandeja del sistema. Clic derecho en el icono para controlarla o salir.' }); }
  });
  // YouTube Music: se inicia sesión en una ventana propia (con su sesión aparte) y se devuelve la cookie de
  // music.youtube.com para que Tonea vea tu inicio, tus mixes y tu biblioteca. Con el identificador de Firefox:
  // Google rechaza más a menudo los inicios de sesión en ventanas de Chromium incrustado.
  const YTM_LOGIN = 'https://accounts.google.com/ServiceLogin?service=youtube&passive=true&continue=' + encodeURIComponent('https://music.youtube.com/');
  const FIREFOX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
  const ytmSes = () => { const s = session.fromPartition('persist:tonea-ytm'); s.setUserAgent(FIREFOX_UA); return s; };
  let ytmWin = null;
  ipcMain.handle('ytm-login', () => new Promise(resolve => {
    if (ytmWin && !ytmWin.isDestroyed()) { ytmWin.focus(); return resolve(''); }
    const ses = ytmSes();
    const w = ytmWin = new BrowserWindow({ parent: win, width: 500, height: 720, title: 'Iniciar sesión en YouTube Music', autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false } });
    let done = false;
    const finish = v => { if (done) return; done = true; resolve(v); if (!w.isDestroyed()) w.close(); };
    const check = async url => {
      if (!/^https:\/\/music\.youtube\.com\//.test(url)) return;
      const list = await ses.cookies.get({ url: 'https://music.youtube.com' });
      if (list.some(c => c.name === 'SAPISID' || c.name === '__Secure-3PAPISID')) finish(list.map(c => c.name + '=' + c.value).join('; '));
    };
    w.webContents.on('did-navigate', (_e, url) => check(url));
    w.webContents.on('did-navigate-in-page', (_e, url) => check(url));
    w.webContents.setWindowOpenHandler(({ url }) => { if (isHttp(url)) w.loadURL(url); return { action: 'deny' }; });
    w.on('closed', () => { ytmWin = null; finish(''); });
    w.loadURL(YTM_LOGIN);
  }));
  // al cerrar la sesión en Tonea también se borra la de esa ventana
  ipcMain.handle('ytm-logout', () => ytmSes().clearStorageData().then(() => true, () => false));
  ipcMain.handle('player-mini', (_e, on) => {
    if (on) {
      if (!normal) normal = win.getBounds();
      const wa = screen.getDisplayMatching(win.getBounds()).workArea;
      win.setMinimumSize(320, 90);
      win.setBounds({ x: wa.x + wa.width - 500, y: wa.y + wa.height - 160, width: 480, height: 150 });
      win.setContentSize(480, 112);
      win.setAlwaysOnTop(true, 'floating');
    } else {
      win.setAlwaysOnTop(false);
      win.setMinimumSize(380, 600);
      if (normal) win.setBounds(normal);
      normal = null;
    }
    return on;
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
