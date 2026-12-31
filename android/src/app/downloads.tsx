import React from 'react';
import { NativeModules, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Download, FileText, Search } from 'lucide-react-native';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentInput } from '../components/ui/fluent-input';
import { FluentText as Text } from '../components/ui/fluent-text';
import { LoadingIndicator } from '../components/ui/loading-indicator';
import { showFluentDialog } from '../components/ui/fluent-dialog';
import { useAuth } from '../hooks/useAuth';
import { useAppAccent, useAppAccentForeground } from '../hooks/useAppAccent';
import { useThemePreference } from '../hooks/useThemePreference';
import { COLORS } from '../lib/config';

type DownloadEntry = {
  uri: string;
  filename: string;
  category: string;
  savedAt: number;
  size: number;
};

type DownloadsModule = {
  listDownloads: (ownerKey: string) => Promise<DownloadEntry[]>;
  openDownload: (uri: string, ownerKey: string) => Promise<void>;
};

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DownloadsScreen() {
  const auth = useAuth();
  const accent = useAppAccent();
  const accentForeground = useAppAccentForeground();
  const { isDark } = useThemePreference();
  const [entries, setEntries] = React.useState<DownloadEntry[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState('All');
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const ownerKey = auth.user ? `${auth.user.companyId ?? ''}:${auth.user.id}` : '';

  const refresh = React.useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const downloads = NativeModules.PayslipDownloads as DownloadsModule | undefined;
      if (!downloads) throw new Error('Downloads are unavailable in this app version.');
      setEntries(ownerKey ? await downloads.listDownloads(ownerKey) : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load downloads.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [ownerKey]);

  useFocusEffect(React.useCallback(() => { void refresh(); }, [refresh]));

  const categories = React.useMemo(() => ['All', ...new Set(entries.map((entry) => entry.category || 'Other'))], [entries]);
  const sections = React.useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const filtered = entries.filter((entry) =>
      (category === 'All' || (entry.category || 'Other') === category) &&
      (!term || entry.filename.toLocaleLowerCase().includes(term)),
    );
    const grouped = new Map<string, DownloadEntry[]>();
    for (const entry of filtered) {
      const group = entry.category || 'Other';
      grouped.set(group, [...(grouped.get(group) ?? []), entry]);
    }
    return [...grouped].map(([title, data]) => ({ title, data }));
  }, [category, entries, search]);

  const open = async (entry: DownloadEntry) => {
    try {
      const downloads = NativeModules.PayslipDownloads as DownloadsModule | undefined;
      if (!downloads) throw new Error('Downloads are unavailable in this app version.');
      await downloads.openDownload(entry.uri, ownerKey);
    } catch (caught) {
      showFluentDialog('Could not open file', caught instanceof Error ? caught.message : 'Please try again.');
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: background }]}>
      <MobileTopBar auth={auth} title="Downloads" />
      <SectionList
        sections={sections}
        keyExtractor={(entry) => `${entry.uri}-${entry.savedAt}`}
        contentContainerStyle={styles.content}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh(true)} tintColor={accent} />}
        ListHeaderComponent={<>
          <View style={styles.heading}>
            <Download size={25} color={accent} />
            <View style={styles.headingCopy}>
              <Text style={[styles.title, { color: foreground }]}>Your downloads</Text>
              <Text style={[styles.subtitle, { color: muted }]}>Files saved from Umoja HRMS on this device.</Text>
            </View>
            <Text style={[styles.count, { color: muted }]}>{entries.length}</Text>
          </View>
          <View style={styles.searchWrap}>
            <Search size={18} color={muted} style={styles.searchIcon} />
            <FluentInput value={search} onChangeText={setSearch} placeholder="Search downloads" accessibilityLabel="Search downloads" style={styles.searchInput} />
          </View>
          {categories.length > 1 ? <View style={styles.categories}>
            {categories.map((item) => {
              const selected = category === item;
              const count = item === 'All' ? entries.length : entries.filter((entry) => (entry.category || 'Other') === item).length;
              return <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setCategory(item)} style={[styles.chip, { borderColor: selected ? accent : border, backgroundColor: selected ? accent : 'transparent' }]}>
                <Text style={[styles.chipText, { color: selected ? accentForeground : foreground }]}>{item} {count}</Text>
              </Pressable>;
            })}
          </View> : null}
          {error ? <Text style={[styles.message, { color: COLORS.error }]}>{error}</Text> : null}
          {loading ? <LoadingIndicator /> : null}
          {!loading && !error && sections.length === 0 ? <View style={styles.empty}>
            <FileText size={30} color={accent} />
            <Text style={[styles.emptyTitle, { color: foreground }]}>{entries.length ? 'No matching downloads' : 'No downloads yet'}</Text>
            <Text style={[styles.subtitle, { color: muted, textAlign: 'center' }]}>{entries.length ? 'Try another search or category.' : 'Files you download from Umoja HRMS will appear here.'}</Text>
          </View> : null}
        </>}
        renderSectionHeader={({ section }) => <Text style={[styles.sectionTitle, { color: foreground }]}>{section.title}</Text>}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.filename}`} onPress={() => void open(item)} style={[styles.row, { borderBottomColor: border }]}>
          <FileText size={23} color={accent} />
          <View style={styles.fileCopy}>
            <Text numberOfLines={2} style={[styles.filename, { color: foreground }]}>{item.filename}</Text>
            <Text style={[styles.metadata, { color: muted }]}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(item.savedAt))} · {fileSize(item.size)}</Text>
          </View>
          <Text style={[styles.openLabel, { color: accent }]}>Open</Text>
        </Pressable>}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, flexGrow: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  headingCopy: { flex: 1, minWidth: 0 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 3 },
  count: { fontSize: 14, fontWeight: '700' },
  searchWrap: { position: 'relative' },
  searchIcon: { position: 'absolute', left: 13, top: 15, zIndex: 1 },
  searchInput: { paddingLeft: 40 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { minHeight: 36, paddingHorizontal: 13, borderWidth: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 12, fontWeight: '600' },
  sectionTitle: { fontSize: 14, fontWeight: '700', marginTop: 15, marginBottom: 5 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 72, paddingVertical: 13, gap: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  fileCopy: { flex: 1, minWidth: 0 },
  filename: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  metadata: { fontSize: 11, marginTop: 4 },
  openLabel: { fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  message: { fontSize: 13, marginVertical: 12 },
});
