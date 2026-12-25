// Motor de Tonea en el teléfono: el servidor de Tonea (Node.js móvil) con yt-dlp, QuickJS y ffmpeg de youtubedl-android.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

const Native = Platform.OS === 'android' ? requireOptionalNativeModule('ToneaEngine') : null;

export const available = !!Native;
// Arranca el servidor (solo una vez por proceso). folder: carpeta de música relativa al almacenamiento interno.
// Devuelve { port, downloads }.
export const start = folder => Native.start({ folder });
export const hasAllFilesAccess = () => (Native ? Native.hasAllFilesAccess() : false);
export const openAllFilesSettings = () => Native && Native.openAllFilesSettings();
// Cookies que tienen las WebViews de la app para esa dirección (texto «a=1; b=2»; incluye las HttpOnly).
export const cookies = url => (Native ? Native.cookies(url) : '');
// Ajustes de Android para duplicar la pantalla en el TV.
export const openCastSettings = () => (Native ? Native.openCastSettings() : false);
// Lo compartido con «Descargar con Tonea»: takeShared() al abrir la app (una sola vez) y onShare(cb) con la app abierta.
export const takeShared = () => (Native ? Native.takeShared() : '');
export const onShare = cb => (Native && Native.addListener ? Native.addListener('onShare', e => cb(e && e.text)) : { remove() {} });
export const status = () => (Native ? Native.status() : { started: false, error: 'Solo en Android' });
// Lo que suena, en la notificación y la pantalla de bloqueo: { title, artist, artwork, playing, duration, position } o { clear: true }
export const media = m => { if (Native) Native.media(m || { clear: true }); };
// Botones de la notificación, la pantalla de bloqueo y los auriculares: 'play' | 'pause' | 'next' | 'prev' | 'seek:<segundos>'
export const onMediaCmd = cb => (Native && Native.addListener ? Native.addListener('onMediaCmd', e => cb(e && e.cmd)) : { remove() {} });
// Ventana flotante (imagen en imagen) con la proporción del video; pipAuto: entrar sola al salir de la app
export const pip = (w, h) => (Native ? Native.pip(Number(w) || 16, Number(h) || 9) : false);
export const pipAuto = (on, w, h) => { if (Native) Native.pipAuto(!!on, Number(w) || 16, Number(h) || 9); };
export const onPip = cb => (Native && Native.addListener ? Native.addListener('onPip', e => cb(!!(e && e.on))) : { remove() {} });
// Brillo de la pantalla (0..1; null = el del sistema), volumen de la música (0..1) y sus valores actuales
export const brightness = v => (Native ? Native.brightness(v == null ? -1 : Number(v)) : false);
export const volume = v => (Native ? Native.volume(Number(v) || 0) : false);
export const levels = () => (Native ? Native.levels() : { volume: 1, brightness: 0.5 });
// 'landscape' (pantalla completa) | 'portrait' | 'auto'
export const orientation = mode => (Native ? Native.orientation(String(mode || 'auto')) : false);
