/**
 * Handles answers to the Quick check-in notification while the app is running.
 *
 * Every answer is queued and then sent to the backend once the user is signed in. "Not great"
 * also opens the "Not great" sheet so they can say what's wrong. Queued answers are retried when
 * the user signs in and whenever the app comes back to the foreground.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@clerk/expo';
import * as Notifications from 'expo-notifications';
import { create } from 'zustand';
import { useNotGreatSheetStore } from '../store/notGreatSheetStore';
import { CheckInChoice, recordCheckInResponse } from './checkInNotification';
import { flushPendingCheckIns } from './pendingCheckIns';

export interface ReceivedCheckIn {
  answer: CheckInChoice | 'opened';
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

export async function handleCheckInResponse(
  response: Notifications.NotificationResponse,
  appState: string,
  signedIn: boolean
): Promise<void> {
  const recorded = await recordCheckInResponse(response);
  if (!recorded) return;
  useCheckInResponseLog.getState().add({ answer: recorded.answer, receivedAt: new Date(), appState });
  if (!recorded.isNew) return;
  if (recorded.answer === 'not_great') {
    useNotGreatSheetStore.getState().open({ foodLogId: recorded.foodLogId, answeredAt: new Date() });
  }
  if (signedIn) await flushPendingCheckIns();
}

export function useCheckInResponses() {
  const { isSignedIn } = useAuth();
  const signedIn = isSignedIn === true;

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
