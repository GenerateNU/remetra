/**
 * Tonight's dinner and what the user did with it today: Not tonight, the kitchen swaps they switched on,
 * and when they made it. Today, Meal details, the Swap sheet and Cook all read from here.
 *
 * Only the day's choices are saved on the device, and they start fresh each day. When the backend can
 * record them (e.g. alongside the meal recommender, #192), save them through it here.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError } from '../api/client';
import { dinnerService, TonightsDinner } from '../api/dinner_service';
import { toDayKey } from '../utils/dayKey';

export interface DinnerDay {
  date: string;
  notTonight: boolean;
  swapsOn: string[]; // ingredient names whose swap is switched on
  madeAt: string | null; // ISO time the dinner was logged as made
}

type DinnerStatus = 'idle' | 'loading' | 'ready' | 'error';

interface DinnerStore {
  dinner: TonightsDinner | null;
  loadedFor: string | null; // the day `dinner` was loaded for
  status: DinnerStatus;
  error: string | null;
  day: DinnerDay;
  loadDinner: () => Promise<void>;
  setNotTonight: (notTonight: boolean) => void;
  setSwap: (ingredient: string, on: boolean) => void;
  markMade: (at: Date) => void;
  clearDinner: () => void;
}

const LOAD_ERROR = 'Couldn’t load tonight’s dinner. Please try again.';

export const freshDay = (date: string): DinnerDay => ({ date, notTonight: false, swapsOn: [], madeAt: null });

/** The saved day if it's today's, otherwise a fresh one, so yesterday's choices never carry over. */
export function dayFor(day: DinnerDay, today: string): DinnerDay {
  return day.date === today ? day : freshDay(today);
}

const today = () => toDayKey(new Date());

export const useDinnerStore = create<DinnerStore>()(
  persist(
    (set, get) => {
      const updateDay = (change: Partial<DinnerDay>) =>
        set((state) => ({ day: { ...dayFor(state.day, today()), ...change } }));

      return {
        dinner: null,
        loadedFor: null,
        status: 'idle',
        error: null,
        day: freshDay(today()),

        loadDinner: async () => {
          const date = today();
          set({ status: 'loading', error: null });
          try {
            const dinner = await dinnerService.getTonightsDinner(date);
            set((state) => ({ dinner, loadedFor: date, status: 'ready', day: dayFor(state.day, date) }));
          } catch (err) {
            set({ status: 'error', error: err instanceof ApiError ? err.message : LOAD_ERROR });
          }
        },

        setNotTonight: (notTonight) => updateDay({ notTonight }),

        setSwap: (ingredient, on) => {
          const current = dayFor(get().day, today()).swapsOn.filter((name) => name !== ingredient);
          updateDay({ swapsOn: on ? [...current, ingredient] : current });
        },

        markMade: (at) => updateDay({ madeAt: at.toISOString(), notTonight: false }),

        clearDinner: () => set({ dinner: null, loadedFor: null, status: 'idle', error: null, day: freshDay(today()) }),
      };
    },
    {
      name: 'tonights-dinner',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ day: state.day }),
    }
  )
);
