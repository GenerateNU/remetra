import { apiClient, ApiError, isAiConsentRequired } from './client';
import { createMockChatEngine, SAFETY_CARD } from './mock_chat_engine';
import type { ChatCard, ChatReply, ReplyBlock } from '../types/chat';

// Ask Remetra talks to POST /chat. In dev builds only, EXPO_PUBLIC_CHAT_MOCK=true swaps in the local mock,
// which walks through every Ask Remetra design (cards, drafts, recipes) with demo data. Release builds
// (__DEV__ false) always use the API.
export const CHAT_USES_MOCK = __DEV__ && process.env.EXPO_PUBLIC_CHAT_MOCK === 'true';
const MOCK_REPLY_DELAY_MS = 700;
const CHAT_TIMEOUT_MS = 45000;

const ERROR_MESSAGES = {
  unauthorized: 'Your session has expired. Sign in again to keep chatting.',
  tooLong: 'That message is too long. Try asking in fewer words.',
  offline: 'I can’t reach Remetra right now. Check your connection and try again.',
  unavailable: 'Sorry, I couldn’t answer just now. Please try again in a moment.',
  aiConsent: 'Ask Remetra uses AI. Agree to the AI features to start asking questions.',
  rateLimited: 'You’ve asked a lot of questions this hour. Take a breather and try again a bit later.',
};

interface ChatApiResponse {
  answer: string;
  kind: 'answer' | 'emergency' | 'refused';
  cards?: unknown[];
  suggestions?: unknown;
}

export interface ChatSession {
  send: (message: string) => Promise<ChatReply>;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Cards the live /chat reply can render. Anything else is skipped. */
function parseCard(raw: unknown): ChatCard | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') return null;

  switch (raw.type) {
    case 'insight':
      if (typeof raw.title !== 'string') return null;
      return { type: 'insight', title: raw.title, evidence: stringList(raw.evidence) };
    case 'summary': {
      if (typeof raw.eyebrow !== 'string' || typeof raw.title !== 'string' || typeof raw.disclaimer !== 'string') {
        return null;
      }
      if (!Array.isArray(raw.sections)) return null;
      const sections = raw.sections.flatMap((item) => {
        if (!isRecord(item) || typeof item.title !== 'string' || typeof item.body !== 'string') return [];
        return [{ title: item.title, body: item.body }];
      });
      return { type: 'summary', eyebrow: raw.eyebrow, title: raw.title, sections, disclaimer: raw.disclaimer };
    }
    case 'weekly_update': {
      if (typeof raw.eyebrow !== 'string' || typeof raw.title !== 'string' || !isRecord(raw.counts)) return null;
      const likelyTrigger = count(raw.counts.likelyTrigger);
      const looksFine = count(raw.counts.looksFine);
      const stillLearning = count(raw.counts.stillLearning);
      if (likelyTrigger == null || looksFine == null || stillLearning == null) return null;
      return {
        type: 'weekly_update',
        eyebrow: raw.eyebrow,
        title: raw.title,
        counts: { likelyTrigger, looksFine, stillLearning },
      };
    }
    case 'next_update':
      if (typeof raw.label !== 'string' || typeof raw.when !== 'string') return null;
      return { type: 'next_update', label: raw.label, when: raw.when };
    case 'likely_trigger_tag':
      return { type: 'likely_trigger_tag' };
    case 'draft_food': {
      if (typeof raw.food !== 'string' || typeof raw.meal !== 'string' || typeof raw.loggedAt !== 'string') return null;
      const ingredients = raw.ingredients == null ? undefined : stringList(raw.ingredients);
      return { type: 'draft_food', food: raw.food, meal: raw.meal, loggedAt: raw.loggedAt, ingredients, status: 'draft' };
    }
    case 'symptom_entry':
      if (
        typeof raw.feeling !== 'string' ||
        typeof raw.where !== 'string' ||
        typeof raw.intensity !== 'number' ||
        typeof raw.startedAt !== 'string'
      ) {
        return null;
      }
      return {
        type: 'symptom_entry',
        feeling: raw.feeling,
        where: raw.where,
        intensity: raw.intensity,
        startedAt: raw.startedAt,
        status: 'draft',
      };
    default:
      return null;
  }
}

export function toChatReply(data: ChatApiResponse): ChatReply {
  if (data.kind === 'emergency') {
    return { kind: 'emergency', blocks: [{ type: 'card', card: { ...SAFETY_CARD, body: data.answer } }] };
  }

  const blocks: ReplyBlock[] = [{ type: 'text', text: data.answer }];
  for (const raw of data.cards ?? []) {
    const card = parseCard(raw);
    if (card) blocks.push({ type: 'card', card });
  }
  const suggestions = stringList(data.suggestions);
  if (suggestions.length > 0) blocks.push({ type: 'suggestions', items: suggestions });
  return { kind: data.kind, blocks };
}

function toChatError(err: any): ApiError {
  const status: number | undefined = err.response?.status;
  if (isAiConsentRequired(err)) return new ApiError(ERROR_MESSAGES.aiConsent);
  if (status === 401 || status === 403) return new ApiError(ERROR_MESSAGES.unauthorized);
  if (status === 422) return new ApiError(ERROR_MESSAGES.tooLong);
  if (status === 429) return new ApiError(ERROR_MESSAGES.rateLimited);
  if (!err.response) return new ApiError(ERROR_MESSAGES.offline);
  return new ApiError(ERROR_MESSAGES.unavailable);
}

function createApiSession(): ChatSession {
  return {
    async send(message) {
      try {
        const { data } = await apiClient.post<ChatApiResponse>(
          '/chat',
          { question: message },
          { timeout: CHAT_TIMEOUT_MS }
        );
        return toChatReply(data);
      } catch (err: any) {
        throw toChatError(err);
      }
    },
  };
}

function createMockSession(): ChatSession {
  const engine = createMockChatEngine();
  return {
    send: (message) =>
      new Promise((resolve) => setTimeout(() => resolve(engine.reply(message)), MOCK_REPLY_DELAY_MS)),
  };
}

export const chatService = {
  createSession(): ChatSession {
    return CHAT_USES_MOCK ? createMockSession() : createApiSession();
  },
};
