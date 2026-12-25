import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { AskRemetraScreen } from '../AskRemetraScreen';
import { useAuthStore } from '../../../store/useAuthStore';
import type { AskEntry } from '../../../types/chat';

const mockGoBack = jest.fn();
let mockEntry: AskEntry | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: mockEntry ? { entry: mockEntry } : undefined }),
}));
jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => ({ goBack: mockGoBack }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-keyboard-controller', () => jest.requireActual('react-native-keyboard-controller/jest'));
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../components/LogEntryModal', () => {
  const { Pressable, Text } = require('react-native');
  return function MockLogEntryModal({
    visible,
    foodPrefill,
    symptomPrefill,
    onLogEntry,
  }: {
    visible: boolean;
    foodPrefill?: { name: string; ingredients: string[] };
    symptomPrefill?: { feeling: string; location: string; intensity: number };
    onLogEntry: (entry: unknown) => void;
  }) {
    if (!visible) return null;
    if (symptomPrefill) {
      return (
        <Text>{`Symptom form ${symptomPrefill.feeling} ${symptomPrefill.location} ${symptomPrefill.intensity}`}</Text>
      );
    }
    if (foodPrefill) {
      // "Log at 7 PM" stands in for saving the form with the time changed to 7 PM today
      const logAtSeven = () => {
        const timestamp = new Date();
        timestamp.setHours(19, 0, 0, 0);
        onLogEntry({ type: 'food', foodId: 'f1', name: foodPrefill.name, ingredients: foodPrefill.ingredients, servings: 1, timestamp });
      };
      return (
        <>
          <Text>{`Food form ${foodPrefill.name} [${foodPrefill.ingredients.join('|')}]`}</Text>
          <Pressable onPress={logAtSeven}>
            <Text>Log at 7 PM</Text>
          </Pressable>
        </>
      );
    }
    return null;
  };
});
jest.mock('../../../auth/clerkSession', () => ({
  clerkSignIn: jest.fn(),
  clerkSignOut: jest.fn(),
}));
jest.mock('../../../api/chat_service', () => {
  const { createMockChatEngine } = jest.requireActual('../../../api/mock_chat_engine');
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

describe('AskRemetraScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEntry = undefined;
    useAuthStore.setState((state) => ({ user: { ...state.user, name: 'nicole_k22', firstName: 'Nicole' } }));
  });

  it('shows the start state with the greeting and suggestion chips', () => {
    render(<AskRemetraScreen />);

    expect(
      screen.getByText('Hi Nicole, what would help today? I answer using your own logs, insights and recipes.')
    ).toBeTruthy();
    expect(screen.getByText('Explain my latest insight')).toBeTruthy();
    expect(screen.getByText('Help me plan meals')).toBeTruthy();
    expect(screen.getByPlaceholderText('Message')).toBeTruthy();
    expect(screen.queryByText('Understand my insights')).toBeNull();
    expect(screen.queryByText('About: Lemon herb salmon')).toBeNull();
    expect(screen.queryByText(/nicole_k22/)).toBeNull();
  });

  it('says hi without a name, never the username, when there is no first name', () => {
    useAuthStore.setState((state) => ({ user: { ...state.user, firstName: null } }));
    render(<AskRemetraScreen />);

    expect(screen.getByText(/^Hi, what would help today\?/)).toBeTruthy();
    expect(screen.queryByText(/nicole_k22/)).toBeNull();
  });

  it('sends a suggestion and renders the insight card', async () => {
    render(<AskRemetraScreen />);

    fireEvent.press(screen.getByText('Explain my latest insight'));

    expect(await screen.findByText('Onion & garlic family')).toBeTruthy();
    // Once as the sent message, once as the chip that stays at the top
    expect(screen.getAllByText('Explain my latest insight')).toHaveLength(2);
    expect(screen.getByText('What can I do next?')).toBeTruthy();
  });

  it('keeps the greeting and starter chips at the top after a question is sent', async () => {
    render(<AskRemetraScreen />);

    fireEvent.press(screen.getByText('Explain my latest insight'));
    await screen.findByText('Onion & garlic family');

    expect(screen.getByText(/what would help today/)).toBeTruthy();
    for (const starter of ['What can I eat tonight?', 'Summarize my week', 'Help me plan meals']) {
      expect(screen.getByText(starter)).toBeTruthy();
    }
  });

  it('sends typed messages from the composer and shows the safety banner (screen 11)', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    render(<AskRemetraScreen />);

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'My lips are swelling after lunch');
    fireEvent.press(screen.getByLabelText('Send'));

    fireEvent.press(await screen.findByText('Call emergency services'));
    expect(openURL).toHaveBeenCalledWith('tel:911');
  });

  it('uses the log context chip from the Log tab entry', async () => {
    mockEntry = 'log';
    render(<AskRemetraScreen />);

    fireEvent.changeText(screen.getByPlaceholderText('Message'), 'I had a turkey sandwich around 1');
    fireEvent.press(screen.getByLabelText('Send'));

    expect(await screen.findByText('From your logs')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText(/Was it on gluten-free bread\?/)).toBeTruthy();
    });
  });

  it('renders every reply card from the designs (screens 03–10)', async () => {
    render(<AskRemetraScreen />);
    const ask = async (message: string, expected: string | RegExp) => {
      fireEvent.changeText(screen.getByLabelText('Message Remetra'), message);
      fireEvent.press(screen.getByLabelText('Send'));
      expect(await screen.findByText(expected)).toBeTruthy();
    };

    await ask('Have my symptoms improved?', 'Your last 4 weeks · Sep 30 to Oct 26');
    await ask('I only have 20 minutes', 'Lemon herb salmon, 20-minute version');
    fireEvent.press(screen.getByText('Use this version'));
    expect(screen.queryByText('Keep original')).toBeNull();
    await ask('What could I order at a Thai place?', 'Good options to ask about');
    await ask('I had a turkey sandwich around 1', /Was it on gluten-free bread\?/);
    await ask('Yes, gluten-free bread', 'Food entry');
    await ask('Felt bloated after lunch, maybe a 4', /About what time did it start\?/);
    await ask('Around 2 PM', 'Symptom entry');
    await ask('Summarize my last month for my dietitian', 'Sep 30 to Oct 24');
    await ask('Add shrimp to tonight’s dinner', 'Add a soft-boiled egg');
    await ask('Is spicy food my trigger?', 'Sunday morning');
    await ask('How likely is it that garlic is the problem?', /I don’t share percentages/);
  });

  it('keeps a symptom draft until Edit opens the form filled in', async () => {
    render(<AskRemetraScreen />);

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'Felt bloated after lunch, maybe a 4');
    fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText(/About what time did it start/)).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'Around 2 PM');
    fireEvent.press(screen.getByLabelText('Send'));

    expect(await screen.findByText('Save to log')).toBeTruthy();
    expect(screen.queryByText('Saved to today’s log')).toBeNull();

    fireEvent.press(screen.getByText('Edit'));

    expect(await screen.findByText('Symptom form Bloating Stomach 4')).toBeTruthy();
  });

  it('opens a food draft in the log form, splitting ingredients from the name', async () => {
    render(<AskRemetraScreen />);

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'I had a turkey sandwich around 1');
    fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText(/Was it on gluten-free bread/)).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'Yes, gluten-free bread');
    fireEvent.press(screen.getByLabelText('Send'));

    fireEvent.press(await screen.findByText('Edit'));

    expect(await screen.findByText('Food form Turkey sandwich, gluten-free bread [turkey sandwich|gluten-free bread]')).toBeTruthy();
  });

  it('relabels the meal when Edit saves a food at a different time', async () => {
    render(<AskRemetraScreen />);

    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'I had a turkey sandwich around 1');
    fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText(/Was it on gluten-free bread/)).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Message Remetra'), 'Yes, gluten-free bread');
    fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText(/^Lunch · /)).toBeTruthy();

    fireEvent.press(await screen.findByText('Edit'));
    fireEvent.press(await screen.findByText('Log at 7 PM'));

    expect(await screen.findByText('Dinner · 7:00 PM')).toBeTruthy();
    expect(screen.queryByText(/^Lunch · /)).toBeNull();
  });

  it('opens straight into the weekly update message', () => {
    mockEntry = 'weekly_update';
    render(<AskRemetraScreen />);

    expect(
      screen.getByText(
        'Your week 3 update is ready. Onion & garlic family is now a likely trigger, and six food groups look fine. Want me to walk you through it?'
      )
    ).toBeTruthy();
    expect(screen.getByText('Walk me through it')).toBeTruthy();
    expect(screen.queryByText('One new likely trigger and six groups that look fine')).toBeNull();
  });

  it('goes back from the top bar', () => {
    render(<AskRemetraScreen />);

    fireEvent.press(screen.getByLabelText('Back'));

    expect(mockGoBack).toHaveBeenCalled();
  });
});
