import { usePathname, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { useLibrary } from '@/lib/library';
import { useMyProfile } from '@/lib/profile';
import { useFeedbackInboxCount } from '@/lib/useAdmin';
import { colors, fonts, WIDE_BREAKPOINT } from '@/theme';
import { HoverLink } from './HoverLink';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';

/** `soon`: not built yet. Shown grayed out with a "Soon" tag, and can't be opened. */
type NavItem = { label: string; href: Href; icon: IconName; soon?: boolean };

const mainNav: NavItem[] = [
  { label: 'Recipes', href: '/', icon: 'book' },
  { label: 'AI chat', href: '/chat', icon: 'chat', soon: true },
  { label: 'Friends', href: '/friends', icon: 'friends' },
  { label: 'Profile', href: '/profile', icon: 'profile' },
  { label: 'Settings', href: '/settings', icon: 'settings' },
];

/** Pinned to the bottom of the sidebar. On phones these live on the Profile tab. */
const footerNav: NavItem[] = [
  { label: 'Send feedback', href: '/feedback', icon: 'megaphone' },
  { label: 'Support the app', href: '/support', icon: 'heart' },
];

function isActive(pathname: string, href: Href) {
  const path = typeof href === 'string' ? href : href.pathname;
  if (path === '/friends' && pathname.startsWith('/user/')) return true; // someone's profile
  if (path === '/') return pathname === '/' || pathname.startsWith('/recipes') || pathname.startsWith('/filters');
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * Wide screens (desktop web): left sidebar like the "Web" mockups.
 * Narrow screens (phones, narrow browser windows): bottom tab bar like the "Mobile" mockups.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;

  return (
    <View style={[styles.root, wide && styles.rootWide]}>
      {wide && <Sidebar />}
      <View style={styles.content}>{children}</View>
      {!wide && <BottomTabs />}
    </View>
  );
}

/** Small circle with your first initial; opens your profile. */
function ProfileCircle() {
  const { user } = useAuth();
  const { profile } = useMyProfile();
  const name = profile?.displayName || (user?.user_metadata?.display_name as string | undefined) || user?.email || '?';
  return (
    <HoverLink
      href="/profile"
      aria-label={`Your profile (${name})`}
      style={({ hovered }) => [styles.profileCircle, hovered && { backgroundColor: colors.primaryDark }]}
    >
      <Text style={styles.profileCircleText}>{name[0]?.toUpperCase()}</Text>
    </HoverLink>
  );
}

function Sidebar() {
  const pathname = usePathname();
  const inbox = useFeedbackInboxCount();
  const { books } = useLibrary();
  return (
    <View style={styles.sidebar}>
      <View style={styles.topRow}>
        <HoverLink href="/" style={() => styles.brand}>
          <Logo width={150} />
        </HoverLink>
        <ProfileCircle />
      </View>

      <HoverLink href="/add-recipe"
          style={({ hovered }) => [styles.addButton, hovered && { backgroundColor: colors.primaryDark }]}
        >
          <Icon name="plus" color={colors.surface} />
          <Text style={styles.addButtonText}>Add recipe</Text>
        </HoverLink>

      <View accessibilityRole="navigation" aria-label="Main" style={styles.navList}>
        {mainNav.map((item) => {
          const on = isActive(pathname, item.href);
          if (item.soon) {
            return (
              <View key={item.label} aria-disabled aria-label={`${item.label}, coming soon`} style={[styles.navItem, styles.soon]}>
                <Icon name={item.icon} color={colors.textMuted} />
                <Text style={[styles.navText, { color: colors.textMuted }]}>{item.label}</Text>
                <SoonTag />
              </View>
            );
          }
          return (
            <HoverLink key={item.label} href={item.href}
                style={({ hovered }) => [
                  styles.navItem,
                  hovered && !on && { backgroundColor: colors.hover },
                  on && styles.navItemOn,
                ]}
              >
                <Icon name={item.icon} color={on ? colors.primaryDark : colors.text} />
                <Text style={[styles.navText, on && styles.navTextOn]}>{item.label}</Text>
              </HoverLink>
          );
        })}
      </View>

      <View style={styles.navList}>
        <Text style={styles.sectionLabel}>Recipe books</Text>
        {books.length === 0 && <Text style={[styles.navSubText, styles.emptyBooks]}>No recipe books yet</Text>}
        {(['collection', 'smart'] as const).map((kind) => {
          const group = books.filter((b) => b.kind === kind);
          if (group.length === 0) return null;
          return (
            <View key={kind}>
              <Text style={styles.groupLabel}>{kind === 'collection' ? 'Collections' : 'Smart books'}</Text>
              {group.map((book) => {
                const href = `/book/${book.id}` as Href;
                const on = isActive(pathname, href);
                return (
                  <HoverLink key={book.id} href={href}
                      style={({ hovered }) => [
                        styles.navItem,
                        styles.navItemSub,
                        hovered && !on && { backgroundColor: colors.hover },
                        on && styles.navItemOn,
                      ]}
                    >
                      <Text style={[styles.navSubText, on && styles.navTextOn]} numberOfLines={1}>
                        {book.name}
                      </Text>
                    </HoverLink>
                );
              })}
            </View>
          );
        })}
        <HoverLink href="/new-book"
            style={({ hovered }) => [
              styles.navItem,
              styles.navItemSub,
              hovered && { backgroundColor: colors.hover },
            ]}
          >
            <Text style={[styles.navSubText, { color: colors.primary, fontFamily: fonts.semibold }]}>
              + New book
            </Text>
          </HoverLink>
      </View>

      <View style={[styles.navList, styles.bottomNav]}>
        {inbox.admin && (() => {
          const on = isActive(pathname, '/feedback-inbox');
          return (
            <HoverLink href="/feedback-inbox"
                style={({ hovered }) => [styles.navItem, hovered && !on && { backgroundColor: colors.hover }, on && styles.navItemOn]}
              >
                <Icon name="inbox" color={on ? colors.primaryDark : colors.text} />
                <Text style={[styles.navText, on && styles.navTextOn]}>Feedback inbox</Text>
                {inbox.open > 0 && (
                  <View style={styles.countBadge}>
                    <Text style={styles.countBadgeText}>{inbox.open}</Text>
                  </View>
                )}
              </HoverLink>
          );
        })()}
        {footerNav.map((item) => {
          const on = isActive(pathname, item.href);
          // Feedback remembers the page you were on, so a bug report says where it happened.
          const href: Href = item.href === '/feedback' && !on ? { pathname: '/feedback', params: { from: pathname } } : item.href;
          return (
            <HoverLink key={item.label} href={href}
                style={({ hovered }) => [
                  styles.navItem,
                  hovered && !on && { backgroundColor: colors.hover },
                  on && styles.navItemOn,
                ]}
              >
                <Icon name={item.icon} color={on ? colors.primaryDark : colors.text} />
                <Text style={[styles.navText, on && styles.navTextOn]}>{item.label}</Text>
              </HoverLink>
          );
        })}
      </View>
    </View>
  );
}

/** Small gray pill marking something that isn't built yet. */
function SoonTag() {
  return (
    <View style={styles.soonTag}>
      <Text style={styles.soonTagText}>Soon</Text>
    </View>
  );
}

function BottomTabs() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const tabs: NavItem[] = [mainNav[0], mainNav[1], { label: 'Add', href: '/add-recipe', icon: 'plus' }, mainNav[2], mainNav[3]];

  return (
    <View
      accessibilityRole="navigation"
      aria-label="Main"
      style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}
    >
      {tabs.map((tab) => {
        const on = isActive(pathname, tab.href);
        const color = on ? colors.primary : colors.textMuted;
        if (tab.label === 'Add') {
          return (
            <HoverLink key={tab.label} href={tab.href} style={() => styles.tab} aria-label="Add recipe">
                <View style={styles.addTab}>
                  <Icon name="plus" size={22} color={colors.surface} />
                </View>
              </HoverLink>
          );
        }
        if (tab.soon) {
          return (
            <View key={tab.label} aria-disabled aria-label={`${tab.label}, coming soon`} style={[styles.tab, styles.soon]}>
              <Icon name={tab.icon} size={22} color={colors.textMuted} />
              <Text style={[styles.tabText, { color: colors.textMuted }]}>Soon</Text>
            </View>
          );
        }
        return (
          <HoverLink key={tab.label} href={tab.href} style={() => styles.tab}>
              <Icon name={tab.icon} size={22} color={color} />
              <Text style={[styles.tabText, { color }]}>{tab.label}</Text>
            </HoverLink>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  rootWide: { flexDirection: 'row' },
  content: { flex: 1, minWidth: 0 },

  sidebar: {
    width: 232,
    paddingVertical: 24,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    gap: 20,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profileCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCircleText: { fontFamily: fonts.bold, fontSize: 16, color: colors.bg },
  addButton: {
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addButtonText: { color: colors.surface, fontFamily: fonts.semibold, fontSize: 14 },
  navList: { gap: 2 },
  countBadge: { marginLeft: 'auto', minWidth: 22, height: 22, paddingHorizontal: 7, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  countBadgeText: { fontFamily: fonts.bold, fontSize: 12, color: colors.bg },
  bottomNav: { marginTop: 'auto', paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  navItemSub: { minHeight: 34 },
  navItemOn: { backgroundColor: colors.primaryTint },
  navText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  navTextOn: { fontFamily: fonts.semibold, color: colors.primaryDark },
  emptyBooks: { paddingHorizontal: 12, paddingVertical: 6, color: colors.textMuted },
  navSubText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSoft },
  groupLabel: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 2,
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.textMuted,
  },
  sectionLabel: {
    paddingHorizontal: 12,
    paddingBottom: 4,
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.66,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },

  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 8,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  tab: { minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabText: { fontFamily: fonts.semibold, fontSize: 11 },

  // Not built yet: grayed out, and nothing happens on click.
  soon: { opacity: 0.5 },
  soonTag: { marginLeft: 'auto', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 9, backgroundColor: colors.placeholder },
  soonTagText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.textSoft },
  addTab: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
