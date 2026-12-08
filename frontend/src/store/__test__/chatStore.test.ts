import { ASK_MARKERS, SAVED_TOAST, useChatStore } from '../useChatStore';
import { useAuthStore } from '../useAuthStore';
import { useBankStore } from '../bankStore';
import { foodLogService } from '../../api/food_log_service';
import { symptomLogService } from '../../api/symptom_log_service';
import type { CardItem, ThreadItem } from '../../types/chat';

jest.mock('../../auth/clerkSession', () => ({
  clerkSignIn: jest.fn(),
  clerkSignOut: jest.fn(),
}));

jest.mock('../../api/chat_service', () => {
  const { createMockChatEngine } = jest.requireActual('../../api/mock_chat_engine');
  return {
    CHAT_USES_MOCK: true,
    chatService: {
      createSession: () => {
        const engine = createMockChatEngine();
        return { send: async (message: string) => engine.reply(message) };
      },
    },
  };
});

jest.mock('../../api/food_log_service', () => ({ foodLogService: { createFoodLog: jest.fn() } }));
jest.mock('../../api/symptom_log_service', () => ({ symptomLogService: { createSymptomLog: jest.fn() } }));

const mockCreateFoodLog = foodLogService.createFoodLog as jest.Mock;
const mockCreateSymptomLog = symptomLogService.createSymptomLog as jest.Mock;

const cards = (items: ThreadItem[]) => items.filter((item): item is CardItem => item.type === 'card');
const lastCard = () => cards(useChatStore.getState().items).at(-1)!;

describe('useChatStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateFoodLog.mockResolvedValue({});
    mockCreateSymptomLog.mockResolvedValue({});
    useAuthStore.setState((state) => ({ user: { ...state.user, name: 'nicole' } }));
    useBankStore.setState({
      foods: [{ id: 'food-1', name: 'Turkey sandwich, gluten-free bread', ingredients: [] }],
      symptoms: [{ id: 'symptom-1', name: 'Bloating — Stomach', location: 'Stomach', sensation: 'Bloating' }],
    } as Partial<ReturnType<typeof useBankStore.getState>>);
    useChatStore.getState().start();
  });

  it('starts empty, and seeds the weekly update message for the weekly_update entry', () => {
    expect(useChatStore.getState().items).toEqual([]);

    useChatStore.getState().start('weekly_update');

    const [marker, message, suggestions] = useChatStore.getState().items;
    expect(marker).toMatchObject({ type: 'marker', marker: { kind: 'day' } });
    expect(message).toMatchObject({
      type: 'text',
      text: 'Your week 3 update is ready. Onion & garlic family is now a likely trigger, and six food groups look fine. Want me to walk you through it?',
    });
    expect(suggestions).toMatchObject({ type: 'suggestions', items: ['Walk me through it', 'Not now'] });
  });

  it('opens the thread with the entry marker, then the question and the reply', async () => {
    useChatStore.getState().start('insights');

    await useChatStore.getState().send('Why is onion & garlic a likely trigger?');

    const { items, isReplying } = useChatStore.getState();
    expect(isReplying).toBe(false);
    expect(items[0]).toMatchObject({ type: 'marker', marker: ASK_MARKERS.insights });
    expect(items[1]).toMatchObject({ type: 'user', text: 'Why is onion & garlic a likely trigger?' });
    expect(items[2]).toMatchObject({ type: 'card', card: { type: 'insight' } });
  });

  it('prefers a starter marker over the entry marker and only adds it once', async () => {
    await useChatStore.getState().send('Have my symptoms improved?', ASK_MARKERS.newConversation);
    await useChatStore.getState().send('Which weeks were hardest?', { kind: 'context', label: 'About: Lemon herb salmon' });

    const markers = useChatStore.getState().items.filter((item) => item.type === 'marker');
    expect(markers).toEqual([expect.objectContaining({ marker: ASK_MARKERS.newConversation })]);
  });

  it('ignores blank messages', async () => {
    await useChatStore.getState().send('   ');

    expect(useChatStore.getState().items).toEqual([]);
  });

  it('saves a draft food entry, marks the card saved and shows the toast', async () => {
    await useChatStore.getState().send('I had a turkey sandwich around 1');
    await useChatStore.getState().send('Yes, gluten-free bread');
    const draft = lastCard();

    await useChatStore.getState().saveDraft(draft.id);

    expect(mockCreateFoodLog).toHaveBeenCalledWith(
      expect.objectContaining({ food_id: 'food-1', username: 'nicole' })
    );
    expect(lastCard().card).toMatchObject({
      type: 'draft_food',
      food: expect.stringContaining('Turkey sandwich, gluten-free bread'),
      status: 'saved',
    });
    expect(useChatStore.getState().toast?.message).toBe(SAVED_TOAST);

    await useChatStore.getState().saveDraft(draft.id);
    expect(mockCreateFoodLog).toHaveBeenCalledTimes(1);
  });

  it('refreshes a food card with the values saved from Edit', () => {
    useChatStore.setState({
      items: [
        {
          id: 'draft-1',
          type: 'card',
          card: {
            type: 'draft_food',
            food: 'Turkey sandwich',
            meal: 'Lunch',
            loggedAt: '2026-10-20T17:00:00.000Z',
            status: 'draft',
          },
        },
      ],
    });

    useChatStore.getState().markDraftSaved('draft-1', {
      food: 'Turkey wrap',
      meal: 'Dinner',
      loggedAt: '2026-10-20T23:30:00.000Z',
      ingredients: ['turkey', 'tortilla'],
    });

    expect(lastCard().card).toMatchObject({
      type: 'draft_food',
      food: 'Turkey wrap',
      meal: 'Dinner',
      loggedAt: '2026-10-20T23:30:00.000Z',
      ingredients: ['turkey', 'tortilla'],
      status: 'saved',
    });
    expect(useChatStore.getState().toast?.message).toBe(SAVED_TOAST);
  });

  it('marks the draft as failed when saving errors', async () => {
    mockCreateFoodLog.mockRejectedValueOnce(new Error('offline'));
    await useChatStore.getState().send('I had a turkey sandwich around 1');
    await useChatStore.getState().send('Yes, gluten-free bread');

    await useChatStore.getState().saveDraft(lastCard().id);

    expect(lastCard().card).toMatchObject({ type: 'draft_food', status: 'error' });
  });

  it('keeps a symptom entry as a draft until the user saves it', async () => {
    await useChatStore.getState().send('Felt bloated after lunch, maybe a 4');
    await useChatStore.getState().send('Around 2 PM');

    expect(mockCreateSymptomLog).not.toHaveBeenCalled();
    expect(lastCard().card).toMatchObject({ type: 'symptom_entry', status: 'draft' });

    await useChatStore.getState().saveSymptom(lastCard().id);

    expect(mockCreateSymptomLog).toHaveBeenCalledWith(
      expect.objectContaining({ symptom_id: 'symptom-1', intensity: 4, username: 'nicole' })
    );
    expect(lastCard().card).toMatchObject({ type: 'symptom_entry', status: 'saved' });
    expect(useChatStore.getState().toast?.message).toBe(SAVED_TOAST);
  });

  it('saves a symptom in a new place as a new symptom named like the symptom form does', async () => {
    const addSymptom = jest.fn().mockResolvedValue('symptom-2');
    useBankStore.setState({ addSymptom } as Partial<ReturnType<typeof useBankStore.getState>>);
    useChatStore.setState({
      items: [
        {
          id: 'sym-new',
          type: 'card',
          card: {
            type: 'symptom_entry',
            status: 'draft',
            feeling: 'Bloating',
            where: 'Head',
            intensity: 3,
            startedAt: '2026-06-15T14:00:00.000Z',
          },
        } as ThreadItem,
      ],
    });

    await useChatStore.getState().saveSymptom('sym-new');

    expect(addSymptom).toHaveBeenCalledWith('Bloating — Head', 'Head', 'Bloating');
    expect(mockCreateSymptomLog).toHaveBeenCalledWith(expect.objectContaining({ symptom_id: 'symptom-2' }));
  });

  it('refreshes a symptom card with the values saved from Edit', () => {
    useChatStore.setState({
      items: [
        {
          id: 'sym-1',
          type: 'card',
          card: {
            type: 'symptom_entry',
            feeling: 'Bloating',
            where: 'Stomach',
            intensity: 4,
            startedAt: '2026-10-20T18:00:00.000Z',
            status: 'draft',
          },
        },
      ],
    });

    useChatStore.getState().markSymptomSaved('sym-1', {
      feeling: 'Cramping',
      where: 'Abdomen',
      intensity: 6,
      startedAt: '2026-10-20T19:30:00.000Z',
    });

    expect(lastCard().card).toMatchObject({
      type: 'symptom_entry',
      feeling: 'Cramping',
      where: 'Abdomen',
      intensity: 6,
      startedAt: '2026-10-20T19:30:00.000Z',
      status: 'saved',
    });
  });

  it('saves a draft food with the ingredients list when the card includes one', async () => {
    const bank = useBankStore.getState();
    const addFood = jest.fn().mockResolvedValue('food-new');
    useBankStore.setState({
      foods: [],
      fetchFoods: jest.fn().mockResolvedValue(undefined),
      addFood,
    } as Partial<ReturnType<typeof useBankStore.getState>>);
    useChatStore.setState({
      items: [
        {
          id: 'draft-1',
          type: 'card',
          card: {
            type: 'draft_food',
            food: 'Kale salad',
            meal: 'Lunch',
            loggedAt: '2026-10-20T17:00:00.000Z',
            ingredients: ['kale', 'lemon'],
            status: 'draft',
          },
        },
      ],
    });

    try {
      await useChatStore.getState().saveDraft('draft-1');
      expect(addFood).toHaveBeenCalledWith('Kale salad', ['kale', 'lemon']);
    } finally {
      useBankStore.setState({ foods: bank.foods, fetchFoods: bank.fetchFoods, addFood: bank.addFood });
    }
  });

  it('records a recipe decision without a follow-up reply', async () => {
    await useChatStore.getState().send('I only have 20 minutes');
    const before = useChatStore.getState().items.length;

    useChatStore.getState().decideRecipe(lastCard().id, 'used');

    expect(lastCard().card).toMatchObject({ type: 'recipe', decision: 'used' });
    expect(useChatStore.getState().items).toHaveLength(before);
  });
});
