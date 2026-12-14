import { useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { HoverButton } from '@/components/HoverButton';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Page, useIsWide } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { countMyFeedback, pageLabel, pickFeedbackPicture, submitFeedback, type FeedbackKind, type FeedbackPicture } from '@/lib/feedback';
import { colors, fonts } from '@/theme';

const KINDS: {
  id: FeedbackKind;
  label: string;
  help: string;
  icon: IconName;
  textLabel: string;
  placeholder: string;
  sentLabel: string;
}[] = [
  {
    id: 'bug',
    label: 'Bug or problem',
    help: 'Something broke, looks wrong, or didn’t do what you expected.',
    icon: 'bug',
    textLabel: 'What happened?',
    placeholder: 'What were you doing, what did you expect, and what happened instead?',
    sentLabel: 'bug report',
  },
  {
    id: 'feature',
    label: 'Existing feature',
    help: 'Thoughts on something already in the app: confusing, clunky, or great.',
    icon: 'sliders',
    textLabel: 'Which feature, and what do you think?',
    placeholder: 'e.g. Smart books: it wasn’t clear how to change the filter after saving.',
    sentLabel: 'feedback',
  },
  {
    id: 'idea',
    label: 'Feature idea',
    help: 'Something you wish the app could do.',
    icon: 'bulb',
    textLabel: 'What would you like the app to do?',
    placeholder: 'Describe the idea and how you’d use it.',
    sentLabel: 'idea',
  },
];

function formatSize(bytes?: number) {
  if (!bytes) return '';
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function FeedbackScreen() {
  const wide = useIsWide();
  const { user } = useAuth();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromPath = typeof from === 'string' && from.startsWith('/') && from !== '/feedback' ? from : undefined;
  const fromLabel = pageLabel(fromPath);
  const backHref = (fromPath ?? '/') as Href;

  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [picture, setPicture] = useState<FeedbackPicture | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const cur = KINDS.find((k) => k.id === kind)!;
  const [sentCount, setSentCount] = useState(0);
  useEffect(() => {
    if (user) countMyFeedback(user.id).then(setSentCount);
  }, [user, sent]);

  const choosePicture = async () => {
    setError(null);
    const p = await pickFeedbackPicture();
    if (p) setPicture(p);
  };

  const send = async () => {
    if (!user) return;
    if (!message.trim()) {
      setError('Write a few words first.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await submitFeedback({ userId: user.id, kind, message, page: fromPath, picture });
      setSent(cur.sentLabel);
      setMessage('');
      setPicture(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <Page maxWidth={760}>
      <View style={styles.headerRow}>
        <View style={{ gap: 4, flexShrink: 1, flexBasis: 420, flexGrow: 1 }}>
          <Text role="heading" aria-level={1} style={[styles.h1, !wide && { fontSize: 26 }]}>
            Send feedback
          </Text>
          <Text style={styles.muted}>
            Thanks for testing Happy Recipes! Tell us what broke, what felt off, or what you wish it did.
          </Text>
        </View>
        {sentCount > 0 && <Button label={`Feedback you’ve sent (${sentCount})`} icon="list" href="/my-feedback" />}
      </View>

      {sent ? (
        <View style={[styles.card, styles.sentCard]}>
          <View style={styles.sentIcon}>
            <Icon name="check" size={28} color={colors.primaryDark} />
          </View>
          <Text role="heading" aria-level={2} style={styles.h2}>
            Thanks, we got it!
          </Text>
          <Text style={[styles.body, { textAlign: 'center', maxWidth: 420 }]}>
            Your {sent} was sent. Every note helps make the app better before more people use it.
          </Text>
          <View style={styles.buttonRow}>
            <Button label="Send more feedback" onPress={() => setSent(null)} />
            <Button label="Back to where I was" primary href={backHref} />
          </View>
        </View>
      ) : (
        <View style={[styles.card, !wide && { padding: 18 }]}>
          <View style={{ gap: 10 }}>
            <Text style={styles.label} nativeID="fb-kind-label">
              What is this about?
            </Text>
            <View role="radiogroup" aria-labelledby="fb-kind-label" style={styles.kinds}>
              {KINDS.map((k) => {
                const on = k.id === kind;
                return (
                  <KindOption key={k.id} on={on} onPress={() => setKind(k.id)}>
                    <View style={styles.kindTop}>
                      <View style={[styles.kindIcon, on && { backgroundColor: colors.primary }]}>
                        <Icon name={k.icon} size={18} color={on ? colors.bg : colors.textSoft} />
                      </View>
                      <Text style={styles.kindLabel}>{k.label}</Text>
                    </View>
                    <Text style={styles.kindHelp}>{k.help}</Text>
                  </KindOption>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.label}>{cur.textLabel}</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              multiline
              maxLength={5000}
              aria-label={cur.textLabel}
              placeholder={cur.placeholder}
              placeholderTextColor={colors.textMuted}
              style={styles.textarea}
            />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.label}>
              Picture <Text style={{ fontFamily: fonts.medium, color: colors.textMuted }}>(optional)</Text>
            </Text>
            {picture ? (
              <View style={styles.pictureRow}>
                <Image source={{ uri: picture.previewUrl }} style={styles.thumb} resizeMode="cover" />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={styles.fileName} numberOfLines={1}>
                    {picture.name}
                  </Text>
                  <Text style={styles.small}>
                    {[formatSize(picture.size), 'only one picture per report'].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Button label="Remove" dangerSoft small onPress={() => setPicture(null)} />
              </View>
            ) : (
              <HoverButton
                onPress={choosePicture}
                label="Add a screenshot or photo"
                style={({ hovered }) => [styles.drop, hovered && { backgroundColor: colors.hover }]}
              >
                <View style={styles.dropIcon}>
                  <Icon name="image" size={22} color={colors.primaryDark} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.dropTitle}>Add a screenshot or photo</Text>
                  <Text style={styles.small}>Click to choose one picture. PNG or JPG, up to 5 MB.</Text>
                </View>
              </HoverButton>
            )}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.footer}>
            {fromLabel ? (
              <Text style={[styles.small, { flexShrink: 1 }]}>
                We’ll include the page you came from: <Text style={styles.fromLabel}>{fromLabel}</Text>
              </Text>
            ) : (
              <View />
            )}
            <View style={styles.buttonRow}>
              <Button label="Cancel" href={backHref} />
              <Button label={sending ? 'Sending…' : 'Send feedback'} icon="send" primary onPress={send} disabled={sending} />
            </View>
          </View>
        </View>
      )}
    </Page>
  );
}

/** One choice in the "What is this about?" radio group. */
function KindOption({ on, onPress, children }: { on: boolean; onPress: () => void; children: ReactNode }) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      role="radio"
      aria-checked={on}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={[styles.kind, on ? styles.kindOn : hovered && { backgroundColor: colors.hover }]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  h2: { fontFamily: fonts.headingBold, fontSize: 22, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },

  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 24,
    gap: 24,
  },
  sentCard: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  sentIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },

  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kind: {
    flexGrow: 1,
    flexBasis: 190,
    minHeight: 44,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    gap: 6,
  },
  kindOn: { borderWidth: 2, padding: 15, borderColor: colors.primary, backgroundColor: colors.primaryTint },
  kindTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kindIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: colors.hover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindLabel: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  kindHelp: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textSoft },

  textarea: {
    minHeight: 160,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
  },

  drop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: 12,
    backgroundColor: colors.bg,
  },
  dropIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  pictureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
  },
  thumb: { width: 96, height: 64, borderRadius: 8, backgroundColor: colors.placeholder },
  fileName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },

  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  fromLabel: { fontFamily: fonts.semibold, color: colors.textSoft },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
