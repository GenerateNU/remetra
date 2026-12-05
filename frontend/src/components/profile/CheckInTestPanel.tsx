/**
 * Dev-only panel on Notification settings for trying the lock-screen Quick check-in on a phone.
 * Shown only in development builds (__DEV__); remove once the check-in is wired up for real.
 */
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { scheduleCheckIn } from '../../notifications/checkInNotification';
import { useNotificationPrefsStore } from '../../store/notificationPrefsStore';
import { askForNotificationPermission } from '../../notifications/notificationSetup';
import { useCheckInResponseLog } from '../../notifications/useCheckInResponses';
import { Card, PillButton } from './ProfileKit';

const DELAY_SECONDS = 10;

export function CheckInTestPanel() {
  const received = useCheckInResponseLog((s) => s.received);
  const [status, setStatus] = useState<string | null>(null);
  const [scheduled, setScheduled] = useState<string[] | null>(null);
  const enabled = useNotificationPrefsStore((s) => s.enabled);
  const reminder = useNotificationPrefsStore((s) => s.eveningReminder);

  // What's waiting on the phone, to check the settings really scheduled or cancelled something
  const refreshScheduled = useCallback(async () => {
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      setScheduled(all.map((n) => `${n.content.title ?? n.identifier} · ${describeTrigger(n.trigger)}`));
    } catch (e) {
      setScheduled([`Couldn't read: ${e instanceof Error ? e.message : String(e)}`]);
    }
  }, []);
  useEffect(() => {
    // Settings changes reschedule in the background; read again just after
    const timer = setTimeout(refreshScheduled, 500);
    return () => clearTimeout(timer);
  }, [refreshScheduled, enabled, reminder]);

  const sendTest = async () => {
    try {
      const permission = await askForNotificationPermission();
      if (permission !== 'granted') {
        setStatus(`Notifications are ${permission}. Turn them on in iOS Settings → Expo Go.`);
        return;
      }
      await scheduleCheckIn({
        body: "Test: it's been an hour since your oatmeal.",
        inSeconds: DELAY_SECONDS,
      });
      setStatus(`Scheduled. Lock your phone; it arrives in ${DELAY_SECONDS} seconds.`);
      refreshScheduled();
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
      <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">Scheduled now</Text>
      {(scheduled ?? []).length === 0 ? (
        <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">Nothing.</Text>
      ) : (
        scheduled!.map((line, i) => (
          <Text key={i} className="font-figtree text-[14px] leading-5 text-remetra-text-primary">
            {line}
          </Text>
        ))
      )}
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

function describeTrigger(trigger: unknown): string {
  const t = trigger as {
    type?: string;
    hour?: number;
    minute?: number;
    dateComponents?: { hour?: number; minute?: number };
    repeats?: boolean;
  } | null;
  if (!t) return 'now';
  const hour = t.hour ?? t.dateComponents?.hour;
  const minute = t.minute ?? t.dateComponents?.minute;
  if (hour !== undefined && minute !== undefined) {
    return `${t.repeats === false ? 'at' : 'daily at'} ${hour}:${String(minute).padStart(2, '0')}`;
  }
  return t.type ?? 'soon';
}
