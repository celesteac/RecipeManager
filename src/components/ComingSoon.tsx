import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, fonts } from '@/theme';

/** Placeholder for pages that are in the mockups but not built yet. */
export function ComingSoon({ title, note }: { title: string; note?: string }) {
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.body}>
        <Text style={styles.title} role="heading">
          {title}
        </Text>
        <Text style={styles.note}>{note ?? 'This page is coming soon.'}</Text>
        <Link href="/" style={styles.link}>
          Back to recipes
        </Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { padding: 28, gap: 12, maxWidth: 1120 },
  title: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  note: { fontFamily: fonts.regular, fontSize: 15, color: colors.textMuted },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
});
