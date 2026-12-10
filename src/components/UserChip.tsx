import type { Href } from 'expo-router';
import { Fragment } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { useAuth } from '@/lib/auth';
import { nameOf, parseMentions, useMentionProfiles, type MentionProfile } from '@/lib/mentions';
import { colors, fonts } from '@/theme';
import { HoverLink } from './HoverLink';

/** A person's name as a small colored oval that opens their profile. */
export function UserChip({ person, id, size = 15 }: { person: MentionProfile | undefined; id: string; size?: number }) {
  const { user } = useAuth();
  const name = nameOf(person);
  const href = (id === user?.id ? '/profile' : `/user/${id}`) as Href;
  return (
    <HoverLink
      href={href}
      aria-label={`${name}'s profile`}
      style={({ hovered }) => [styles.chip, hovered && styles.chipHover]}
    >
      {({ hovered }) => (
        <>
          <View style={[styles.avatar, { width: size + 5, height: size + 5 }]}>
            <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.7) }]}>{name.replace('@', '')[0]?.toUpperCase()}</Text>
          </View>
          <Text style={[styles.name, { fontSize: size }, hovered && styles.nameHover]} numberOfLines={1}>
            {name}
          </Text>
        </>
      )}
    </HoverLink>
  );
}

/**
 * Text with @[id] mentions shown as chips. Lays out as a wrapping row, so
 * put it where a View can go (not inside another <Text>).
 */
export function MentionText({
  text,
  style,
  prefix,
  size = 15,
}: {
  text: string | null | undefined;
  style?: StyleProp<TextStyle>;
  /** Plain text before the first segment, e.g. "From the kitchen of". */
  prefix?: string;
  size?: number;
}) {
  const people = useMentionProfiles([text]);
  const segments = parseMentions(text);
  return (
    <View style={styles.row}>
      {prefix ? <Text style={style}>{prefix} </Text> : null}
      {segments.map((s, i) =>
        s.kind === 'mention' ? (
          <UserChip key={i} id={s.id} person={people[s.id]} size={size} />
        ) : (
          <Fragment key={i}>
            {/* One Text per word so long text wraps between words. */}
            {s.text.split(/(?<=\s)/).map((w, j) => (
              <Text key={j} style={style}>
                {w}
              </Text>
            ))}
          </Fragment>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primaryTint,
    borderColor: '#CFDAC2',
    borderWidth: 1,
    borderRadius: 999,
    paddingLeft: 2,
    paddingRight: 9,
    paddingVertical: 1,
    marginHorizontal: 2,
    maxWidth: 220,
  },
  chipHover: { backgroundColor: '#D3DFC6' },
  avatar: { borderRadius: 999, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, color: colors.bg },
  name: { fontFamily: fonts.semibold, color: colors.primaryDark, flexShrink: 1 },
  nameHover: { textDecorationLine: 'underline' },
});
