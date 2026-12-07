/**
 * Notification preferences from Profile → Notifications.
 *
 * There's no backend endpoint for these yet, so they're saved on the device only and nothing is
 * scheduled from them. When an API exists, load/save through it here and the screen won't change.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type NotificationKey = 'quickCheckIns' | 'eveningLog' | 'weeklyUpdate' | 'messages';

interface NotificationPrefsState {
  enabled: Record<NotificationKey, boolean>;
  eveningReminder: { hour: number; minute: number };
  setEnabled: (key: NotificationKey, value: boolean) => void;
  setEveningReminder: (hour: number, minute: number) => void;
}

// Matches the Figma defaults: everything on except Messages, evening reminder at 8:00 PM
export const DEFAULT_NOTIFICATION_PREFS = {
  enabled: { quickCheckIns: true, eveningLog: true, weeklyUpdate: true, messages: false },
  eveningReminder: { hour: 20, minute: 0 },
};

export const useNotificationPrefsStore = create<NotificationPrefsState>()(
  persist(
    (set) => ({
      ...DEFAULT_NOTIFICATION_PREFS,
      setEnabled: (key, value) => set((state) => ({ enabled: { ...state.enabled, [key]: value } })),
      setEveningReminder: (hour, minute) => set({ eveningReminder: { hour, minute } }),
    }),
    {
      name: 'notification-prefs',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ enabled: state.enabled, eveningReminder: state.eveningReminder }),
    }
  )
);
