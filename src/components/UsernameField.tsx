import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';

import { USERNAME_RULE, usernameAvailable } from '@/lib/mentions';
import { colors, fonts } from '@/theme';

export type UsernameStatus = 'empty' | 'invalid' | 'checking' | 'available' | 'taken' | 'unchanged';

/** Checks a username as you type: format first, then (after a short pause) whether it's free. */
export function useUsernameStatus(name: string, current?: string | null): UsernameStatus {
  const [status, setStatus] = useState<UsernameStatus>('empty');
  useEffect(() => {
    if (!name) return setStatus('empty');
    if (current && name === current) return setStatus('unchanged');
    if (!USERNAME_RULE.test(name)) return setStatus('invalid');
    setStatus('checking');
    let live = true;
    const t = setTimeout(() => {
      usernameAvailable(name)
        .then((ok) => live && setStatus(ok ? 'available' : 'taken'))
        .catch(() => live && setStatus('available')); // the database still enforces uniqueness
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [name, current]);
  return status;
}

/** "@" + a lowercase-only input, with the availability line under it. */
export function UsernameField({
  value,
  onChange,
  status,
  inputStyle,
  onSubmitEditing,
}: {
  value: string;
  onChange: (v: string) => void;
  status: UsernameStatus;
  inputStyle?: StyleProp<TextStyle>;
  onSubmitEditing?: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const message =
    status === 'available'
      ? { text: `✓ @${value} is available`, ok: true }
      : status === 'taken'
        ? { text: `@${value} is taken`, ok: false }
        : status === 'invalid'
          ? { text: '3 to 30 lowercase letters, numbers or _', ok: false }
          : status === 'checking'
            ? { text: 'Checking…', ok: null }
            : null;
  return (
    <View style={{ gap: 6 }}>
      <View style={[styles.box, inputStyle as object, focused && styles.boxFocus]}>
        <Text style={styles.at}>@</Text>
        <TextInput
          value={value}
          onChangeText={(v) => onChange(v.toLowerCase().replace(/\s/g, ''))}
          placeholder="yourname"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          maxLength={30}
          aria-label="Username"
          onSubmitEditing={onSubmitEditing}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
        />
      </View>
      {message ? (
        <Text
          role={message.ok === false ? 'alert' : undefined}
          style={[styles.msg, { color: message.ok ? colors.primary : message.ok === false ? colors.danger : colors.textMuted }]}
        >
          {message.text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingLeft: 12,
    backgroundColor: colors.bg,
  },
  // The box shows focus (the inner field's own outline would only cover part of it).
  boxFocus: { borderColor: colors.primary, borderWidth: 2, paddingLeft: 11 },
  at: { fontFamily: fonts.regular, fontSize: 15, color: colors.textMuted, marginRight: 2 },
  input: {
    flex: 1,
    alignSelf: 'stretch',
    paddingRight: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    ...({ outlineStyle: 'none' } as object),
  },
  msg: { fontFamily: fonts.semibold, fontSize: 13 },
});
