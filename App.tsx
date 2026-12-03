import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { supabase, supabaseUrl } from './src/lib/supabase';

type Status = 'checking' | 'ok' | 'error';

export default function App() {
  const [status, setStatus] = useState<Status>('checking');
  const [detail, setDetail] = useState('');

  useEffect(() => {
    // Simple connection check: a call that works with no tables yet.
    // getUser() errors with "Auth session missing" when signed out, which
    // still proves the URL and key reached Supabase.
    supabase.auth
      .getUser()
      .then(({ error }) => {
        if (!error || error.name === 'AuthSessionMissingError') {
          setStatus('ok');
          setDetail(supabaseUrl);
        } else {
          setStatus('error');
          setDetail(error.message);
        }
      })
      .catch((e: unknown) => {
        setStatus('error');
        setDetail(String(e));
      });
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Recipe Manager</Text>
      <Text>
        Supabase:{' '}
        {status === 'checking' ? 'checking…' : status === 'ok' ? 'connected' : 'error'}
      </Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
  },
  title: { fontSize: 24, fontWeight: '600' },
  detail: { color: '#666', fontSize: 12, textAlign: 'center' },
});
