import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';

import { HoverButton } from '@/components/HoverButton';
import { Icon } from '@/components/Icon';
import { Button, Page, SmallCaps } from '@/components/ui';
import { colors, fonts } from '@/theme';

type Message = { id: number; from: 'me' | 'ai'; text: string };

const STARTERS = ['Transcribe a photo', 'Import from a URL', 'Search my recipes', 'Cooking tips', 'Substitutions'];

// No model is connected yet: the bring-your-own-API-key setup page comes later.
// Until then the assistant answers every message with this note.
const NOT_CONNECTED =
  'AI chat isn’t connected yet. Once you add your own API key on the AI setup page, I’ll answer here and can fill in recipe drafts for you.';

/** AI chat: past chats, the conversation, and the recipe draft the AI fills in. */
export default function ChatScreen() {
  const { width } = useWindowDimensions();
  // Three columns need room; below this only the conversation shows.
  const threeColumns = width >= 1240;

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const nextId = useRef(1);
  const scroll = useRef<ScrollViewInstance>(null);

  const send = (text = input) => {
    const t = text.trim();
    if (!t) return;
    setMessages((m) => [
      ...m,
      { id: nextId.current++, from: 'me', text: t },
      { id: nextId.current++, from: 'ai', text: NOT_CONNECTED },
    ]);
    setInput('');
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  };

  return (
    <Page maxWidth={1160} gap={16}>
      <View style={styles.titleRow}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text role="heading" aria-level={1} style={styles.h1}>
            AI chat
          </Text>
          <Text style={styles.muted}>
            Not connected yet · bring your own API key ·{' '}
            <Link href="/settings" style={styles.link}>
              Set up
            </Link>
          </Text>
        </View>
        <Button label="New chat" icon="plus" onPress={() => setMessages([])} />
      </View>

      <View style={[styles.columns, threeColumns && { flexDirection: 'row', alignItems: 'stretch' }]}>
        {threeColumns && (
          <View aria-label="Past chats" style={styles.history}>
            <View style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
              <SmallCaps>Recent</SmallCaps>
            </View>
            {messages.length > 0 ? (
              <View style={styles.historyItemOn}>
                <Text style={styles.historyTextOn} numberOfLines={1}>
                  {messages[0].text}
                </Text>
              </View>
            ) : (
              <Text style={[styles.muted, { paddingHorizontal: 10, fontSize: 13 }]}>Your chats will show up here.</Text>
            )}
          </View>
        )}

        <View aria-label="Conversation" style={[styles.conversation, threeColumns && { flex: 3 }]}>
          <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={styles.messages}>
            {messages.length === 0 ? (
              <View style={styles.emptyChat}>
                <Text style={styles.emptyTitle}>Ask about your recipes</Text>
                <Text style={[styles.muted, { textAlign: 'center' }]}>
                  Transcribe a recipe card, import from a link, find something in your collection, or ask for a
                  substitution.
                </Text>
              </View>
            ) : (
              messages.map((m) => (
                <View key={m.id} style={m.from === 'me' ? styles.bubbleMe : styles.bubbleAi}>
                  <Text style={m.from === 'me' ? styles.bubbleMeText : styles.bubbleAiText}>{m.text}</Text>
                </View>
              ))
            )}
          </ScrollView>

          <View style={styles.starters}>
            {STARTERS.map((s) => (
              <HoverButton
                key={s}
                onPress={() => send(s)}
                style={({ hovered }) => [styles.starter, hovered && { backgroundColor: colors.border }]}
              >
                <Text style={styles.starterText}>{s}</Text>
              </HoverButton>
            ))}
          </View>

          <View style={styles.composer}>
            <View style={styles.inputBox}>
              <TextInput
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => send()}
                placeholder="Ask about your recipes, or paste a link…"
                placeholderTextColor={colors.textMuted}
                aria-label="Message"
                returnKeyType="send"
                style={styles.input}
              />
            </View>
            <HoverButton
              onPress={() => send()}
              disabled={!input.trim()}
              style={({ hovered }) => [
                styles.sendButton,
                hovered && { backgroundColor: colors.primaryDark },
                !input.trim() && { opacity: 0.5 },
              ]}
            >
              <View aria-label="Send">
                <Icon name="send" color={colors.bg} />
              </View>
            </HoverButton>
          </View>
        </View>

        {threeColumns && (
          <View aria-label="Recipe draft" style={styles.draft}>
            <View style={styles.draftHeader}>
              <SmallCaps>Draft from AI</SmallCaps>
              <View style={styles.pill}>
                <Text style={styles.pillText}>Empty</Text>
              </View>
            </View>
            <Text style={styles.draftTitle}>No draft yet</Text>
            <Text style={styles.muted}>
              When the AI transcribes a photo or imports a link, the recipe it reads shows up here so you can check it
              before saving.
            </Text>
            <View style={{ flex: 1 }} />
            <Button label="Write one yourself" href="/add-recipe" />
          </View>
        )}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },

  columns: { gap: 16 },
  history: { width: 200, gap: 2 },
  historyItemOn: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.primaryTint },
  historyTextOn: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },

  conversation: {
    minHeight: 560,
    backgroundColor: colors.hover,
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  messages: { flexGrow: 1, gap: 12 },
  emptyChat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24, minHeight: 300 },
  emptyTitle: { fontFamily: fonts.headingSemibold, fontSize: 20, color: colors.text },
  bubbleMe: {
    alignSelf: 'flex-end',
    maxWidth: '75%',
    backgroundColor: colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderBottomRightRadius: 4,
  },
  bubbleMeText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.bg },
  bubbleAi: {
    alignSelf: 'flex-start',
    maxWidth: '85%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderBottomLeftRadius: 4,
  },
  bubbleAiText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text },

  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  starter: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: colors.primaryTint,
    justifyContent: 'center',
  },
  starterText: { fontFamily: fonts.medium, fontSize: 12, color: colors.primaryDark },

  composer: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  inputBox: {
    flex: 1,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 22,
  },
  input: { fontFamily: fonts.regular, fontSize: 15, color: colors.text, height: '100%', outlineStyle: 'none' } as object,
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  draft: {
    flex: 2,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  draftHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  draftTitle: { fontFamily: fonts.headingBold, fontSize: 22, color: colors.text },
  pill: { height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: colors.primaryTint, justifyContent: 'center' },
  pillText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.primaryDark },
});
