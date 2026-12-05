/**
 * Listens for answers to the Quick check-in notification.
 *
 * For now it only records what arrived (shown in the dev test panel on Notification settings), so
 * we can see which answers reach the app in Expo Go and in which app states. Saving answers to
 * the backend comes next.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { create } from 'zustand';
import { CheckInChoice, readCheckInResponse } from './checkInNotification';

export interface ReceivedCheckIn {
  answer: CheckInChoice | 'opened';
  receivedAt: Date;
  appState: string; // what the app was doing when the answer reached JS
}

interface CheckInResponseLog {
  received: ReceivedCheckIn[];
  add: (entry: ReceivedCheckIn) => void;
}

export const useCheckInResponseLog = create<CheckInResponseLog>()((set) => ({
  received: [],
  add: (entry) => set((state) => ({ received: [entry, ...state.received].slice(0, 10) })),
}));

export function useCheckInResponses() {
  useEffect(() => {
    const handle = (response: Notifications.NotificationResponse, appState: string) => {
      const read = readCheckInResponse(response);
      if (read) useCheckInResponseLog.getState().add({ answer: read.answer, receivedAt: new Date(), appState });
    };

    // An answer that launched the app from closed
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handle(response, 'launched by notification');
    });

    const subscription = Notifications.addNotificationResponseReceivedListener((response) =>
      handle(response, AppState.currentState ?? 'unknown')
    );
    return () => subscription.remove();
  }, []);
}
