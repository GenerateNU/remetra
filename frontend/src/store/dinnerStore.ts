/**
 * Tonight's dinner and what the user did with it today: Not tonight, the kitchen swaps they switched on,
 * and when they made it. Today, Meal details, the Swap sheet and Cook all read from here.
 *
 * The dinner itself comes from the backend. Only the day's choices are saved on the device, and they start
 * fresh each day. When the backend can record them, save them through it here.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError } from '../api/client';
import { dinnerService, NoDinnerReason, TonightsDinner } from '../api/dinner_service';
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
  reason: NoDinnerReason | null; // set when today has no dinner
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

// While the backend is still writing today's dinner (a new user's first, or a retry), check back on this
// schedule. It usually takes a few seconds; after the last check, Check again is left to the user.
export const RECHECK_MS = 10_000;
export const MAX_RECHECKS = 6;
let recheckTimer: ReturnType<typeof setTimeout> | null = null;
let session = 0; // bumped by clearDinner, so an answer that arrives after sign-out is dropped

const stopRechecks = () => {
  if (recheckTimer) clearTimeout(recheckTimer);
  recheckTimer = null;
};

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

      /** Load today's dinner. `rechecks` counts the automatic checks so far; those keep the last answer on failure. */
      const fetchDinner = async (rechecks: number) => {
        stopRechecks();
        const date = today();
        const asked = session;
        if (rechecks === 0) set({ status: 'loading', error: null });
        try {
          const { recipe, reason } = await dinnerService.getTonightsDinner();
          if (asked !== session) return;
          set((state) => ({
            dinner: recipe ? { date, recipe } : null,
            reason: recipe ? null : (reason ?? 'not_ready'),
            loadedFor: date,
            status: 'ready',
            error: null,
            day: dayFor(state.day, date),
          }));
          if (!recipe && reason !== 'excluded' && reason !== 'no_ai_consent' && rechecks < MAX_RECHECKS) {
            recheckTimer = setTimeout(() => fetchDinner(rechecks + 1), RECHECK_MS);
          }
        } catch (err) {
          if (asked !== session || rechecks > 0) return; // a failed automatic check keeps "not ready" on screen, with Check again
          set({ status: 'error', error: err instanceof ApiError ? err.message : LOAD_ERROR });
        }
      };

      return {
        dinner: null,
        reason: null,
        loadedFor: null,
        status: 'idle',
        error: null,
        day: freshDay(today()),

        loadDinner: () => fetchDinner(0),

        setNotTonight: (notTonight) => updateDay({ notTonight }),

        setSwap: (ingredient, on) => {
          const current = dayFor(get().day, today()).swapsOn.filter((name) => name !== ingredient);
          updateDay({ swapsOn: on ? [...current, ingredient] : current });
        },

        markMade: (at) => updateDay({ madeAt: at.toISOString(), notTonight: false }),

        clearDinner: () => {
          stopRechecks();
          session += 1;
          set({ dinner: null, reason: null, loadedFor: null, status: 'idle', error: null, day: freshDay(today()) });
        },
      };
    },
    {
      name: 'tonights-dinner',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ day: state.day }),
    }
  )
);
