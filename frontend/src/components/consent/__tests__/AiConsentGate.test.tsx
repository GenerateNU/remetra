import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useAuth } from '@clerk/expo';
import { authService } from '../../../api/auth_service';
import { apiClient } from '../../../api/client';
import { useAiConsentStore } from '../../../store/aiConsentStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useDinnerStore } from '../../../store/dinnerStore';
import { AiConsentGate } from '../AiConsentGate';
import { AI_BENEFITS, AI_DATA_DISCLOSURE } from '../AiConsentSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@clerk/expo', () => ({ useAuth: jest.fn(() => ({ isSignedIn: true })) }));
jest.mock('../../../api/auth_service', () => ({ authService: { giveAiConsent: jest.fn() } }));

const giveAiConsent = authService.giveAiConsent as jest.Mock;
const ME = { username: 'ellie', email: 'e@x.co', disease: [], created_at: '2026-12-01T00:00:00Z' };

function signedIn({ consentedAt = null as string | null, onboarded = true } = {}) {
  useAuthStore.setState((s) => ({
    hasCompletedOnboarding: onboarded,
    isSigningIn: false,
    user: { ...s.user, name: 'ellie', aiConsentAt: consentedAt },
  }));
}

beforeEach(() => {
  jest.clearAllMocks();
  (useAuth as jest.Mock).mockReturnValue({ isSignedIn: true });
  useAiConsentStore.setState({ visible: false, promptedThisLaunch: false, turnedOff: false });
  useDinnerStore.setState({ reason: null });
});

describe('AiConsentGate', () => {
  it('asks a signed-in user who hasn’t agreed, leading with the benefits and saying what goes to Gemini', () => {
    signedIn();

    render(<AiConsentGate />);

    expect(screen.getByText('Get more from Remetra')).toBeTruthy();
    for (const { title, detail } of AI_BENEFITS) {
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByText(detail)).toBeTruthy();
    }
    expect(screen.getByText(AI_DATA_DISCLOSURE)).toBeTruthy();
    expect(AI_DATA_DISCLOSURE).toMatch(/Google Gemini/);
    expect(AI_DATA_DISCLOSURE).toMatch(/never sent/);
  });

  it('doesn’t ask on launch someone who turned AI off in Profile', () => {
    signedIn();
    useAiConsentStore.setState({ turnedOff: true });

    render(<AiConsentGate />);

    expect(useAiConsentStore.getState().visible).toBe(false);
  });

  it('doesn’t ask someone who already agreed', () => {
    signedIn({ consentedAt: '2026-12-20T10:00:00Z' });

    render(<AiConsentGate />);

    expect(screen.queryByText('Get more from Remetra')).toBeNull();
  });

  it('waits until onboarding is done', () => {
    signedIn({ onboarded: false });

    render(<AiConsentGate />);

    expect(screen.queryByText('Get more from Remetra')).toBeNull();
  });

  it('doesn’t ask when signed out', () => {
    (useAuth as jest.Mock).mockReturnValue({ isSignedIn: false });
    signedIn();

    render(<AiConsentGate />);

    expect(screen.queryByText('Get more from Remetra')).toBeNull();
  });

  it('saves consent on Agree and closes', async () => {
    signedIn();
    giveAiConsent.mockResolvedValue({ ...ME, ai_consent_at: '2026-12-22T12:00:00Z' });
    render(<AiConsentGate />);

    fireEvent.press(screen.getByLabelText('Turn on AI features'));

    await waitFor(() => expect(useAiConsentStore.getState().visible).toBe(false));
    expect(giveAiConsent).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().user.aiConsentAt).toBe('2026-12-22T12:00:00Z');
    expect(useAiConsentStore.getState().turnedOff).toBe(false);
  });

  it('reloads tonight’s dinner when it was waiting on consent', async () => {
    signedIn();
    const loadDinner = jest.fn().mockResolvedValue(undefined);
    useDinnerStore.setState({ reason: 'no_ai_consent', loadDinner });
    giveAiConsent.mockResolvedValue({ ...ME, ai_consent_at: '2026-12-22T12:00:00Z' });
    render(<AiConsentGate />);

    fireEvent.press(screen.getByLabelText('Turn on AI features'));

    await waitFor(() => expect(loadDinner).toHaveBeenCalled());
  });

  it('keeps the sheet open with a message when saving fails', async () => {
    signedIn();
    giveAiConsent.mockRejectedValue(new Error('offline'));
    render(<AiConsentGate />);

    fireEvent.press(screen.getByLabelText('Turn on AI features'));

    expect(await screen.findByText(/Couldn’t save your choice/)).toBeTruthy();
    expect(useAiConsentStore.getState().visible).toBe(true);
  });

  it('Not now closes it for this launch without saving anything', () => {
    signedIn();
    render(<AiConsentGate />);

    fireEvent.press(screen.getByLabelText('Not now'));

    expect(useAiConsentStore.getState().visible).toBe(false);
    expect(useAiConsentStore.getState().promptedThisLaunch).toBe(true);
    expect(giveAiConsent).not.toHaveBeenCalled();
  });

  it('opens again when the backend refuses an AI request for lack of consent', async () => {
    signedIn();
    render(<AiConsentGate />);
    fireEvent.press(screen.getByLabelText('Not now'));

    const refused = {
      response: { status: 403, data: { detail: 'ai_consent_required' } },
      isAxiosError: true,
    };
    const rejected = (apiClient.interceptors.response as any).handlers[0].rejected;
    await act(async () => {
      await expect(rejected(refused)).rejects.toBe(refused);
    });

    expect(useAiConsentStore.getState().visible).toBe(true);
  });
});
