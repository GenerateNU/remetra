import { create } from 'zustand';
import { FoodLogStart, LogEntry, ModalStep } from '../types/logs';

interface UIStore {
  showLogModal: boolean;
  initialLogType: ModalStep;
  initialLogTimestamp: Date; // a fresh Date on every open, so the forms reset to it
  foodLogStart: FoodLogStart | null; // cleared on every open that doesn't pass one
  openLogModal: (logType?: ModalStep, timestamp?: Date, foodLogStart?: FoodLogStart) => void;
  closeLogModal: () => void;
  logVersion: number;
  notifyLogCreated: () => void;
  // Read once when the main app mounts, so finishing onboarding lands on tonight's dinner
  openDinnerOnEnter: boolean;
  setOpenDinnerOnEnter: (open: boolean) => void;
  // The entry the log modal last submitted, so a screen can confirm it (e.g. Today's toast)
  lastLoggedEntry: LogEntry | null;
  setLastLoggedEntry: (entry: LogEntry | null) => void;
}

export const useUIStore = create<UIStore>((set) => ({
  showLogModal: false,
  initialLogType: 'select_type',
  initialLogTimestamp: new Date(),
  foodLogStart: null,
  openLogModal: (logType = 'select_type', timestamp, foodLogStart) =>
    set({
      showLogModal: true,
      initialLogType: logType,
      initialLogTimestamp: timestamp ?? new Date(),
      foodLogStart: foodLogStart ?? null,
    }),
  closeLogModal: () => set({ showLogModal: false }),
  logVersion: 0,
  notifyLogCreated: () => set((s) => ({ logVersion: s.logVersion + 1 })),
  openDinnerOnEnter: false,
  setOpenDinnerOnEnter: (open) => set({ openDinnerOnEnter: open }),
  lastLoggedEntry: null,
  setLastLoggedEntry: (entry) => set({ lastLoggedEntry: entry }),
}));
