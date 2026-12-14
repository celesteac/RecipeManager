import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { HoverButton } from '@/components/HoverButton';
import { Icon } from '@/components/Icon';
import { Button, Page, useIsWide } from '@/components/ui';
import {
  checkIsAdmin,
  downloadFeedbackSpreadsheet,
  feedbackPictureUrls,
  formatWhen,
  KIND_LABEL,
  loadAllFeedback,
  pageLabel,
  setFeedbackDone,
  sheetFormula,
  type FeedbackKind,
  type FeedbackReport,
} from '@/lib/feedback';
import { useFeedbackInboxCount } from '@/lib/useAdmin';
import { colors, fonts } from '@/theme';

type Filter = 'all' | FeedbackKind;
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['bug', 'Bugs'],
  ['feature', 'Existing features'],
  ['idea', 'Ideas'],
];
const TAG: Record<FeedbackKind, { bg: string; fg: string }> = {
  bug: { bg: colors.dangerTint, fg: colors.dangerDark },
  feature: { bg: colors.tagBg, fg: colors.tagText },
  idea: { bg: colors.primaryTint, fg: colors.primaryDark },
};

/** Every tester's feedback, for the admin account only. Others get "not found". */
export default function FeedbackInboxScreen() {
  const wide = useIsWide();
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [pics, setPics] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [showDone, setShowDone] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [formula, setFormula] = useState<string | null>(null);
  const [sheetMessage, setSheetMessage] = useState<string | null>(null);
  const { refresh: refreshCount } = useFeedbackInboxCount();

  const load = useCallback(async () => {
    try {
      const rows = await loadAllFeedback();
      setReports(rows);
      setPics(await feedbackPictureUrls(rows.map((r) => r.picturePath).filter((p): p is string => !!p)));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    checkIsAdmin().then((ok) => {
      setAdmin(ok);
      if (ok) load();
    });
  }, [load]);

  const pool = useMemo(() => (showDone ? reports : reports.filter((r) => !r.doneAt)), [reports, showDone]);
  const shown = pool.filter((r) => filter === 'all' || r.kind === filter);
  const doneCount = reports.filter((r) => r.doneAt).length;

  const toggleDone = async (r: FeedbackReport) => {
    const done = !r.doneAt;
    setReports((all) => all.map((x) => (x.id === r.id ? { ...x, doneAt: done ? new Date().toISOString() : null } : x)));
    try {
      await setFeedbackDone(r.id, done);
      refreshCount();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      load();
    }
  };

  const openSheet = async (renew = false) => {
    setMenuOpen(false);
    setSheetMessage(null);
    try {
      setFormula(await sheetFormula(renew));
      if (renew) setSheetMessage('New link made. The old one no longer works, so update your sheet.');
    } catch (e) {
      setSheetMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const copyFormula = async () => {
    if (!formula) return;
    try {
      await navigator.clipboard.writeText(formula);
      setSheetMessage('Copied');
    } catch {
      setSheetMessage('Couldn’t copy. Select the text and copy it yourself.');
    }
  };

  if (admin === null) {
    return (
      <Page>
        <Text style={styles.muted}>Loading…</Text>
      </Page>
    );
  }
  if (!admin) {
    return (
      <Page>
        <Text role="heading" aria-level={1} style={styles.h1}>
          Page not found
        </Text>
        <Button label="Back to recipes" href="/" />
      </Page>
    );
  }

  return (
    <Page maxWidth={1000} gap={18}>
      <View style={styles.headerRow}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text role="heading" aria-level={1} style={[styles.h1, !wide && { fontSize: 26 }]}>
            Feedback inbox
          </Text>
          <Text style={styles.muted}>Only you can see this page. Testers only see what they sent.</Text>
        </View>
        {Platform.OS === 'web' && (
          <View style={{ zIndex: 10 }}>
            <Button label="Export" icon="down" onPress={() => setMenuOpen((o) => !o)} />
            {menuOpen && (
              <View role="menu" style={styles.menu}>
                <MenuItem
                  title="Download spreadsheet (.xlsx)"
                  body="Opens in Excel, Numbers or Google Sheets. Uses the filter you have on now. No pictures."
                  onPress={() => {
                    setMenuOpen(false);
                    downloadFeedbackSpreadsheet(shown).catch((e) => setError(String(e)));
                  }}
                />
                <MenuItem
                  title="Live Google Sheet"
                  body="A sheet that adds new feedback by itself, about once an hour. No pictures."
                  onPress={() => openSheet(false)}
                />
              </View>
            )}
          </View>
        )}
      </View>

      {formula && (
        <View style={styles.sheetCard}>
          <View style={styles.rowBetween}>
            <Text role="heading" aria-level={2} style={styles.h2}>
              Connect a live Google Sheet
            </Text>
            <HoverButton label="Close" onPress={() => setFormula(null)} style={() => styles.iconBtn}>
              <Icon name="close" size={18} color={colors.text} />
            </HoverButton>
          </View>
          <Text style={styles.body}>
            1. Make a new Google Sheet.{'\n'}2. Paste this into cell A1. Google refreshes it about once an hour.
          </Text>
          <View style={styles.formulaRow}>
            <Text selectable style={styles.formula} numberOfLines={1}>
              {formula}
            </Text>
            <Button label="Copy" primary onPress={copyFormula} />
          </View>
          <View style={styles.warn}>
            <Text style={styles.warnText}>
              The link has a secret key in it, so keep the sheet private. Anyone who has the link can read the
              feedback.{' '}
              <Text style={styles.warnLink} onPress={() => openSheet(true)}>
                Make a new key
              </Text>{' '}
              to turn the old link off.
            </Text>
          </View>
          {sheetMessage ? <Text style={styles.small}>{sheetMessage}</Text> : null}
        </View>
      )}

      <View role="group" aria-label="Filter by type" style={styles.chips}>
        {FILTERS.map(([id, label]) => {
          const on = filter === id;
          const n = pool.filter((r) => id === 'all' || r.kind === id).length;
          return <Chip key={id} on={on} label={`${label} ${n}`} onPress={() => setFilter(id)} />;
        })}
        <View style={{ flexGrow: 1 }} />
        <Chip on={showDone} label={`Show done (${doneCount})`} onPress={() => setShowDone((s) => !s)} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={{ gap: 12 }}>
        {shown.map((r) => (
          <View key={r.id} style={[styles.report, r.doneAt && styles.reportDone]}>
            <View style={{ flex: 1, minWidth: 240, gap: 8 }}>
              <View style={styles.inline}>
                <View style={[styles.tag, { backgroundColor: TAG[r.kind].bg }]}>
                  <Text style={[styles.tagText, { color: TAG[r.kind].fg }]}>{KIND_LABEL[r.kind]}</Text>
                </View>
                <Text style={styles.small}>{formatWhen(r.createdAt)}</Text>
              </View>
              <Text style={styles.message}>{r.message}</Text>
              <View style={styles.meta}>
                <Text style={styles.small}>
                  <Text style={styles.name}>{r.name}</Text>
                  {r.username ? ` @${r.username}` : ''}
                </Text>
                {r.page ? <Text style={styles.small}>Page: {pageLabel(r.page)}</Text> : null}
                <Text style={styles.small}>{r.device}</Text>
              </View>
            </View>
            {r.picturePath && pics[r.picturePath] ? (
              <Pressable aria-label="Open the picture" onPress={() => Linking.openURL(pics[r.picturePath!])}>
                <Image source={{ uri: pics[r.picturePath] }} style={styles.thumb} resizeMode="cover" />
              </Pressable>
            ) : null}
            <Button label={r.doneAt ? 'Done' : 'Mark done'} icon="check" selected={!!r.doneAt} onPress={() => toggleDone(r)} />
          </View>
        ))}
        {shown.length === 0 && (
          <Text style={[styles.muted, { textAlign: 'center', padding: 24 }]}>
            {reports.length === 0 ? 'No feedback yet.' : 'Nothing here. All caught up!'}
          </Text>
        )}
      </View>
    </Page>
  );
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <HoverButton
      onPress={onPress}
      style={({ hovered }) => [styles.chip, on ? styles.chipOn : hovered && { backgroundColor: colors.hover }]}
    >
      <Text style={[styles.chipText, on && { color: colors.bg }]}>{label}</Text>
    </HoverButton>
  );
}

function MenuItem({ title, body, onPress }: { title: string; body: string; onPress: () => void }) {
  return (
    <HoverButton onPress={onPress} style={({ hovered }) => [styles.menuItem, hovered && { backgroundColor: colors.hover }]}>
      <View style={{ gap: 2, flex: 1 }}>
        <Text style={styles.menuTitle}>{title}</Text>
        <Text style={styles.small}>{body}</Text>
      </View>
    </HoverButton>
  );
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 18, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  name: { fontFamily: fonts.semibold, color: colors.textSoft },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },
  inline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, zIndex: 10 },

  menu: {
    position: 'absolute',
    right: 0,
    top: 48,
    width: 340,
    padding: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    boxShadow: '0 12px 32px rgba(31,38,32,0.14)',
  },
  menuItem: { paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, flexDirection: 'row' },
  menuTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },

  sheetCard: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 20,
    paddingHorizontal: 22,
    gap: 12,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  formulaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  formula: {
    flexGrow: 1,
    flexBasis: 380,
    minWidth: 0,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    fontFamily: Platform.select({ web: 'ui-monospace, Menlo, monospace', default: undefined }),
    fontSize: 13,
    color: colors.text,
  },
  warn: { padding: 12, borderRadius: 10, backgroundColor: colors.tagBg },
  warnText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.tagText },
  warnLink: { fontFamily: fonts.semibold, textDecorationLine: 'underline' },

  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },

  report: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  reportDone: { backgroundColor: colors.bg, opacity: 0.7 },
  tag: { height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center' },
  tagText: { fontFamily: fonts.bold, fontSize: 12 },
  message: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: colors.text },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  thumb: { width: 120, height: 80, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.placeholder },
});
