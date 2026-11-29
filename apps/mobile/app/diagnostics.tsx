import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Button, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { formatDiagnostics, runDiagnostics, type DiagnosticResult } from '../src/lib/diagnostics.js';
import { getCryptoProvider } from '@memoirly/crypto';

export default function DiagnosticsScreen() {
  const [password, setPassword] = useState('');
  const [results, setResults] = useState<DiagnosticResult[]>([]);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const run = async () => {
    setRunning(true);
    try {
      setResults(await runDiagnostics(getCryptoProvider(), password));
    } finally {
      setRunning(false);
    }
  };

  const output = formatDiagnostics(results);

  return (
    <ScrollView className="flex-1 bg-canvas p-5">
      <Text className="mb-4 text-xl font-semibold text-ink">Diagnostics</Text>
      <Text className="mb-2 text-sm text-muted">
        For the audit only. It is never stored or logged.
      </Text>
      <TextInput
        aria-label="Password for audit"
        secureTextEntry
        className="mb-4 rounded-xl bg-white p-4"
        onChangeText={setPassword}
      />
      <Button title={running ? 'Running…' : 'Run on-device self-test'} onPress={() => void run()} disabled={running} />
      {results.length > 0 && (
        <View className="mt-5">
          {results.map((result) => (
            <Text
              key={result.name}
              selectable
              className={`mb-2 font-mono text-sm ${result.status === 'PASS' ? 'text-emerald-700' : result.status === 'STOP' ? 'text-amber-700' : 'text-red-700'}`}
            >
              {result.name}={result.status}: {result.detail}
            </Text>
          ))}
          <Pressable
            onPress={() => {
              void Clipboard.setStringAsync(output).then(() => setCopied(true));
            }}
            className="my-4 rounded-xl bg-brand p-4"
          >
            <Text className="text-center font-semibold text-white">
              {copied ? 'Copied' : 'Copy results'}
            </Text>
          </Pressable>
          <Text selectable className="rounded-xl bg-lavender p-4 font-mono text-xs text-ink">
            {output}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}
