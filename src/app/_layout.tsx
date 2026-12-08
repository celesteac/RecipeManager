import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { Redirect, Slot, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppShell } from '@/components/AppShell';
import { AuthProvider, useAuth } from '@/lib/auth';
import { LibraryProvider } from '@/lib/library';
import { colors } from '@/theme';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  // Wait for fonts so text doesn't flash in the system font. If they fail to
  // load, carry on with system fonts rather than a blank screen.
  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

/**
 * Signed out: only the sign-in page is reachable, without the app's sidebar or tabs.
 * Signed in: the app shell, and /sign-in sends you home.
 */
function AuthGate() {
  const { session, loading } = useAuth();
  const pathname = usePathname();
  const onSignIn = pathname === '/sign-in';

  if (loading) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  if (!session) return onSignIn ? <Slot /> : <Redirect href="/sign-in" />;
  if (onSignIn) return <Redirect href="/" />;
  return (
    <LibraryProvider>
      <AppShell>
        <Slot />
      </AppShell>
    </LibraryProvider>
  );
}
