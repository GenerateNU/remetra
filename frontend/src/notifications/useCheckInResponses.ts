/**
 * Handles taps on Remetra's notifications while the app is running.
 *
 * The evening log reminder opens the log sheet.
 *
 * Every answer is queued and then sent to the backend once the user is signed in. "Not great"
 * also opens the "Not great" sheet so they can say what's wrong. Queued answers are retried when
 * the user signs in and whenever the app comes back to the foreground.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@clerk/expo';
import * as Notifications from 'expo-notifications';
import { create } from 'zustand';
import { useNotGreatSheetStore } from '../store/notGreatSheetStore';
import { backToTabsThen } from '../navigation/navigationRef';
import { useUIStore } from '../store/uiStore';
import { cancelCheckIn, CheckInChoice, checkInResponseKey, recordCheckInResponse } from './checkInNotification';
import { isEveningReminderResponse } from './eveningReminder';
import { clearPendingCheckIns, flushPendingCheckIns } from './pendingCheckIns';

export interface ReceivedCheckIn {
  answer: CheckInChoice | 'opened' | 'evening reminder';
  receivedAt: Date;
  appState: string; // what the app was doing when the answer reached it
}

interface CheckInResponseLog {
  received: ReceivedCheckIn[];
  add: (entry: ReceivedCheckIn) => void;
}

/** Recent answers, for the dev test panel on Notification settings. */
export const useCheckInResponseLog = create<CheckInResponseLog>()((set) => ({
  received: [],
  add: (entry) => set((state) => ({ received: [entry, ...state.received].slice(0, 10) })),
}));

const openedReminders = new Set<string>();

/**
 * Run once the app is fully in the foreground. iOS drops a sheet that's shown while the app is
 * still coming back from the background, which is when a notification tap is reported.
 */
export function whenActive(run: () => void): void {
  if (AppState.currentState === 'active') {
    run();
    return;
  }
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    subscription.remove();
    run();
  });
}

export async function handleCheckInResponse(
  response: Notifications.NotificationResponse,
  appState: string,
  signedIn: boolean
): Promise<void> {
  if (isEveningReminderResponse(response)) {
    // The tap that launched the app is reported again after sign-in; open the sheet only once
    const key = checkInResponseKey(response);
    if (!openedReminders.has(key)) {
      openedReminders.add(key);
      useCheckInResponseLog.getState().add({ answer: 'evening reminder', receivedAt: new Date(), appState });
      whenActive(() => backToTabsThen(() => useUIStore.getState().openLogModal('select_type')));
    }
    return;
  }
  const recorded = await recordCheckInResponse(response);
  if (!recorded) return;
  useCheckInResponseLog.getState().add({ answer: recorded.answer, receivedAt: new Date(), appState });
  if (!recorded.isNew) return;
  if (recorded.answer === 'not_great') {
    const request = { foodLogId: recorded.foodLogId, answeredAt: new Date() };
    whenActive(() => useNotGreatSheetStore.getState().open(request));
  }
  if (signedIn) await flushPendingCheckIns();
}

export function useCheckInResponses() {
  const { isSignedIn } = useAuth();
  const signedIn = isSignedIn === true;
  const wasSignedIn = useRef(false);

  useEffect(() => {
    // Signing out drops this account's scheduled check-in and its answers not sent yet
    if (signedIn) {
      wasSignedIn.current = true;
    } else if (wasSignedIn.current) {
      wasSignedIn.current = false;
      void cancelCheckIn().catch(() => undefined);
      void clearPendingCheckIns();
    }
  }, [signedIn]);

  useEffect(() => {
    // An answer that launched the app from closed ("Not great", or a tap on the notification)
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handleCheckInResponse(response, 'launched by notification', signedIn);
    });

    const subscription = Notifications.addNotificationResponseReceivedListener((response) =>
      handleCheckInResponse(response, AppState.currentState ?? 'unknown', signedIn)
    );
    return () => subscription.remove();
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    flushPendingCheckIns();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') flushPendingCheckIns();
    });
    return () => subscription.remove();
  }, [signedIn]);
}

/** Mount once inside ClerkProvider. */
export function CheckInResponder() {
  useCheckInResponses();
  return null;
}
