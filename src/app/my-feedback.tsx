import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Button, Page, useIsWide } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  feedbackPictureUrls,
  formatWhen,
  KIND_LABEL,
  loadMyFeedback,
  pageLabel,
  type FeedbackKind,
  type FeedbackReport,
} from '@/lib/feedback';
import { colors, fonts } from '@/theme';

const TAG: Record<FeedbackKind, { bg: string; fg: string }> = {
  bug: { bg: colors.dangerTint, fg: colors.dangerDark },
  feature: { bg: colors.tagBg, fg: colors.tagText },
  idea: { bg: colors.primaryTint, fg: colors.primaryDark },
};

/** The feedback you sent, with Received or Done. Anyone signed in can open it. */
export default function MyFeedbackScreen() {
  const wide = useIsWide();
  const { user } = useAuth();
  const [reports, setReports] = useState<FeedbackReport[] | null>(null);
  const [pics, setPics] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadMyFeedback(user.id)
      .then(async (rows) => {
        setReports(rows);
        setPics(await feedbackPictureUrls(rows.map((r) => r.picturePath).filter((p): p is string => !!p)));
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [user]);

  return (
    <Page maxWidth={760} gap={18}>
      <Link href={{ pathname: '/feedback', params: { from: '/my-feedback' } }} style={styles.back}>
        ‹ Send feedback
      </Link>
      <View style={{ gap: 4 }}>
        <Text role="heading" aria-level={1} style={[styles.h1, !wide && { fontSize: 26 }]}>
          Feedback you’ve sent
        </Text>
        <Text style={styles.muted}>Only you can see these. “Done” means it’s been looked at or fixed.</Text>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {reports === null && !error ? <Text style={styles.muted}>Loading…</Text> : null}
      {reports?.length === 0 && (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Text style={styles.muted}>You haven’t sent any feedback yet.</Text>
          <Button label="Send feedback" icon="megaphone" primary href={{ pathname: '/feedback', params: { from: '/my-feedback' } }} />
        </View>
      )}

      <View style={{ gap: 12 }}>
        {reports?.map((r) => (
          <View key={r.id} style={styles.report}>
            <View style={{ flex: 1, minWidth: 240, gap: 8 }}>
              <View style={styles.inline}>
                <View style={[styles.tag, { backgroundColor: TAG[r.kind].bg }]}>
                  <Text style={[styles.tagText, { color: TAG[r.kind].fg }]}>{KIND_LABEL[r.kind]}</Text>
                </View>
                <Text style={styles.small}>{formatWhen(r.createdAt)}</Text>
              </View>
              <Text style={styles.message}>{r.message}</Text>
              {r.page ? <Text style={styles.small}>Page: {pageLabel(r.page)}</Text> : null}
            </View>
            {r.picturePath && pics[r.picturePath] ? (
              <Pressable aria-label="Open the picture" onPress={() => Linking.openURL(pics[r.picturePath!])}>
                <Image source={{ uri: pics[r.picturePath] }} style={styles.thumb} resizeMode="cover" />
              </Pressable>
            ) : null}
            {r.doneAt ? (
              <View style={[styles.status, { backgroundColor: colors.primaryTint }]}>
                <Icon name="check" size={14} color={colors.primaryDark} />
                <Text style={[styles.statusText, { color: colors.primaryDark }]}>Done</Text>
              </View>
            ) : (
              <View style={[styles.status, { backgroundColor: colors.hover }]}>
                <Text style={styles.statusText}>Received</Text>
              </View>
            )}
          </View>
        ))}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  back: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary, alignSelf: 'flex-start' },
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textMuted },
  small: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },
  inline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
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
  tag: { height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center' },
  tagText: { fontFamily: fonts.bold, fontSize: 12 },
  message: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: colors.text },
  thumb: { width: 96, height: 64, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.placeholder },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 12, borderRadius: 14 },
  statusText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },
});
