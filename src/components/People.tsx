import { type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  type Relationship,
  removeFriend,
  respondToFriendRequest,
  sendFriendRequest,
} from '@/lib/friends';
import { colors, fonts } from '@/theme';
import { HoverButton } from './HoverButton';
import { HoverLink } from './HoverLink';
import { Icon } from './Icon';
import { Button } from './ui';

/** Round avatar with the person's first letter (photos come later). */
export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <View
      aria-hidden
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.4) }]}>
        {name.replace(/^@/, '')[0]?.toUpperCase() ?? '?'}
      </Text>
    </View>
  );
}

/** Avatar, name and a grey second line, linking to the person's profile. */
export function PersonLink({
  id,
  name,
  sub,
  avatarSize = 44,
}: {
  id: string;
  name: string;
  sub?: string;
  avatarSize?: number;
}) {
  return (
    <HoverLink
      href={`/user/${id}` as Href}
      style={({ hovered }) => [styles.personLink, hovered && { opacity: 0.85 }]}
    >
      <Avatar name={name} size={avatarSize} />
      <View style={{ flexShrink: 1, gap: 1 }}>
        <Text style={styles.personName} numberOfLines={1}>
          {name}
        </Text>
        {sub ? (
          <Text style={styles.personSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
    </HoverLink>
  );
}

/** One row in a list: person on the left, buttons on the right. */
export function PersonRow({ children, person }: { person: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.row} testID="person-row">
      <View style={{ flexShrink: 1, flexGrow: 1, flexBasis: 150, minWidth: 0 }}>{person}</View>
      {children ? <View style={styles.rowActions}>{children}</View> : null}
    </View>
  );
}

/** The "✓ Friends" badge. */
export function FriendsBadge() {
  return (
    <View style={styles.badge}>
      <Icon name="check" size={14} color={colors.primary} />
      <Text style={styles.badgeText}>Friends</Text>
    </View>
  );
}

/**
 * The buttons for where you stand with someone:
 * none → Add friend · outgoing → Request sent + Cancel ·
 * incoming → Accept / Decline · friend → ✓ Friends badge.
 * Calls onChange with the new relationship after each action.
 */
export function RelationshipActions({
  userId,
  relationship,
  onChange,
  onError,
  small,
  onProfile,
}: {
  userId: string;
  relationship: Relationship;
  onChange: (next: Relationship) => void;
  onError?: (message: string) => void;
  small?: boolean;
  /** Profile header: "Friend request sent" and a light red Cancel. */
  onProfile?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<Relationship | void>, fallback: Relationship) => {
    setBusy(true);
    try {
      const next = await action();
      onChange(next ?? fallback);
    } catch (e) {
      onError?.((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (relationship === 'friend') return <FriendsBadge />;
  if (relationship === 'outgoing') {
    return (
      <View style={styles.inline}>
        <Text style={styles.pending}>{onProfile ? 'Friend request sent' : 'Request sent'}</Text>
        <Button
          label="Cancel"
          small={small}
          dangerSoft={onProfile}
          disabled={busy}
          onPress={() => run(() => removeFriend(userId), 'none')}
        />
      </View>
    );
  }
  if (relationship === 'incoming') {
    return (
      <View style={styles.inline}>
        <Button
          label="Accept"
          icon="check"
          primary
          small={small}
          disabled={busy}
          onPress={() => run(() => respondToFriendRequest(userId, true), 'friend')}
        />
        <Button
          label="Decline"
          small={small}
          disabled={busy}
          onPress={() => run(() => respondToFriendRequest(userId, false), 'none')}
        />
      </View>
    );
  }
  return (
    <Button
      label="Add friend"
      icon="plus"
      primary
      small={small}
      disabled={busy}
      onPress={() => run(() => sendFriendRequest(userId), 'outgoing')}
    />
  );
}

/** A small pop-up menu under a trigger. Items are plain buttons. */
export function Menu({
  open,
  items,
  align = 'right',
}: {
  open: boolean;
  items: { label: string; danger?: boolean; onPress: () => void }[];
  align?: 'left' | 'right';
}) {
  if (!open) return null;
  return (
    <View role="menu" style={[styles.menu, align === 'right' ? { right: 0 } : { left: 0 }]}>
      {items.map((it) => (
        <HoverButton
          key={it.label}
          onPress={it.onPress}
          style={({ hovered }) => [styles.menuItem, hovered && { backgroundColor: colors.hover }]}
        >
          <Text role="menuitem" style={[styles.menuText, it.danger && { color: colors.danger }]}>
            {it.label}
          </Text>
        </HoverButton>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, color: colors.primary },

  personLink: { flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  personName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  personSub: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },

  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pending: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: colors.primaryTint,
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },

  menu: {
    position: 'absolute',
    top: '100%',
    marginTop: 4,
    minWidth: 170,
    paddingVertical: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    zIndex: 20,
  },
  menuItem: { paddingVertical: 10, paddingHorizontal: 14 },
  menuText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
});
