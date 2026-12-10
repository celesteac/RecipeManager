import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';

import { useFriendList, type Person } from '@/lib/friends';
import { supabase } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/**
 * A one-line text field where typing @ offers your friends.
 * The value is the editing form ("@jamie and Grandma"); convert with
 * toEditable()/toStored() from lib/mentions when loading and saving.
 * On web, @usernames that belong to someone are tinted in place.
 */
export function MentionInput({
  value,
  onChange,
  placeholder,
  labelledBy,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  labelledBy?: string;
  /** Accessible name, when there's no visible label to point at. */
  label?: string;
}) {
  const { friends } = useFriendList();
  const inputRef = useRef<TextInputInstance>(null);
  const [caret, setCaret] = useState(value.length);
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>();
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const [height, setHeight] = useState(42);
  const known = useKnownUsernames(value, friends);

  // The "@que" being typed right before the caret, if any.
  const query = useMemo(() => {
    const m = value.slice(0, caret).match(/(?:^|[^\w@])@([a-z0-9_]*)$/i);
    return m ? { text: m[1].toLowerCase(), start: caret - m[1].length - 1 } : null;
  }, [value, caret]);

  const matches = useMemo(() => {
    if (!query) return [];
    const q = query.text;
    return friends
      .filter((f) => !q || (f.username ?? '').toLowerCase().includes(q) || (f.displayName ?? '').toLowerCase().includes(q))
      .sort((a, b) => Number(!(a.username ?? '').startsWith(q)) - Number(!(b.username ?? '').startsWith(q)))
      .slice(0, 6);
  }, [query, friends]);

  const open = focused && !dismissed && matches.length > 0;
  useEffect(() => setActive(0), [query?.text]);
  useEffect(() => setDismissed(false), [query?.start]);

  const pick = (p: Person) => {
    if (!query || !p.username) return;
    const insert = `@${p.username} `;
    const after = value.slice(caret).replace(/^[a-z0-9_]*/i, '').replace(/^ /, '');
    const next = value.slice(0, query.start) + insert + after;
    const pos = query.start + insert.length;
    onChange(next);
    setCaret(pos);
    setForced({ start: pos, end: pos });
    inputRef.current?.focus();
  };

  // Arrow keys, Enter/Tab and Escape while the list is open (web). Registered in the
  // capture phase on window so it runs before the form's own Escape/shortcut handler.
  const state = useRef({ open, matches, active, pick });
  state.current = { open, matches, active, pick };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      const s = state.current;
      if (!s.open || document.activeElement !== (inputRef.current as unknown as Element)) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + s.matches.length) % s.matches.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        s.pick(s.matches[s.active]);
      } else if (e.key === 'Escape') {
        setDismissed(true);
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const tint = Platform.OS === 'web';

  return (
    <View style={{ zIndex: open ? 20 : undefined }}>
      <View>
        {tint ? (
          <Text aria-hidden style={[styles.input, styles.mirror, { minHeight: height }]}>
            {highlight(value, known)}
            {' '}
          </Text>
        ) : null}
        <TextInput
          ref={inputRef}
          aria-labelledby={labelledBy}
          aria-label={label}
          value={value}
          multiline={tint}
          submitBehavior="blurAndSubmit"
          onChangeText={(v) => {
            setForced(undefined);
            onChange(v.replace(/\n/g, ' '));
          }}
          onSelectionChange={(e) => {
            setForced(undefined);
            setCaret(e.nativeEvent.selection.end);
          }}
          selection={forced}
          onContentSizeChange={(e) => setHeight(Math.max(42, Math.ceil(e.nativeEvent.contentSize.height)))}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="sentences"
          autoCorrect={false}
          selectionColor={colors.primary}
          style={[
            styles.input,
            focused && styles.inputFocus,
            tint && { height, zIndex: 1, color: 'transparent', backgroundColor: 'transparent', ...({ caretColor: colors.text } as object) },
          ]}
        />
      </View>
      {open ? (
        <View style={styles.menu} aria-label="Friends to mention">
          <Text style={styles.menuHead}>YOUR FRIENDS</Text>
          {matches.map((f, i) => (
            <Pressable
              key={f.id}
              role="option"
              aria-selected={i === active}
              onHoverIn={() => setActive(i)}
              onPress={() => pick(f)}
              style={[styles.item, i === active && styles.itemActive]}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{(f.displayName || f.username || '?')[0].toUpperCase()}</Text>
              </View>
              <View style={{ flexShrink: 1 }}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {f.displayName || `@${f.username}`}
                </Text>
                <Text style={styles.itemHandle}>@{f.username}</Text>
              </View>
            </Pressable>
          ))}
          {Platform.OS === 'web' ? <Text style={styles.menuFoot}>↑↓ to move · Enter to pick · Esc to keep typing</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Usernames in the text that belong to someone (friends, plus a lookup for anyone else). */
function useKnownUsernames(value: string, friends: Person[]) {
  const [found, setFound] = useState<Set<string>>(new Set());
  const asked = useRef(new Set<string>());
  const friendNames = useMemo(() => new Set(friends.map((f) => (f.username ?? '').toLowerCase())), [friends]);
  useEffect(() => {
    const names = [...value.matchAll(/(?<![\w@])@([a-z0-9_]{3,30})\b/gi)].map((m) => m[1].toLowerCase());
    const unknown = names.filter((n) => !friendNames.has(n) && !asked.current.has(n));
    if (!unknown.length) return;
    const t = setTimeout(async () => {
      unknown.forEach((n) => asked.current.add(n));
      const { data } = await supabase.from('profiles').select('username').in('username', unknown);
      if (data?.length) setFound((prev) => new Set([...prev, ...data.map((d) => d.username as string)]));
    }, 300);
    return () => clearTimeout(t);
  }, [value, friendNames]);
  return useMemo(() => new Set([...friendNames, ...found]), [friendNames, found]);
}

function highlight(value: string, known: Set<string>) {
  const parts = value.split(/((?<![\w@])@[a-z0-9_]{3,30}\b)/gi);
  return parts.map((p, i) =>
    i % 2 === 1 && known.has(p.slice(1).toLowerCase()) ? (
      <Text key={i} style={styles.mention}>
        {p}
      </Text>
    ) : (
      <Text key={i}>{p}</Text>
    ),
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 20,
  },
  inputFocus: { borderColor: colors.primary },
  mirror: { position: 'absolute', top: 0, left: 0, right: 0, borderColor: 'transparent', pointerEvents: 'none', ...({ whiteSpace: 'pre-wrap', wordBreak: 'break-word' } as object) },
  mention: { backgroundColor: colors.primaryTint, color: colors.primaryDark, borderRadius: 4 },
  menu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: 6,
    width: 320,
    maxWidth: '100%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#1F2620',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  menuHead: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.6, color: colors.textMuted, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8 },
  itemActive: { backgroundColor: colors.hover },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.sage, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, color: '#fff', fontSize: 14 },
  itemName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  itemHandle: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  menuFoot: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
});
