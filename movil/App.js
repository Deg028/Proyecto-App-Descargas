// Tonea móvil. En Android, Tonea completo funciona dentro de la app, sin PC (LocalTonea: el mismo servidor del PC con
// yt-dlp). Como alternativas: usar Tonea del PC por la Wi-Fi (PcWebView) o la música con licencia libre (pestañas).
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Search from './src/screens/Search';
import Library from './src/screens/Library';
import Settings from './src/screens/Settings';
import Player from './src/screens/Player';
import PcWebView from './src/screens/PcWebView';
import LocalTonea from './src/screens/LocalTonea';
import * as Engine from './modules/tonea-engine';
import { deleteEntry } from './src/downloader';
import { loadLibrary, loadSettings, saveLibrary, saveSettings } from './src/storage';
import { C } from './src/theme';

const TABS = [['pc', 'Tonea'], ['search', 'Música libre'], ['library', 'Teléfono'], ['settings', 'Ajustes']];

export default function App() {
  const [tab, setTab] = useState('search'), [settings, setSettings] = useState({ jamendoKey: '' });
  const [library, setLibrary] = useState([]), [playing, setPlaying] = useState(null), [pc, setPc] = useState(!Engine.available), [ready, setReady] = useState(false);
  const [local, setLocal] = useState(Engine.available);

  useEffect(() => { Promise.all([loadSettings(), loadLibrary()]).then(([s, l]) => { setSettings(s); setLibrary(l); setReady(true); }); }, []);

  const onDownloaded = useCallback(entry => setLibrary(prev => {
    const next = [entry, ...prev.filter(e => e.id !== entry.id)];
    saveLibrary(next); return next;
  }), []);
  const onDelete = useCallback(entry => { deleteEntry(entry); setLibrary(prev => { const next = prev.filter(e => e.id !== entry.id); saveLibrary(next); return next; }); }, []);
  const onSave = useCallback(async s => { await saveSettings(s); setSettings(s); }, []);

  if (local) return <SafeAreaProvider><LocalTonea onUsePc={() => { setLocal(false); setPc(true); }} /></SafeAreaProvider>;
  if (pc) return <SafeAreaProvider><PcWebView onBack={() => setPc(false)} onDownloaded={onDownloaded} /></SafeAreaProvider>;
  if (!ready) return <View style={s.fill} />;

  return (
    <SafeAreaProvider><SafeAreaView style={s.fill}>
      <StatusBar style="light" />
      <View style={s.fill}>
        {tab === 'search' && <Search settings={settings} onDownloaded={onDownloaded} onOpenSettings={() => setTab('settings')} />}
        {tab === 'library' && <Library library={library} onPlay={setPlaying} onDelete={onDelete} />}
        {tab === 'settings' && <Settings settings={settings} onSave={onSave} onOpenPc={() => setPc(true)} />}
      </View>
      <View style={s.tabs} accessibilityRole="tablist">
        {TABS.map(([id, label]) => (
          <Pressable key={id} onPress={() => (id === 'pc' ? setPc(true) : setTab(id))} style={[s.tab, tab === id && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === id }}>
            <Text style={[s.tabT, tab === id && s.tabTOn]}>{label}{id === 'library' && library.length ? ' (' + library.length + ')' : ''}</Text>
          </Pressable>
        ))}
      </View>
      <Player entry={playing} onClose={() => setPlaying(null)} />
    </SafeAreaView></SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.bg },
  tabs: { flexDirection: 'row', gap: 8, padding: 10, backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  tab: { flex: 1, minHeight: 52, borderRadius: 26, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' }, tabOn: { backgroundColor: C.accent },
  tabT: { color: C.muted, fontWeight: '700', fontSize: 13, textAlign: 'center' }, tabTOn: { color: C.accentInk }
});
