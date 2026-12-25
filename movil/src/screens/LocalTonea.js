// Tonea completo en el teléfono, sin PC: arranca el motor (el servidor de Tonea con yt-dlp, dentro de la app) y abre
// su interfaz. Las descargas van directo a la carpeta de música (la de Snaptube Audio si Android da permiso).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Linking, PermissionsAndroid, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Engine from '../../modules/tonea-engine';
import { C } from '../theme';

const FOLDER = 'snaptube/download/SnapTube Audio';
const ASKED = 'tonea.permiso.archivos';
const NOTIF_ASKED = 'tonea.permiso.notificaciones';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// En el teléfono los archivos ya están guardados: «Guardar» solo dice dónde.
const INJECT = `(function () {
  if (window.__toneaLocal) return; window.__toneaLocal = true;
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href*="/files/"][download]');
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'saved' }));
  }, true);
})(); true;`;

export default function LocalTonea({ onUsePc }) {
  const [phase, setPhase] = useState('inicio'), [error, setError] = useState(''), [url, setUrl] = useState('');
  const [downloads, setDownloads] = useState(''), [canBack, setCanBack] = useState(false), [note, setNote] = useState('');
  const web = useRef(null), noteTimer = useRef(null), waiting = useRef(false);
  // ventana para iniciar sesión en YouTube Music (sus cookies se pasan a Tonea para tus recomendaciones)
  const [ytm, setYtm] = useState(false), ytmSent = useRef(false);

  const flash = (msg, ms = 4000) => { clearTimeout(noteTimer.current); setNote(msg); noteTimer.current = setTimeout(() => setNote(''), ms); };
  useEffect(() => () => clearTimeout(noteTimer.current), []);

  const boot = useCallback(async () => {
    setPhase('arrancando'); setError('');
    try {
      const { port, downloads: dl } = await Engine.start(FOLDER);
      setDownloads(dl);
      const base = 'http://127.0.0.1:' + port;
      // la primera vez se descomprimen Python, ffmpeg y el servidor: puede tardar un poco
      for (let i = 0; i < 180; i++) {
        try { const r = await fetch(base + '/api/health'); if (r.ok) { setUrl(base); setPhase('listo'); return; } } catch { /* aún arrancando */ }
        const st = Engine.status();
        if (st.error) throw new Error(st.error);
        await sleep(500);
      }
      throw new Error('El motor tardó demasiado en arrancar.');
    } catch (e) { setError(e.message || String(e)); setPhase('error'); }
  }, []);

  // Primera vez: se pide el permiso de archivos (para guardar en la carpeta de Snaptube Audio).
  useEffect(() => {
    (async () => {
      if (Engine.hasAllFilesAccess() || (await AsyncStorage.getItem(ASKED))) return boot();
      setPhase('permiso');
    })();
  }, [boot]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active' && waiting.current && Engine.hasAllFilesAccess()) { waiting.current = false; boot(); }
    });
    return () => sub.remove();
  }, [boot]);

  // «Descargar con Tonea» desde el menú Compartir: el enlace va al panel de descarga de la interfaz. Si la interfaz
  // aún no ha cargado, espera a que lo haga (pendingShare).
  const pendingShare = useRef(''), webReady = useRef(false);
  const deliverShare = useCallback(text => {
    if (!text) return;
    if (!webReady.current || !web.current) { pendingShare.current = text; return; }
    pendingShare.current = '';
    web.current.injectJavaScript(`window.toneaShared && window.toneaShared(${JSON.stringify(text)}); true;`);
  }, []);
  useEffect(() => {
    if (phase !== 'listo') return;
    deliverShare(Engine.takeShared());
    const sub = Engine.onShare(deliverShare);
    const app = AppState.addEventListener('change', s => { if (s === 'active') deliverShare(Engine.takeShared()); });
    return () => { sub.remove(); app.remove(); };
  }, [phase, deliverShare]);

  // Botones de la notificación de lo que suena (y de la pantalla de bloqueo y los auriculares) → la interfaz.
  // Ventana flotante: la interfaz muestra solo el video mientras está en la ventana pequeña.
  const [pip, setPip] = useState(false);
  const inject = useCallback(js => { if (web.current) web.current.injectJavaScript(js + '; true;'); }, []);
  useEffect(() => {
    if (phase !== 'listo') return;
    const a = Engine.onMediaCmd(cmd => cmd && inject(`window.toneaMediaCmd && window.toneaMediaCmd(${JSON.stringify(String(cmd))})`));
    const b = Engine.onPip(on => { setPip(on); inject(`window.toneaPipChanged && window.toneaPipChanged(${on ? 'true' : 'false'})`); });
    return () => { a.remove(); b.remove(); Engine.media({ clear: true }); Engine.brightness(null); Engine.pipAuto(false); };
  }, [phase, inject]);

  // Android 13 o más nuevo: permiso para las notificaciones de las descargas (se pide una vez, ya con Tonea abierto)
  useEffect(() => {
    if (phase !== 'listo' || Platform.OS !== 'android' || Platform.Version < 33) return;
    (async () => {
      if (await AsyncStorage.getItem(NOTIF_ASKED)) return;
      await AsyncStorage.setItem(NOTIF_ASKED, '1');
      try { await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS); } catch { /* sin permiso: las descargas siguen igual */ }
    })();
  }, [phase]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (ytm) { setYtm(false); return true; }
      if (phase === 'listo' && canBack && web.current) { web.current.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [phase, canBack, ytm]);

  // Al llegar a music.youtube.com con la sesión iniciada, la cookie va al perfil abierto en Tonea.
  function onYtmNav(n) {
    if (n.loading || ytmSent.current || !/^https:\/\/music\.youtube\.com\//.test(n.url)) return;
    const cookie = Engine.cookies('https://music.youtube.com');
    if (!/(^|;\s*)(__Secure-3PAPISID|SAPISID)=/.test(cookie)) return;   // todavía sin sesión
    ytmSent.current = true; setYtm(false);
    web.current && web.current.injectJavaScript(`window.toneaYtmCookie && window.toneaYtmCookie(${JSON.stringify(cookie)}); true;`);
  }

  async function onMessage(e) {
    let msg; try { msg = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (msg.type === 'share' && msg.url) {
      const message = msg.title ? msg.title + '\n' + msg.url : msg.url;
      try { await Share.share({ message, url: msg.url, title: msg.title || 'Compartir' }, { dialogTitle: 'Compartir' }); } catch { flash('No se pudo abrir el menú de compartir.'); }
    } else if (msg.type === 'saved') flash('Ya está guardado en el teléfono: ' + shortPath(downloads));
    else if (msg.type === 'ytm-login') { ytmSent.current = false; setYtm(true); }
    else if (msg.type === 'media') Engine.media(msg);
    else if (msg.type === 'pip') Engine.pip(msg.w, msg.h);
    else if (msg.type === 'pip-auto') Engine.pipAuto(msg.on, msg.w, msg.h);
    else if (msg.type === 'brightness') Engine.brightness(msg.reset ? null : msg.value);
    else if (msg.type === 'volume') Engine.volume(msg.value);
    else if (msg.type === 'levels-get') inject(`window.toneaLevels && window.toneaLevels(${JSON.stringify(Engine.levels())})`);
    else if (msg.type === 'orientation') Engine.orientation(msg.mode);
    else if (msg.type === 'cast') {
      // La WebView no tiene Chromecast: se duplica la pantalla del teléfono en el TV, o se abre el video en la app de
      // YouTube (que sí envía al Chromecast o al TV).
      const yt = /youtube\.com|youtu\.be/.test(msg.url || '');
      Alert.alert('Ver en el TV', yt ? 'Elige cómo enviarlo al TV.' : 'Se duplica la pantalla del teléfono en el TV.', [
        { text: 'Duplicar pantalla', onPress: () => { if (!Engine.openCastSettings()) flash('Este teléfono no tiene la opción de duplicar pantalla.'); } },
        ...(yt ? [{ text: 'Abrir en YouTube', onPress: () => Linking.openURL(msg.url).catch(() => flash('No se pudo abrir YouTube.')) }] : []),
        { text: 'Cancelar', style: 'cancel' }
      ]);
    }
  }

  if (phase === 'permiso') {
    return (
      <SafeAreaView style={s.fill}>
        <StatusBar style="light" />
        <View style={s.box}>
          <Text style={s.logo} accessibilityRole="header">Tonea</Text>
          <Text style={s.p}>Tus canciones se guardan en la carpeta de Snaptube Audio, para verlas en cualquier reproductor.</Text>
          <Text style={s.small}>Android pide un permiso para eso: en la pantalla que se abre, activa «Permitir el acceso para administrar todos los archivos» y vuelve a Tonea.</Text>
          <Pressable accessibilityRole="button" onPress={() => { waiting.current = true; Engine.openAllFilesSettings(); }} style={({ pressed }) => [s.btn, pressed && { opacity: 0.8 }]}><Text style={s.btnT}>Dar permiso</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={async () => { await AsyncStorage.setItem(ASKED, '1'); boot(); }} style={s.ghost}><Text style={s.ghostT}>Ahora no (guardar dentro de Tonea)</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (phase !== 'listo') {
    return (
      <SafeAreaView style={s.fill}>
        <StatusBar style="light" />
        <View style={[s.box, phase !== 'error' && s.center]}>
          <Text style={s.logo} accessibilityRole="header">Tonea</Text>
          {phase === 'error' ? <>
            <Text style={s.p}>No se pudo arrancar Tonea en el teléfono.</Text>
            <Text style={s.small} selectable>{error}</Text>
            <Pressable accessibilityRole="button" onPress={boot} style={s.btn}><Text style={s.btnT}>Reintentar</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={onUsePc} style={s.ghost}><Text style={s.ghostT}>Usar Tonea del PC</Text></Pressable>
          </> : <>
            <ActivityIndicator color={C.accent} size="large" style={{ marginVertical: 18 }} />
            <Text style={[s.small, { textAlign: 'center' }]} accessibilityLiveRegion="polite">Preparando Tonea…{'\n'}La primera vez tarda unos segundos.</Text>
          </>}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.fill} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <WebView
        ref={web} source={{ uri: url }} style={s.fill} containerStyle={{ backgroundColor: C.bg }}
        javaScriptEnabled domStorageEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} allowsFullscreenVideo
        setSupportMultipleWindows={false} originWhitelist={['http://*', 'https://*']}
        injectedJavaScriptBeforeContentLoaded={"document.documentElement.classList.add('in-app', 'on-phone'); true;"}
        injectedJavaScript={INJECT} onMessage={onMessage}
        // Lo que no es Tonea (google.com/device para vincular Google, enlaces de YouTube…) se abre en el navegador:
        // Google no deja iniciar sesión dentro de una WebView.
        onShouldStartLoadWithRequest={req => {
          if (req.isTopFrame === false || req.url.startsWith(url) || req.url.startsWith('about:') || req.url.startsWith('blob:') || req.url.startsWith('data:')) return true;
          if (/^https?:\/\//.test(req.url)) { Linking.openURL(req.url).catch(() => flash('No se pudo abrir el navegador.')); return false; }
          return false;
        }}
        onNavigationStateChange={n => setCanBack(n.canGoBack)}
        onLoadEnd={() => { webReady.current = true; if (pendingShare.current) setTimeout(() => deliverShare(pendingShare.current), 600); }}
        onContentProcessDidTerminate={() => { Engine.media({ clear: true }); if (web.current) web.current.reload(); }}
        startInLoadingState renderLoading={() => <View style={[s.fill, s.center]}><ActivityIndicator color={C.accent} size="large" /></View>}
      />
      {ytm && !pip && (
        <View style={s.overlay}>
          <View style={s.bar}>
            <Text style={s.barT} accessibilityRole="header">Iniciar sesión en YouTube Music</Text>
            <Pressable accessibilityRole="button" onPress={() => setYtm(false)} style={s.barBtn}><Text style={s.barBtnT}>Cancelar</Text></Pressable>
          </View>
          <WebView
            source={{ uri: YTM_LOGIN }} style={s.fill} containerStyle={{ backgroundColor: '#fff' }}
            javaScriptEnabled domStorageEnabled thirdPartyCookiesEnabled setSupportMultipleWindows={false}
            onNavigationStateChange={onYtmNav} onLoadEnd={e => onYtmNav({ ...e.nativeEvent, loading: false })}
            startInLoadingState renderLoading={() => <View style={[s.fill, s.center]}><ActivityIndicator color={C.accent} size="large" /></View>}
          />
        </View>
      )}
      {!!note && !pip && <View style={s.toast} accessibilityLiveRegion="polite"><Text style={s.toastT}>{note}</Text></View>}
    </SafeAreaView>
  );
}

// Inicio de sesión de Google que vuelve a music.youtube.com (si ya hay sesión en la WebView, va directo).
const YTM_LOGIN = 'https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=' + encodeURIComponent('https://music.youtube.com/');

// «/storage/emulated/0/snaptube/download/SnapTube Audio» → «snaptube/download/SnapTube Audio»
const shortPath = p => String(p || '').replace(/^\/storage\/emulated\/0\//, '') || 'la carpeta de Tonea';

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.bg }, center: { alignItems: 'center', justifyContent: 'center' },
  box: { flex: 1, padding: 24, justifyContent: 'center', gap: 14 },
  logo: { color: C.accent, fontSize: 36, fontWeight: '800', letterSpacing: -0.5 }, p: { color: C.ink, fontSize: 18, fontWeight: '600', lineHeight: 26 },
  small: { color: C.muted, fontSize: 15, lineHeight: 22 },
  btn: { minHeight: 52, borderRadius: 26, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, btnT: { color: C.accentInk, fontSize: 17, fontWeight: '800' },
  ghost: { minHeight: 52, borderRadius: 26, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }, ghostT: { color: C.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  // (React Native 0.88 ya no trae StyleSheet.absoluteFillObject)
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, elevation: 10, backgroundColor: C.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  barT: { flex: 1, color: C.ink, fontSize: 17, fontWeight: '700' },
  barBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: C.border, justifyContent: 'center' }, barBtnT: { color: C.ink, fontSize: 15, fontWeight: '700' },
  toast: { position: 'absolute', left: 16, right: 16, bottom: 24, padding: 14, borderRadius: 16, backgroundColor: C.surface2 }, toastT: { color: C.ink, fontSize: 14, lineHeight: 20 }
});
