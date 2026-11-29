import * as Notifications from 'expo-notifications';

/** Local reminder only — no push server, and no diary content in the notification. */
export async function scheduleDailyReminder(): Promise<void> {
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Memoirly', body: 'A quiet moment to write today?' },
    trigger: { hour: 20, minute: 0, repeats: true } as Notifications.NotificationTriggerInput,
  });
}
