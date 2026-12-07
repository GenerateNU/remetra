import { render, screen, waitFor } from '@testing-library/react-native';
import { AskRemetraScreen } from '../AskRemetraScreen';
import { weeklyResultsService } from '../../../api/weekly_results_service';
import { useAuthStore } from '../../../store/useAuthStore';
import { useChatStore } from '../../../store/useChatStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: { entry: 'weekly_update' } }),
}));
jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-keyboard-controller', () => jest.requireActual('react-native-keyboard-controller/jest'));
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../components/LogEntryModal', () => () => null);
jest.mock('../../../auth/clerkSession', () => ({
  clerkSignIn: jest.fn(),
  clerkSignOut: jest.fn(),
}));
jest.mock('../../../api/chat_service', () => ({
  CHAT_USES_MOCK: false,
  chatService: { createSession: () => ({ send: jest.fn() }) },
}));
jest.mock('../../../api/weekly_results_service', () => ({
  weeklyResultsService: { getWeekly: jest.fn() },
}));

const mockGetWeekly = weeklyResultsService.getWeekly as jest.Mock;

describe('Ask Remetra weekly opening', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState((state) => ({ user: { ...state.user, name: 'Nicole' } }));
    useChatStore.getState().start();
  });

  it('shows typing instead of the start greeting while weekly results load', async () => {
    let resolveWeekly: (value: unknown) => void = () => {};
    mockGetWeekly.mockImplementation(() => new Promise((resolve) => { resolveWeekly = resolve; }));

    render(<AskRemetraScreen />);

    expect(screen.queryByText(/what would help today/)).toBeNull();
    expect(screen.getByLabelText('Remetra is typing')).toBeTruthy();

    resolveWeekly({
      likely_trigger: [],
      looks_fine: [],
      still_learning: [],
      no_clear_pattern: false,
      groups_checked: 0,
      groups_total: 0,
      first_meal_at: null,
    });

    expect(await screen.findByText(/Your first results are on the way/)).toBeTruthy();
    expect(screen.queryByLabelText('Remetra is typing')).toBeNull();
  });

  it('does not offer the start chips when the weekly update fails to load', async () => {
    mockGetWeekly.mockRejectedValue(new Error('offline'));

    render(<AskRemetraScreen />);

    await waitFor(() => {
      expect(screen.getByText('I couldn’t load your weekly update. Please try again in a moment.')).toBeTruthy();
    });
    expect(screen.queryByText('Explain my latest insight')).toBeNull();
  });
});
