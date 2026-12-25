import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authService, MeResponse } from '../api/auth_service';
import { clerkFirstName } from '../auth/clerkName';
import { clerkFinishSignUp, clerkSignIn, clerkSignOut } from '../auth/clerkSession';
import { useBankStore } from './bankStore';
import { useOnboardingStore } from './onboardingStore';
import { useCalendarStore } from './calendarStore';
import { useDinnerStore } from './dinnerStore';
import { useAiConsentStore } from './aiConsentStore';
import { deviceTimeZone } from '../utils/timezone';

interface UserProfile {
  id: string | null;
  email: string | null;
  name: string | null; // the username
  firstName: string | null; // the name they gave at sign-up, from Clerk; null if Clerk doesn't have one
  avatarUrl: string | null;
  dob: string | null;
  gender: string | null;
  weight: number | null;
  disease: string[];
  medication: string[];
  timezone: string | null;
  aiConsentAt: string | null; // when they agreed to the AI features; null until they do
  createdAt: string | null; // when the account was made; shown as "Planted <date>" on Profile
}

interface LoginPayload {
  username: string;
  password: string;
}

interface AuthState {
  isAuthenticated: boolean;
  hasCompletedOnboarding: boolean;
  /**
   * True while login/finishSignUp runs. Clerk reports signed-in partway through, before /auth/me
   * says whether onboarding is done; the navigator keeps the auth screen up until this clears.
   * Not persisted.
   */
  isSigningIn: boolean;
  user: UserProfile;
}

interface AuthActions {
  login: (payload: LoginPayload) => Promise<void>;
  /** Starts the session for a sign-up whose email was just verified, then loads the profile. */
  finishSignUp: () => Promise<void>;
  setSignedIn: () => void;
  clearLocal: () => void;
  logout: () => void;
  completeOnboarding: () => void;
  updateUserProfile: (profile: Partial<UserProfile>) => void;
  setUserFromMe: (me: MeResponse) => void;
  refreshProfile: () => Promise<void>;
}

type AuthStore = AuthState & AuthActions;

const initialUserProfile: UserProfile = {
  id: null,
  email: null,
  name: null,
  firstName: null,
  avatarUrl: null,
  dob: null,
  gender: null,
  weight: null,
  disease: [],
  medication: [],
  timezone: null,
  aiConsentAt: null,
  createdAt: null,
};

const mapMeToUser = (me: MeResponse): UserProfile => ({
  id: null,
  email: me.email,
  name: me.username,
  firstName: clerkFirstName(),
  avatarUrl: null,
  dob: me.dob ?? null,
  gender: me.gender ?? null,
  weight: me.weight ?? null,
  disease: me.disease ?? [],
  medication: me.medication ?? [],
  timezone: me.timezone ?? null,
  aiConsentAt: me.ai_consent_at ?? null,
  createdAt: me.created_at ?? null,
});

// A user with no saved timezone gets the device's. A failed save must not block sign-in.
async function withTimezone(me: MeResponse): Promise<MeResponse> {
  if (me.timezone) return me;
  try {
    return await authService.updateProfile({ timezone: deviceTimeZone() });
  } catch {
    return me;
  }
}

// disease stays null until onboarding is saved. [] means they finished and skipped conditions.
const marksOnboarding = (me: MeResponse) => me.disease != null;

const clearedSession = {
  isAuthenticated: false,
  hasCompletedOnboarding: false,
  isSigningIn: false,
  user: initialUserProfile,
};

const initialState: AuthState = {
  isAuthenticated: false,
  hasCompletedOnboarding: false,
  isSigningIn: false,
  user: initialUserProfile,
};

export const useAuthStore = create<AuthStore>()(
  persist(
    (set) => ({
      ...initialState,

      login: async (payload) => {
        set({ isSigningIn: true });
        try {
          await clerkSignIn(payload.username, payload.password);
          const me = await withTimezone(await authService.getMe());
          set({
            user: mapMeToUser(me),
            isAuthenticated: true,
            hasCompletedOnboarding: marksOnboarding(me),
          });
        } finally {
          set({ isSigningIn: false });
        }
      },

      finishSignUp: async () => {
        set({ isSigningIn: true });
        try {
          await clerkFinishSignUp();
          const me = await withTimezone(await authService.getMe());
          set({
            user: mapMeToUser(me),
            isAuthenticated: true,
            hasCompletedOnboarding: marksOnboarding(me),
          });
        } finally {
          set({ isSigningIn: false });
        }
      },

      setSignedIn: () => set({ isAuthenticated: true }),

      clearLocal: () => {
        useBankStore.getState().clearBank();
        useOnboardingStore.getState().reset();
        useCalendarStore.getState().clearCalendar();
        useDinnerStore.getState().clearDinner();
        useAiConsentStore.setState({ turnedOff: false, visible: false });
        set(clearedSession);
      },

      logout: () => {
        useBankStore.getState().clearBank();
        useOnboardingStore.getState().reset();
        useCalendarStore.getState().clearCalendar();
        useDinnerStore.getState().clearDinner();
        useAiConsentStore.setState({ turnedOff: false, visible: false });
        set(clearedSession);
        void clerkSignOut().catch(() => {});
      },

      completeOnboarding: () =>
        set({ hasCompletedOnboarding: true }),

      updateUserProfile: (profile) =>
        set((state) => ({
          user: { ...state.user, ...profile },
        })),

      setUserFromMe: (me) =>
        set({
          user: mapMeToUser(me),
          hasCompletedOnboarding: marksOnboarding(me),
        }),

      refreshProfile: async () => {
        const me = await withTimezone(await authService.getMe());
        set({
          user: mapMeToUser(me),
          hasCompletedOnboarding: marksOnboarding(me),
        });
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        user: state.user,
      }),
    }
  )
);
