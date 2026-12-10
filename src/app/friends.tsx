import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { Grid } from '@/components/RecipeCards';
import { HoverButton } from '@/components/HoverButton';
import { Icon } from '@/components/Icon';
import { Menu, PersonLink, PersonRow, RelationshipActions } from '@/components/People';
import { Button, Page, Section } from '@/components/ui';
import {
  type FriendRow,
  type Person,
  personName,
  removeFriend,
  searchUsers,
  useFriendList,
} from '@/lib/friends';
import { colors, fonts } from '@/theme';

/** Friends: find people, your friends, and requests both ways. */
export default function FriendsScreen() {
  const { width } = useWindowDimensions();
  const twoColumns = width >= 1180;
  const phone = width < 600;
  const { friends, incoming, outgoing, loading, error, reload } = useFriendList();
  const [message, setMessage] = useState<string | null>(null);

  const find = <FindPeople onChanged={reload} onError={setMessage} />;
  const yours = <YourFriends friends={friends} loading={loading} phone={phone} onChanged={reload} onError={setMessage} />;
  const side = (
    <>
      <Section>
        <View style={styles.headingRow}>
          <Text role="heading" aria-level={2} style={styles.h2}>
            Friend requests
          </Text>
          {incoming.length > 0 && <CountBadge n={incoming.length} />}
        </View>
        {incoming.length === 0 ? (
          <Text style={styles.muted}>No requests right now.</Text>
        ) : (
          incoming.map((p) => (
            <PersonRow key={p.id} person={<PersonLink id={p.id} name={personName(p)} sub={handle(p)} />}>
              <RelationshipActions userId={p.id} relationship="incoming" small onChange={reload} onError={setMessage} />
            </PersonRow>
          ))
        )}
      </Section>
      <Section>
        <Text role="heading" aria-level={2} style={styles.h2}>
          Sent requests
        </Text>
        {outgoing.length === 0 ? (
          <Text style={styles.muted}>You have no requests waiting.</Text>
        ) : (
          outgoing.map((p) => (
            <PersonRow
              key={p.id}
              person={<PersonLink id={p.id} name={personName(p)} sub={[handle(p), `sent ${ago(p.since)}`].filter(Boolean).join(' · ')} />}
            >
              <Button
                label="Cancel"
                small
                onPress={async () => {
                  try {
                    await removeFriend(p.id);
                    reload();
                  } catch (e) {
                    setMessage((e as Error).message);
                  }
                }}
              />
            </PersonRow>
          ))
        )}
      </Section>
      <Section title="Removing a friend">
        <Text style={styles.body}>
          Use the ⋯ menu on a friend to remove them. Recipes you already copied from each other stay in your books.
        </Text>
      </Section>
    </>
  );

  return (
    <Page maxWidth={1240} gap={20}>
      <View style={{ gap: 4 }}>
        <Text role="heading" aria-level={1} style={styles.h1}>
          Friends
        </Text>
        <Text style={styles.muted}>Friends can see recipes you share with Friends and copy them to their own book.</Text>
      </View>
      {error || message ? <Text style={styles.error}>{message ?? error}</Text> : null}

      {twoColumns ? (
        <View style={styles.columns}>
          <View style={styles.main}>
            {find}
            {yours}
          </View>
          <View style={styles.side}>{side}</View>
        </View>
      ) : (
        <View style={{ gap: 20 }}>
          {find}
          {incoming.length > 0 && side}
          {yours}
          {incoming.length === 0 && side}
        </View>
      )}
    </Page>
  );
}

function FindPeople({ onChanged, onError }: { onChanged: () => void; onError: (m: string) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);

  // Search a moment after typing stops.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    let live = true;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const found = await searchUsers(q);
        if (live) setResults(found);
      } catch (e) {
        if (live) onError((e as Error).message);
      } finally {
        if (live) setSearching(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const update = (id: string, relationship: Person['relationship']) => {
    setResults((rs) => rs.map((r) => (r.id === id ? { ...r, relationship } : r)));
    onChanged();
  };

  const q = query.trim();
  return (
    <Section>
      <Text nativeID="find-people" style={styles.label}>
        Find people
      </Text>
      <View style={styles.searchBox}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          aria-labelledby="find-people"
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name or @username"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />
        {query ? (
          <HoverButton
            label="Clear search"
            onPress={() => setQuery('')}
            style={({ hovered }) => [styles.clear, hovered && { backgroundColor: colors.hover }]}
          >
            <Icon name="close" size={16} color={colors.textMuted} />
          </HoverButton>
        ) : null}
      </View>
      {q ? (
        <Text style={styles.muted}>
          {searching
            ? 'Searching…'
            : `${results.length} ${results.length === 1 ? 'person matches' : 'people match'} “${q}”`}
        </Text>
      ) : null}
      {results.map((p) => (
        <PersonRow key={p.id} person={<PersonLink id={p.id} name={personName(p)} sub={searchSub(p)} />}>
          <RelationshipActions
            userId={p.id}
            relationship={p.relationship}
            small
            onChange={(r) => update(p.id, r)}
            onError={onError}
          />
        </PersonRow>
      ))}
    </Section>
  );
}

type Sort = 'az' | 'newest';

function YourFriends({
  friends,
  loading,
  phone,
  onChanged,
  onError,
}: {
  friends: FriendRow[];
  loading: boolean;
  phone: boolean;
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<Sort>('az');
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const list = friends.filter(
      (p) => !f || personName(p).toLowerCase().includes(f) || (p.username ?? '').toLowerCase().includes(f),
    );
    return list.sort((a, b) =>
      sort === 'az'
        ? personName(a).localeCompare(personName(b), undefined, { sensitivity: 'base' })
        : b.since.localeCompare(a.since),
    );
  }, [friends, filter, sort]);

  const remove = async (p: FriendRow) => {
    setMenuFor(null);
    try {
      await removeFriend(p.id);
      onChanged();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  return (
    <Section style={{ zIndex: 1 }}>
      <View style={styles.headingRow}>
        <Text role="heading" aria-level={2} style={styles.h2}>
          Your friends
        </Text>
        {friends.length > 0 && <CountBadge n={friends.length} />}
      </View>
      <View style={styles.toolbar}>
        <View style={[styles.searchBox, styles.friendSearch]}>
          <Icon name="search" size={16} color={colors.textMuted} />
          <TextInput
            aria-label="Search your friends"
            value={filter}
            onChangeText={setFilter}
            placeholder="Search your friends"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.searchInput, { fontSize: 14 }]}
          />
        </View>
        <View style={styles.sortRow}>
          <Text style={styles.muted}>Sort</Text>
          <View role="group" aria-label="Sort friends" style={styles.segment}>
            {(
              [
                ['az', 'A–Z'],
                ['newest', 'Newest first'],
              ] as [Sort, string][]
            ).map(([key, label]) => (
              <Pressable
                key={key}
                role="button"
                aria-pressed={sort === key}
                onPress={() => setSort(key)}
                style={[styles.segmentBtn, sort === key && styles.segmentOn]}
              >
                <Text style={[styles.segmentText, sort === key && { color: colors.bg }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      {loading && friends.length === 0 ? (
        <Text style={styles.muted}>Loading…</Text>
      ) : friends.length === 0 ? (
        <Text style={styles.muted}>No friends yet. Search for people above to send a request.</Text>
      ) : shown.length === 0 ? (
        <Text style={styles.muted}>No friends match “{filter.trim()}”.</Text>
      ) : (
        <Grid minItemWidth={phone ? 240 : 260} gap={10}>
          {shown.map((p) => (
            <View key={p.id} testID="friend-card" style={[styles.friendCard, menuFor === p.id && { zIndex: 10 }]}>
              <View style={{ flexShrink: 1, flexGrow: 1, minWidth: 0 }}>
                <PersonLink
                  id={p.id}
                  name={personName(p)}
                  sub={[handle(p), `${p.recipeCount} ${p.recipeCount === 1 ? 'recipe' : 'recipes'}`].filter(Boolean).join(' · ')}
                />
              </View>
              <View>
                <HoverButton
                  label={`More options for ${personName(p)}`}
                  onPress={() => setMenuFor(menuFor === p.id ? null : p.id)}
                  style={({ hovered }) => [styles.more, hovered && { backgroundColor: colors.hover }]}
                >
                  <Text style={styles.moreText}>⋯</Text>
                </HoverButton>
                <Menu open={menuFor === p.id} items={[{ label: 'Remove friend', danger: true, onPress: () => remove(p) }]} />
              </View>
            </View>
          ))}
        </Grid>
      )}
    </Section>
  );
}

function CountBadge({ n }: { n: number }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countText}>{n}</Text>
    </View>
  );
}

function handle(p: Pick<Person, 'username'>) {
  return p.username ? `@${p.username}` : '';
}

function searchSub(p: Person) {
  const extra =
    p.relationship === 'incoming'
      ? 'wants to be friends'
      : p.mutualFriends
        ? `${p.mutualFriends} mutual ${p.mutualFriends === 1 ? 'friend' : 'friends'}`
        : '';
  return [handle(p), extra].filter(Boolean).join(' · ');
}

/** "today", "yesterday", "3 days ago", or a date. */
function ago(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return `on ${new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 19, color: colors.text },
  label: { fontFamily: fonts.headingSemibold, fontSize: 19, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },

  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  main: { flex: 1, gap: 20, minWidth: 0 },
  side: { width: 380, gap: 20 },

  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  count: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontFamily: fonts.bold, fontSize: 12, color: colors.bg },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingLeft: 12,
    paddingRight: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    outlineStyle: 'none',
  } as object,
  clear: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },

  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  friendSearch: { flexGrow: 1, flexBasis: 220, height: 38 },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  segment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    overflow: 'hidden',
  },
  segmentBtn: { height: 34, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: colors.surface },
  segmentOn: { backgroundColor: colors.primary },
  segmentText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },

  friendCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.bg,
  },
  more: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: fonts.bold, fontSize: 18, color: colors.textMuted, lineHeight: 20 },
});
