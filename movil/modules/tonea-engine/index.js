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
export const status = () => (Native ? Native.status() : { started: false, error: 'Solo en Android' });
