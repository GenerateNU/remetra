import { apiClient, ApiError } from '../client';
import { authService } from '../auth_service';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  apiClient: { post: jest.fn(), delete: jest.fn() },
}));

const post = apiClient.post as jest.Mock;
const del = apiClient.delete as jest.Mock;
const ME = { username: 'ellie', email: 'e@x.co', created_at: '2026-12-01T00:00:00Z' };

beforeEach(() => jest.clearAllMocks());

describe('AI consent API', () => {
  it('gives consent with POST /auth/me/ai-consent', async () => {
    post.mockResolvedValue({ data: { ...ME, ai_consent_at: '2026-12-22T12:00:00Z' } });

    const me = await authService.giveAiConsent();

    expect(post).toHaveBeenCalledWith('/auth/me/ai-consent');
    expect(me.ai_consent_at).toBe('2026-12-22T12:00:00Z');
  });

  it('withdraws consent with DELETE /auth/me/ai-consent', async () => {
    del.mockResolvedValue({ data: { ...ME, ai_consent_at: null } });

    const me = await authService.withdrawAiConsent();

    expect(del).toHaveBeenCalledWith('/auth/me/ai-consent');
    expect(me.ai_consent_at).toBeNull();
  });

  it.each([
    ['giveAiConsent', post],
    ['withdrawAiConsent', del],
  ] as const)('%s turns a failure into an ApiError', async (method, mock) => {
    mock.mockRejectedValue({ response: { status: 500 } });

    await expect(authService[method]()).rejects.toBeInstanceOf(ApiError);
  });
});
