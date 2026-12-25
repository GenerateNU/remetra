/**
 * The AI consent sheet. The gate opens it once per app launch for a signed-in user who hasn't agreed yet, and
 * again whenever an AI request is refused for lack of consent or a screen asks for it.
 *
 * Someone who turns AI off in Profile isn't asked on launch again (turnedOff, kept on the device); they're only
 * asked when they try an AI feature. "Not now" lasts until the app is next opened.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface AiConsentState {
  visible: boolean;
  /** True once the sheet has been shown automatically this launch, so it doesn't keep coming back. */
  promptedThisLaunch: boolean;
  /** True after they turned AI off in Profile. Cleared when they turn it back on or sign out. */
  turnedOff: boolean;
  open: () => void;
  close: () => void;
  markPrompted: () => void;
  setTurnedOff: (turnedOff: boolean) => void;
}

export const useAiConsentStore = create<AiConsentState>()(
  persist(
    (set) => ({
      visible: false,
      promptedThisLaunch: false,
      turnedOff: false,
      open: () => set({ visible: true }),
      close: () => set({ visible: false }),
      markPrompted: () => set({ promptedThisLaunch: true }),
      setTurnedOff: (turnedOff) => set({ turnedOff }),
    }),
    {
      name: 'ai-consent',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ turnedOff: state.turnedOff }),
    }
  )
);
