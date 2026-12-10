import { Link } from 'expo-router';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Button, Page, useIsWide } from '@/components/ui';
import { colors, fonts } from '@/theme';

const VENMO_HANDLE = '@happyrecipes';
const VENMO_URL = 'https://venmo.com/u/happyrecipes';

/** Optional donations through Venmo, with a thank-you note. */
export default function SupportScreen() {
  const wide = useIsWide();
  return (
    <Page maxWidth={860}>
      <View style={{ gap: 4 }}>
        <Text role="heading" aria-level={1} style={[styles.h1, !wide && { fontSize: 26 }]}>
          Support Happy Recipes
        </Text>
        <Text style={styles.muted}>Totally optional. The app stays free either way.</Text>
      </View>

      <View style={styles.row}>
        <View style={[styles.card, styles.note]}>
          <View style={styles.heart}>
            <Icon name="heart" size={22} color={colors.primaryDark} />
          </View>
          <Text role="heading" aria-level={2} style={styles.h2}>
            Thank you for being here
          </Text>
          <Text style={styles.body}>
            Hi, I’m Celeste! I built Happy Recipes because I wanted one cozy place to keep and share the recipes I
            actually cook.
          </Text>
          <Text style={styles.body}>
            I want to keep the app free for everyone, with no ads, and keep making it better: things like the AI chat,
            notes, and whatever you suggest next. Hosting and storage cost a little each month, so any amount helps it
            keep growing.
          </Text>
          <Text style={styles.body}>
            Whether you chip in or not, thank you so much for using it and telling me what you think. It means a lot.
          </Text>
          <View style={styles.tip}>
            <Icon name="megaphone" size={18} color={colors.textSoft} />
            <Text style={[styles.body, { flex: 1, fontSize: 14 }]}>
              Can’t give right now?{' '}
              <Link href={{ pathname: '/feedback', params: { from: '/support' } }} style={styles.link}>
                Sending feedback
              </Link>{' '}
              helps just as much.
            </Text>
          </View>
        </View>

        <View style={[styles.card, styles.pay]}>
          <Text style={styles.caps}>Chip in with Venmo</Text>
          <Image
            source={require('../../assets/venmo-qr.png')}
            accessibilityLabel={`Venmo QR code for ${VENMO_HANDLE}`}
            style={styles.qr}
            resizeMode="contain"
          />
          <Text style={styles.body}>Scan with your phone camera, or</Text>
          <View style={{ alignSelf: 'stretch' }}>
            <Button label="Open Venmo" icon="external" primary onPress={() => Linking.openURL(VENMO_URL)} />
          </View>
          <Text style={styles.muted}>
            Venmo: <Text style={styles.handle}>{VENMO_HANDLE}</Text>
          </Text>
        </View>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  h2: { fontFamily: fonts.headingBold, fontSize: 22, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 24, color: colors.textSoft },
  link: { fontFamily: fonts.semibold, color: colors.primary, textDecorationLine: 'underline' },
  caps: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  handle: { fontFamily: fonts.semibold, color: colors.text },

  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 24,
    gap: 14,
  },
  note: { flexGrow: 1.3, flexBasis: 340, minWidth: 0 },
  pay: { flexGrow: 1, flexBasis: 280, minWidth: 0, alignItems: 'center' },
  heart: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.hover,
  },
  qr: { width: 200, height: 251, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong },
});
