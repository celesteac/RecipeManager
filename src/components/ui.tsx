import { Link, type Href } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import { Platform, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, fonts, WIDE_BREAKPOINT } from '@/theme';
import { HoverButton } from './HoverButton';
import { HoverLink } from './HoverLink';
import { Icon, type IconName } from './Icon';

/** Is the window wide enough for the sidebar layout? */
export function useIsWide() {
  return useWindowDimensions().width >= WIDE_BREAKPOINT;
}

/** Scrolling page body with the same padding and max width as the Recipes page. */
export function Page({ children, maxWidth = 1120, gap = 20 }: { children: ReactNode; maxWidth?: number; gap?: number }) {
  const wide = useIsWide();
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.scroll, wide ? styles.scrollWide : styles.scrollNarrow]}>
        <View style={[styles.page, { maxWidth, gap }]}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ButtonProps = {
  label: string;
  icon?: IconName;
  iconFilled?: boolean;
  primary?: boolean;
  /** Red, for destructive actions like Delete. */
  danger?: boolean;
  /** Light red with red text, for gentle undo actions like Cancel request. */
  dangerSoft?: boolean;
  /** Light sage with a sage border, for a toggle that is on (like "Made it"). */
  selected?: boolean;
  small?: boolean;
  disabled?: boolean;
  /** Pass `href` for a link that looks like a button, or `onPress` for an action. */
  href?: Href;
  onPress?: () => void;
};

/** The mockups' `.btn` (outlined) and `.btn.pri` (filled dark sage). */
export function Button({ label, icon, iconFilled, primary, danger, dangerSoft, selected, small, disabled, href, onPress }: ButtonProps) {
  const fg = primary ? colors.bg : danger ? '#FFFFFF' : dangerSoft ? colors.danger : selected ? colors.primaryDark : colors.text;
  const style = ({ hovered, pressed }: { hovered: boolean; pressed: boolean }) => [
    styles.btn,
    small && styles.btnSmall,
    primary && styles.btnPrimary,
    danger && styles.btnDanger,
    dangerSoft && styles.btnDangerSoft,
    selected && styles.btnSelected,
    (hovered || pressed) &&
      !disabled &&
      (primary
        ? { backgroundColor: colors.primaryDark }
        : danger
          ? { backgroundColor: colors.dangerDark, borderColor: colors.dangerDark }
          : dangerSoft
            ? { backgroundColor: colors.dangerTintHover }
            : selected
              ? { backgroundColor: colors.primaryTintHover }
              : { backgroundColor: colors.hover }),
    disabled && { opacity: 0.5 },
  ];
  const content = (
    <>
      {icon && <Icon name={icon} size={small ? 16 : 18} color={iconFilled ? colors.heart : fg} filled={iconFilled} />}
      <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{label}</Text>
    </>
  );
  if (href) {
    return (
      <HoverLink href={href} style={style}>
        {content}
      </HoverLink>
    );
  }
  return (
    <HoverButton onPress={onPress ?? (() => {})} disabled={disabled} style={style}>
      {content}
    </HoverButton>
  );
}

/** "Recipes / Weeknight Dinners / Lemon Garlic Chicken". The last crumb is the current page. */
export function Breadcrumb({ crumbs }: { crumbs: { label: string; href?: Href }[] }) {
  return (
    <View role="navigation" aria-label="Breadcrumb" style={styles.crumbs}>
      {crumbs.map((c, i) => (
        <Fragment key={i}>
          {i > 0 && <Text style={styles.crumbText}> / </Text>}
          {c.href ? (
            <Link href={c.href} style={[styles.crumbText, styles.crumbLink]}>
              {c.label}
            </Link>
          ) : (
            <Text style={styles.crumbText} numberOfLines={1}>
              {c.label}
            </Text>
          )}
        </Fragment>
      ))}
    </View>
  );
}

/** White rounded panel with an optional heading, like the recipe page's sections. */
export function Section({ title, children, style }: { title?: string; children: ReactNode; style?: object }) {
  return (
    <View style={[styles.section, style]}>
      {title && (
        <Text role="heading" aria-level={2} style={styles.sectionTitle}>
          {title}
        </Text>
      )}
      {children}
    </View>
  );
}

export function SmallCaps({ children }: { children: string }) {
  return <Text style={styles.smallCaps}>{children}</Text>;
}

/**
 * Share a link to a page of the app. Web copies it to the clipboard;
 * the phone app opens the system share sheet. Returns a message to show.
 */
export async function shareLink(path: string, title: string): Promise<string> {
  if (Platform.OS === 'web') {
    const url = window.location.origin + path;
    try {
      await navigator.clipboard.writeText(url);
      return 'Link copied';
    } catch {
      return url;
    }
  }
  await Share.share({ message: `${title}\nhttps://happyrecipes.click${path}` });
  return '';
}

/** Web only: open the browser's print dialog, which can save as PDF. */
export const canPrint = Platform.OS === 'web';
export function printPage() {
  if (canPrint) window.print();
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  scrollWide: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 40 },
  scrollNarrow: { paddingTop: 20, paddingHorizontal: 20, paddingBottom: 24 },
  page: { width: '100%', alignSelf: 'center' },

  btn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  btnSmall: { height: 34, paddingHorizontal: 12 },
  btnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  btnDanger: { backgroundColor: colors.danger, borderColor: colors.danger },
  btnDangerSoft: { backgroundColor: colors.dangerTint, borderColor: colors.dangerTint },
  btnSelected: { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  btnText: { fontFamily: fonts.semibold, fontSize: 14 },

  crumbs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  crumbText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  crumbLink: { color: colors.primary, fontFamily: fonts.medium },

  section: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 20,
    gap: 10,
  },
  sectionTitle: { fontFamily: fonts.headingSemibold, fontSize: 19, color: colors.text },
  smallCaps: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.66,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
});
