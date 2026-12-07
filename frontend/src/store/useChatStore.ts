import { create } from 'zustand';
import { CHAT_USES_MOCK, chatService, ChatSession } from '../api/chat_service';
import { ApiError } from '../api/client';
import { weeklyResultsService } from '../api/weekly_results_service';
import { foodLogService } from '../api/food_log_service';
import { symptomLogService } from '../api/symptom_log_service';
import { useAuthStore } from './useAuthStore';
import { useBankStore } from './bankStore';
import { useUIStore } from './uiStore';
import { mockWeeklyResults, weeklyAskOpening } from '../utils/weeklyAsk';
import { formatClockTime, formatDayLabel } from '../utils/time';
import type { AskEntry, CardItem, ChatCard, ReplyBlock, ThreadItem, ThreadMarker } from '../types/chat';

export const SAVED_TOAST = 'Saved to today’s log';
const ERROR_REPLY = 'Sorry, I couldn’t answer just now. Please try again in a moment.';

export const ASK_MARKERS = {
  insights: { kind: 'context', label: 'From your insights' },
  log: { kind: 'context', label: 'From your logs' },
  newConversation: { kind: 'day', label: 'New conversation' },
} satisfies Record<string, ThreadMarker>;

function entryMarker(entry: AskEntry | null): ThreadMarker | undefined {
  if (entry === 'insights' || entry === 'log') return ASK_MARKERS[entry];
  return undefined;
}

let idCounter = 0;
const newId = () => `ask-${Date.now()}-${idCounter++}`;
const toItems = (blocks: ReplyBlock[]): ThreadItem[] => blocks.map((block) => ({ id: newId(), ...block }));

export function ingredientsFrom(food: string): string[] {
  return food
    .split(/,| with | and /i)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/** Ingredients sent with a draft, or a split of the food name when the list is missing. */
export function draftIngredients(food: string, ingredients?: string[]): string[] {
  return ingredients && ingredients.length > 0 ? ingredients : ingredientsFrom(food);
}

function requireUsername(): string {
  const username = useAuthStore.getState().user.name;
  if (!username) throw new Error('Not signed in');
  return username;
}

async function saveFoodLog(food: string, loggedAt: Date, ingredients?: string[]): Promise<void> {
  const username = requireUsername();
  const bank = useBankStore.getState();
  if (bank.foods.length === 0) await bank.fetchFoods();

  const existing = useBankStore.getState().foods.find((item) => item.name.toLowerCase() === food.toLowerCase());
  const foodId = existing?.id ?? (await bank.addFood(food, draftIngredients(food, ingredients)));
  if (!foodId) throw new Error('Could not create food');

  await foodLogService.createFoodLog({
    food_id: foodId,
    quantity: '1 serving(s)',
    timestamp: loggedAt.toISOString(),
    username,
  });
  useUIStore.getState().notifyLogCreated();
}

async function saveSymptomLog(card: Extract<ChatCard, { type: 'symptom_entry' }>): Promise<void> {
  const username = requireUsername();
  const bank = useBankStore.getState();
  if (bank.symptoms.length === 0) await bank.fetchSymptoms();

  // Same as the symptom form: reuse a symptom with this sensation and location, or create "<sensation> — <location>".
  const norm = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();
  const existing = useBankStore
    .getState()
    .symptoms.find((item) => norm(item.sensation) === norm(card.feeling) && norm(item.location) === norm(card.where));
  const symptomId =
    existing?.id ?? (await bank.addSymptom(`${card.feeling} — ${card.where}`, card.where, card.feeling));
  if (!symptomId) throw new Error('Could not create symptom');

  await symptomLogService.createSymptomLog({
    symptom_id: symptomId,
    intensity: card.intensity,
    timestamp: card.startedAt,
    username,
  });
  useUIStore.getState().notifyLogCreated();
}

interface ChatState {
  entry: AskEntry | null;
  items: ThreadItem[];
  isReplying: boolean;
  toast: { id: number; message: string } | null;
  session: ChatSession;
  start: (entry?: AskEntry) => void;
  send: (text: string, marker?: ThreadMarker) => Promise<void>;
  saveDraft: (id: string) => Promise<void>;
  markDraftSaved: (id: string, food: string, loggedAt: Date) => void;
  saveSymptom: (id: string) => Promise<void>;
  markSymptomSaved: (
    id: string,
    logged?: { feeling: string; where: string; intensity: number; startedAt: string }
  ) => void;
  decideRecipe: (id: string, decision: 'used' | 'kept') => void;
  showToast: (message: string) => void;
  dismissToast: () => void;
}

export const useChatStore = create<ChatState>((set, get) => {
  const findCard = <T extends ChatCard['type']>(id: string, type: T) => {
    const item = get().items.find((entry) => entry.id === id);
    if (item?.type !== 'card' || item.card.type !== type) return null;
    return item.card as Extract<ChatCard, { type: T }>;
  };

  const replaceItem = (id: string, next: ThreadItem) =>
    set((state) => ({ items: state.items.map((item) => (item.id === id ? next : item)) }));

  const patchCard = (id: string, patch: Partial<ChatCard>) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id && item.type === 'card' ? ({ ...item, card: { ...item.card, ...patch } } as CardItem) : item
      ),
    }));

  const openingItems = (blocks: ReplyBlock[], at: Date): ThreadItem[] => [
    { id: newId(), type: 'marker', marker: { kind: 'day', label: formatDayLabel(at) } },
    ...toItems(blocks),
  ];

  const loadWeeklyOpening = async (session: ChatSession) => {
    try {
      const results = await weeklyResultsService.getWeekly();
      if (get().session !== session) return;
      const opening = weeklyAskOpening(results);
      set({ items: openingItems(opening.blocks, opening.at), isReplying: false });
    } catch {
      if (get().session !== session) return;
      set({
        items: [
          {
            id: newId(),
            type: 'text',
            text: 'I couldn’t load your weekly update. Please try again in a moment.',
          },
        ],
        isReplying: false,
      });
    }
  };

  return {
    entry: null,
    items: [],
    isReplying: false,
    toast: null,
    session: chatService.createSession(),

    start: (entry) => {
      const session = chatService.createSession();
      if (entry === 'weekly_update') {
        if (CHAT_USES_MOCK) {
          const opening = weeklyAskOpening(mockWeeklyResults());
          set({
            entry,
            items: openingItems(opening.blocks, opening.at),
            isReplying: false,
            toast: null,
            session,
          });
          return;
        }
        set({ entry, items: [], isReplying: true, toast: null, session });
        void loadWeeklyOpening(session);
        return;
      }
      set({ entry: entry ?? null, items: [], isReplying: false, toast: null, session });
    },

    send: async (text, marker) => {
      const message = text.trim();
      const { items, entry, session, isReplying } = get();
      if (!message || isReplying) return;

      const additions: ThreadItem[] = [];
      if (items.length === 0) {
        const opening = marker ?? entryMarker(entry);
        if (opening) additions.push({ id: newId(), type: 'marker', marker: opening });
      }
      additions.push({ id: newId(), type: 'user', text: message });
      set({ items: [...items, ...additions], isReplying: true });

      try {
        const reply = await session.send(message);
        if (get().session !== session) return;
        set((state) => ({ items: [...state.items, ...toItems(reply.blocks)], isReplying: false }));
      } catch (err) {
        if (get().session !== session) return;
        const text = err instanceof ApiError ? err.message : ERROR_REPLY;
        set((state) => ({
          items: [...state.items, { id: newId(), type: 'text', text }],
          isReplying: false,
        }));
      }
    },

    saveDraft: async (id) => {
      const draft = findCard(id, 'draft_food');
      if (!draft || draft.status === 'saving') return;
      patchCard(id, { status: 'saving' });
      try {
        await saveFoodLog(draft.food, new Date(draft.loggedAt), draft.ingredients);
        get().markDraftSaved(id, draft.food, new Date(draft.loggedAt));
      } catch {
        patchCard(id, { status: 'error' });
      }
    },

    markDraftSaved: (id, food, loggedAt) => {
      replaceItem(id, {
        id,
        type: 'card',
        card: { type: 'saved', text: `Saved: ${food} · ${formatClockTime(loggedAt)}` },
      });
      get().showToast(SAVED_TOAST);
    },

    saveSymptom: async (id) => {
      const entry = findCard(id, 'symptom_entry');
      if (!entry || entry.status === 'saving' || entry.status === 'saved') return;
      patchCard(id, { status: 'saving' });
      try {
        await saveSymptomLog(entry);
        patchCard(id, { status: 'saved' });
        get().showToast(SAVED_TOAST);
      } catch {
        patchCard(id, { status: 'error' });
      }
    },

    markSymptomSaved: (id, logged) => {
      if (!findCard(id, 'symptom_entry')) return;
      patchCard(id, { status: 'saved', ...logged });
      get().showToast(SAVED_TOAST);
    },

    decideRecipe: (id, decision) => {
      if (!findCard(id, 'recipe')) return;
      patchCard(id, { decision });
    },

    showToast: (message) => set({ toast: { id: idCounter++, message } }),
    dismissToast: () => set({ toast: null }),
  };
});
