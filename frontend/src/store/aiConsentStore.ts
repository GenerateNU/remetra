/**
 * Whether the AI consent sheet is showing. The gate opens it once per app launch for a signed-in user who
 * hasn't agreed yet, and again whenever an AI request is refused for lack of consent or a screen asks for it.
 * Not persisted: "Not now" lasts until the app is next opened.
 */
import { create } from 'zustand';

interface AiConsentState {
  visible: boolean;
  /** True once the sheet has been shown automatically this launch, so it doesn't keep coming back. */
  promptedThisLaunch: boolean;
  open: () => void;
  close: () => void;
  markPrompted: () => void;
}

export const useAiConsentStore = create<AiConsentState>()((set) => ({
  visible: false,
  promptedThisLaunch: false,
  open: () => set({ visible: true }),
  close: () => set({ visible: false }),
  markPrompted: () => set({ promptedThisLaunch: true }),
}));
