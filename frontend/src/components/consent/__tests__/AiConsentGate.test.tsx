import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useAuth } from '@clerk/expo';
import { authService } from '../../../api/auth_service';
import { apiClient } from '../../../api/client';
import { useAiConsentStore } from '../../../store/aiConsentStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useDinnerStore } from '../../../store/dinnerStore';
import { AiConsentGate } from '../AiConsentGate';
import { AI_DATA_SENT } from '../AiConsentSheet';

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
  useAiConsentStore.setState({ visible: false, promptedThisLaunch: false });
  useDinnerStore.setState({ reason: null });
});

describe('AiConsentGate', () => {
  it('asks a signed-in user who hasn’t agreed, and says what goes to Gemini', () => {
    signedIn();

    render(<AiConsentGate />);

    expect(screen.getByText('Turn on AI features?')).toBeTruthy();
    for (const line of AI_DATA_SENT) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText(/never sent/)).toBeTruthy();
  });

  it('doesn’t ask someone who already agreed', () => {
    signedIn({ consentedAt: '2026-12-20T10:00:00Z' });

    render(<AiConsentGate />);

    expect(screen.queryByText('Turn on AI features?')).toBeNull();
  });

  it('waits until onboarding is done', () => {
    signedIn({ onboarded: false });

    render(<AiConsentGate />);

    expect(screen.queryByText('Turn on AI features?')).toBeNull();
  });

  it('doesn’t ask when signed out', () => {
    (useAuth as jest.Mock).mockReturnValue({ isSignedIn: false });
    signedIn();

    render(<AiConsentGate />);

    expect(screen.queryByText('Turn on AI features?')).toBeNull();
  });

  it('saves consent on Agree and closes', async () => {
    signedIn();
    giveAiConsent.mockResolvedValue({ ...ME, ai_consent_at: '2026-12-22T12:00:00Z' });
    render(<AiConsentGate />);

    fireEvent.press(screen.getByLabelText('Agree and continue'));

    await waitFor(() => expect(useAiConsentStore.getState().visible).toBe(false));
    expect(giveAiConsent).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().user.aiConsentAt).toBe('2026-12-22T12:00:00Z');
  });

  it('reloads tonight’s dinner when it was waiting on consent', async () => {
    signedIn();
    const loadDinner = jest.fn().mockResolvedValue(undefined);
    useDinnerStore.setState({ reason: 'no_ai_consent', loadDinner });
    giveAiConsent.mockResolvedValue({ ...ME, ai_consent_at: '2026-12-22T12:00:00Z' });
    render(<AiConsentGate />);

    fireEvent.press(screen.getByLabelText('Agree and continue'));

    await waitFor(() => expect(loadDinner).toHaveBeenCalled());
  });

  it('keeps the sheet open with a message when saving fails', async () => {
    signedIn();
    giveAiConsent.mockRejectedValue(new Error('offline'));
    render(<AiConsentGate />);

    fireEvent.press(screen.getByLabelText('Agree and continue'));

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
