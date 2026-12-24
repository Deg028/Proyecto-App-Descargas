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
