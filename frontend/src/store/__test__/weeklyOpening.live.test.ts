import { useChatStore } from '../useChatStore';
import { weeklyResultsService, type WeeklyResultsResponse } from '../../api/weekly_results_service';

jest.mock('../../auth/clerkSession', () => ({
  clerkSignIn: jest.fn(),
  clerkSignOut: jest.fn(),
}));

jest.mock('../../api/chat_service', () => ({
  CHAT_USES_MOCK: false,
  chatService: {
    createSession: () => ({ send: jest.fn() }),
  },
}));

jest.mock('../../api/weekly_results_service', () => ({
  weeklyResultsService: { getWeekly: jest.fn() },
}));

const mockGetWeekly = weeklyResultsService.getWeekly as jest.Mock;

const results: WeeklyResultsResponse = {
  likely_trigger: [
    {
      id: 'onion-garlic',
      display_name: 'Onion & garlic family',
      is_group: true,
      member_slugs: [],
      members: [],
      label: 'likely_trigger',
    },
  ],
  looks_fine: Array.from({ length: 6 }, (_, index) => ({
    id: `fine-${index}`,
    display_name: `Group ${index + 1}`,
    is_group: false,
    member_slugs: [],
    members: [],
    label: 'looks_fine' as const,
  })),
  still_learning: [],
  no_clear_pattern: false,
  groups_checked: 7,
  groups_total: 26,
  first_meal_at: new Date(2026, 10, 22, 12, 0).toISOString(),
};

describe('weekly update opening in live mode', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 6, 15, 0));
    jest.clearAllMocks();
    useChatStore.getState().start();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('loads the week message from weekly results', async () => {
    mockGetWeekly.mockResolvedValue(results);

    useChatStore.getState().start('weekly_update');
    expect(useChatStore.getState().isReplying).toBe(true);

    await Promise.resolve();
    await Promise.resolve();

    const [marker, message, suggestions] = useChatStore.getState().items;
    expect(useChatStore.getState().isReplying).toBe(false);
    expect(marker).toMatchObject({ type: 'marker', marker: { kind: 'day' } });
    expect(message).toMatchObject({
      type: 'text',
      text: expect.stringContaining('Your week 3 update is ready. Onion & garlic family is now a likely trigger'),
    });
    expect(suggestions).toMatchObject({ type: 'suggestions', items: ['Walk me through it', 'Not now'] });
  });

  it('shows a readable message when weekly results fail to load', async () => {
    mockGetWeekly.mockRejectedValue(new Error('offline'));

    useChatStore.getState().start('weekly_update');
    await Promise.resolve();
    await Promise.resolve();

    expect(useChatStore.getState().isReplying).toBe(false);
    expect(useChatStore.getState().items[0]).toMatchObject({
      type: 'text',
      text: 'I couldn’t load your weekly update. Please try again in a moment.',
    });
  });
});
