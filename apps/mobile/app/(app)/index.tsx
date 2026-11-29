import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Button, ScrollView, Text, TextInput } from 'react-native';
import { Calendar } from 'react-native-calendars';
import { ApiError, api } from '../../src/lib/api.js';
import { decryptString, encryptString } from '../../src/lib/crypto/index.js';
import { displayDate } from '../../src/lib/date.js';
import { localDb } from '../../src/lib/db.js';
import { flushOutbox, toCipherEntry } from '../../src/lib/sync.js';
import { useSession } from '../../src/lib/store.js';

export default function DiaryScreen() {
  const queryClient = useQueryClient();
  const { keys, accessToken, selectedDate, selectDate, warning, setWarning } = useSession();
  const [draft, setDraft] = useState({ content: '', food: '' });
  const [version, setVersion] = useState(0);
  const [saveState, setSaveState] = useState('Saved');
  const lastSaved = useRef('');

  const dates = useQuery({
    queryKey: ['dates'],
    queryFn: () => api.dates(accessToken!),
  });

  const entry = useQuery({
    queryKey: ['entry', selectedDate],
    queryFn: async () => {
      try {
        return await api.entry(accessToken!, selectedDate);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });

  useEffect(() => {
    void flushOutbox(accessToken!, setWarning).then(() =>
      queryClient.invalidateQueries({ queryKey: ['dates'] }),
    );
  }, [accessToken, queryClient, setWarning]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const data = entry.data ?? localDb.entry(selectedDate);
      if (!data || !keys) return;
      try {
        const content = await decryptString(keys.content, data.contentCt);
        const food = data.foodCt ? await decryptString(keys.food, data.foodCt) : '';
        if (!cancelled) {
          setDraft({ content, food });
          setVersion(data.version);
          lastSaved.current = JSON.stringify({ content, food });
        }
      } catch {
        if (!cancelled) setWarning('This entry could not be decrypted with the current key.');
      }
    })();
    return () => { cancelled = true; };
  }, [entry.data, keys, selectedDate, setWarning]);

  const save = async () => {
    if (!keys || !accessToken) return;
    const serialized = JSON.stringify(draft);
    if (serialized === lastSaved.current) return;
    const body = {
      contentCt: await encryptString(keys.content, draft.content),
      foodCt: draft.food ? await encryptString(keys.food, draft.food) : null,
      formatVersion: 1,
    };
    setSaveState('Saving…');
    try {
      const saved = await api.putEntry(accessToken, selectedDate, body, version || undefined);
      lastSaved.current = serialized;
      setSaveState('Saved');
      setVersion(saved.version);
      localDb.saveEntry(toCipherEntry(saved));
      queryClient.setQueryData(['entry', selectedDate], saved);
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    } catch (error) {
      setSaveState('Offline — queued');
      localDb.queue({ date: selectedDate, ...body, version: version || 0 });
      setWarning(error instanceof ApiError && error.status === 409
        ? 'Conflict detected — your local version was kept.'
        : 'Saved offline. It will sync when connected.');
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => void save(), 800);
    return () => clearTimeout(timer);
  }, [draft, selectedDate]);

  const remove = useMutation({
    mutationFn: () => api.deleteEntry(accessToken!, selectedDate),
    onSuccess: () => {
      setDraft({ content: '', food: '' });
      lastSaved.current = JSON.stringify({ content: '', food: '' });
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    },
  });

  const marked = Object.fromEntries(
    (dates.data?.dates ?? []).map((date) => [date, { marked: true }]),
  );

  return (
    <ScrollView className="flex-1 bg-canvas p-4">
      <Text className="mb-3 text-xl font-semibold text-brand">memoirly</Text>
      <Calendar
        onDayPress={(day) => void save().then(() => selectDate(day.dateString))}
        markedDates={{ ...marked, [selectedDate]: { ...(marked[selectedDate] ?? {}), selected: true } }}
      />
      <Text className="my-4 text-lg font-semibold text-ink">{displayDate(selectedDate)}</Text>
      <TextInput
        aria-label="Food log" testID="food-input"
        className="mb-3 rounded-xl bg-white p-4"
        placeholder="What did you eat today?"
        value={draft.food}
        onChangeText={(food) => setDraft((current) => ({ ...current, food }))}
      />
      <TextInput
        aria-label="Diary entry" testID="diary-entry"
        multiline
        className="h-64 rounded-xl bg-white p-4"
        placeholder="Capture a thought, preserve a memory…"
        value={draft.content}
        onChangeText={(content) => setDraft((current) => ({ ...current, content }))}
      />
      <Text testID="save-status" className="mt-3 text-sm text-muted">{saveState}</Text>
      {warning && <Text testID="warning" className="mt-3 text-red-600">{warning}</Text>}
      <Button title="Delete entry" onPress={() => remove.mutate()} />
      <Button title="Settings" testID="settings-button" onPress={() => router.push('/settings')} />
      <Button title="Lock" testID="lock-button" onPress={() => useSession.getState().lock()} />
    </ScrollView>
  );
}
