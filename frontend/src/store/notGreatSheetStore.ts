/** Whether the "Not great" sheet is showing, and for which meal. Opened by the lock-screen check-in. */
import { create } from 'zustand';

export interface NotGreatRequest {
  foodLogId: string | null;
  answeredAt: Date;
}

interface NotGreatSheetState {
  request: NotGreatRequest | null;
  open: (request: NotGreatRequest) => void;
  close: () => void;
}

export const useNotGreatSheetStore = create<NotGreatSheetState>()((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}));
