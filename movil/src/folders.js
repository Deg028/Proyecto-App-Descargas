// Carpeta del teléfono donde se guardan las canciones que llegan de Tonea del PC (p. ej. la de Snaptube Audio), para
// que se vean en el administrador de archivos y en cualquier reproductor de música. Android solo deja escribir en una
// carpeta compartida si la eliges tú una vez en su selector; el permiso queda guardado.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File } from 'expo-file-system';

const KEY = 'tonea.folder.audio';
const DOCS = 'content://com.android.externalstorage.documents/document/primary%3A';
// el selector se abre ya en la carpeta de audio de Snaptube (si no existe, Android abre la raíz y se elige otra)
export const SNAPTUBE_AUDIO = DOCS + encodeURIComponent('snaptube/download/SnapTube Audio');

// '' = aún no se ha elegido; 'none' = solo en la Biblioteca de Tonea; si no, la dirección de la carpeta
export const getAudioFolder = async () => (await AsyncStorage.getItem(KEY)) || '';
export const setAudioFolder = v => AsyncStorage.setItem(KEY, v);

// Nombre legible: «content://…/tree/primary%3Asnaptube%2Fdownload%2FSnapTube%20Audio» → «snaptube/download/SnapTube Audio»
export function folderLabel(uri) {
  if (!uri || uri === 'none') return '';
  const m = /\/tree\/([^/]+)/.exec(uri);
  const path = decodeURIComponent(m ? m[1] : uri).replace(/^primary:/, '');
  return path || 'Almacenamiento interno';
}

// Abre el selector de carpetas de Android. Devuelve la carpeta elegida o '' si se cancela.
export async function pickAudioFolder() {
  if (Platform.OS !== 'android') return '';
  try {
    const dir = await Directory.pickDirectoryAsync(SNAPTUBE_AUDIO);
    if (!dir || !dir.uri) return '';
    await setAudioFolder(dir.uri);
    return dir.uri;
  } catch { return ''; }
}

// Mueve a la carpeta elegida un archivo recién copiado a la Biblioteca de Tonea. Devuelve la ficha con su nueva
// dirección (la Biblioteca lo sigue mostrando y reproduciendo desde allí). Si falla, el archivo se queda en Tonea.
export async function moveToFolder(entry, folder) {
  if (!folder || folder === 'none') return entry;
  const f = new File(entry.uri);
  await f.move(new Directory(folder), { overwrite: true });
  return { ...entry, uri: f.uri, folder: folderLabel(folder) };
}
