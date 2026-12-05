/**
 * Dev-only panel on Notification settings for trying the lock-screen Quick check-in on a phone.
 * Shown only in development builds (__DEV__); remove once the check-in is wired up for real.
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { scheduleCheckIn } from '../../notifications/checkInNotification';
import { ensureNotificationPermission } from '../../notifications/notificationSetup';
import { useCheckInResponseLog } from '../../notifications/useCheckInResponses';
import { Card, PillButton } from './ProfileKit';

const DELAY_SECONDS = 10;

export function CheckInTestPanel() {
  const received = useCheckInResponseLog((s) => s.received);
  const [status, setStatus] = useState<string | null>(null);

  const sendTest = async () => {
    try {
      const permission = await ensureNotificationPermission();
      if (permission !== 'granted') {
        setStatus(`Notifications are ${permission}. Turn them on in iOS Settings → Expo Go.`);
        return;
      }
      await scheduleCheckIn({ body: "Test: it's been an hour since your oatmeal.", inSeconds: DELAY_SECONDS });
      setStatus(`Scheduled. Lock your phone; it arrives in ${DELAY_SECONDS} seconds.`);
    } catch (e) {
      setStatus(`Couldn't schedule: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <Card className="gap-3 p-4">
      <Text className="font-figtree-semibold text-[12px] uppercase tracking-[0.96px] text-remetra-text-tertiary">
        Dev: test the check-in
      </Text>
      <PillButton label="Send a test check-in" onPress={sendTest} />
      {status ? <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{status}</Text> : null}
      <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">Answers received</Text>
      {received.length === 0 ? (
        <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">None yet.</Text>
      ) : (
        received.map((entry, i) => (
          <View key={i} className="flex-row justify-between">
            <Text className="font-figtree text-[14px] leading-5 text-remetra-text-primary">{entry.answer}</Text>
            <Text className="font-figtree text-[12px] leading-5 text-remetra-text-tertiary">
              {entry.receivedAt.toLocaleTimeString()} · app {entry.appState}
            </Text>
          </View>
        ))
      )}
    </Card>
  );
}
