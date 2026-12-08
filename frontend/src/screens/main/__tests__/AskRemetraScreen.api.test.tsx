import { fireEvent, render, screen } from '@testing-library/react-native';
import { AskRemetraScreen } from '../AskRemetraScreen';
import { apiClient } from '../../../api/client';
import { useAuthStore } from '../../../store/useAuthStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: { entry: 'insights' } }),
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
jest.mock('../../../api/client', () => ({
  ...jest.requireActual('../../../api/client'),
  apiClient: { post: jest.fn() },
}));

const mockPost = apiClient.post as jest.Mock;

describe('AskRemetraScreen with the chat API (POST /chat, client mocked)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState((state) => ({ user: { ...state.user, name: 'Nicole' } }));
  });

  it('offers the same suggestion chips in live mode', () => {
    render(<AskRemetraScreen />);

    expect(screen.getByText('Explain my latest insight')).toBeTruthy();
    expect(screen.getByText('Summarize my week')).toBeTruthy();
    expect(screen.queryByText('I had a turkey sandwich around 1')).toBeNull();
    expect(screen.queryByText('Understand my insights')).toBeNull();
  });

  it('sends a suggestion to POST /chat and shows the answer', async () => {
    mockPost.mockResolvedValue({
      data: { answer: 'Okay so, your logs don’t show any triggers yet. Keep logging, you’ve got this.', kind: 'answer' },
    });
    render(<AskRemetraScreen />);

    fireEvent.press(screen.getByText('Explain my latest insight'));

    expect(await screen.findByText(/your logs don’t show any triggers yet/)).toBeTruthy();
    expect(screen.getByText('From your insights')).toBeTruthy();
    expect(mockPost).toHaveBeenCalledWith(
      '/chat',
      { question: 'Explain my latest insight' },
      expect.anything()
    );
  });

  it('renders insight and draft cards from a live reply', async () => {
    mockPost.mockResolvedValue({
      data: {
        answer: 'Here’s the entry. Check it and save.',
        kind: 'answer',
        cards: [
          {
            type: 'symptom_entry',
            feeling: 'Bloating',
            where: 'Stomach',
            intensity: 4,
            startedAt: '2026-10-20T18:00:00.000Z',
            status: 'draft',
          },
        ],
        suggestions: ['What can I do next?'],
      },
    });
    render(<AskRemetraScreen />);

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'Felt bloated');
    fireEvent.press(screen.getByLabelText('Send'));

    expect(await screen.findByText('Symptom entry')).toBeTruthy();
    expect(screen.getByText('Bloating')).toBeTruthy();
    expect(screen.getByText('Save to log')).toBeTruthy();
    expect(screen.getByText('What can I do next?')).toBeTruthy();
    expect(screen.queryByText('Saved to today’s log')).toBeNull();
  });

  it('shows a readable message when the chatbot is unavailable', async () => {
    mockPost.mockRejectedValue({ response: { status: 502 } });
    render(<AskRemetraScreen />);

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'Have my symptoms improved?');
    fireEvent.press(screen.getByLabelText('Send'));

    expect(await screen.findByText('Sorry, I couldn’t answer just now. Please try again in a moment.')).toBeTruthy();
  });
});
