import { apiClient, ApiError } from '../client';
import { CHAT_USES_MOCK, chatService } from '../chat_service';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  apiClient: { post: jest.fn() },
}));

const mockPost = apiClient.post as jest.Mock;

describe('chatService (live POST /chat)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('uses the live endpoint unless EXPO_PUBLIC_CHAT_MOCK is set', () => {
    expect(CHAT_USES_MOCK).toBe(false);
  });

  it('posts the question and returns the answer as a text bubble', async () => {
    mockPost.mockResolvedValue({ data: { answer: 'Okay so, real talk: fewer symptom days lately.', kind: 'answer' } });

    const reply = await chatService.createSession().send('Have my symptoms improved?');

    expect(mockPost).toHaveBeenCalledWith('/chat', { question: 'Have my symptoms improved?' }, { timeout: 45000 });
    expect(reply).toEqual({
      kind: 'answer',
      blocks: [{ type: 'text', text: 'Okay so, real talk: fewer symptom days lately.' }],
    });
  });

  it('keeps refused replies as plain text', async () => {
    mockPost.mockResolvedValue({ data: { answer: 'I can’t say whether that food is a trigger.', kind: 'refused' } });

    const reply = await chatService.createSession().send('Is dairy my trigger?');

    expect(reply.kind).toBe('refused');
    expect(reply.blocks).toEqual([{ type: 'text', text: 'I can’t say whether that food is a trigger.' }]);
  });

  it('maps answer, then cards, then suggestions, and skips unknown cards', async () => {
    mockPost.mockResolvedValue({
      data: {
        answer: 'Onion & garlic family showed up in your week 3 update.',
        kind: 'answer',
        cards: [
          { type: 'recipe', title: 'Skip me' },
          { type: 'insight', title: 'Onion & garlic family', evidence: ['Tue · pasta'] },
          {
            type: 'draft_food',
            food: 'Turkey sandwich',
            meal: 'Lunch',
            loggedAt: '2026-10-20T17:00:00.000Z',
            ingredients: ['turkey', 'bread'],
          },
          {
            type: 'symptom_entry',
            feeling: 'Bloating',
            where: 'Stomach',
            intensity: 4,
            startedAt: '2026-10-20T18:00:00.000Z',
            status: 'saved',
          },
        ],
        suggestions: ['Why might this happen?', 'What can I do next?'],
      },
    });

    const reply = await chatService.createSession().send('Explain my latest insight');

    expect(reply.blocks.map((block) => block.type)).toEqual(['text', 'card', 'card', 'card', 'suggestions']);
    expect(reply.blocks[1]).toMatchObject({ type: 'card', card: { type: 'insight', title: 'Onion & garlic family' } });
    expect(reply.blocks[2]).toMatchObject({
      type: 'card',
      card: { type: 'draft_food', ingredients: ['turkey', 'bread'], status: 'draft' },
    });
    expect(reply.blocks[3]).toMatchObject({ type: 'card', card: { type: 'symptom_entry', status: 'draft' } });
    expect(reply.blocks[4]).toEqual({
      type: 'suggestions',
      items: ['Why might this happen?', 'What can I do next?'],
    });
  });

  it('shows emergency replies in the safety banner with the backend text', async () => {
    mockPost.mockResolvedValue({ data: { answer: 'Please call 911 now.', kind: 'emergency' } });

    const reply = await chatService.createSession().send('I can’t breathe');

    expect(reply.kind).toBe('emergency');
    expect(reply.blocks).toEqual([
      {
        type: 'card',
        card: expect.objectContaining({ type: 'safety', body: 'Please call 911 now.', phoneNumber: '911' }),
      },
    ]);
  });

  it.each([
    [{ response: { status: 401 } }, 'Your session has expired. Sign in again to keep chatting.'],
    [{ response: { status: 422 } }, 'That message is too long. Try asking in fewer words.'],
    [{ response: { status: 403, data: { detail: 'ai_consent_required' } } }, 'Ask Remetra uses AI. Agree to the AI features to start asking questions.'],
    [{ response: { status: 403, data: { detail: 'Forbidden' } } }, 'Your session has expired. Sign in again to keep chatting.'],
    [{ response: { status: 429 } }, 'You’ve asked a lot of questions this hour. Take a breather and try again a bit later.'],
    [{ response: { status: 502, data: { detail: 'Chatbot service is unavailable' } } }, 'Sorry, I couldn’t answer just now. Please try again in a moment.'],
    [{ message: 'Network Error' }, 'I can’t reach Remetra right now. Check your connection and try again.'],
  ])('turns %j into a readable error', async (error, message) => {
    mockPost.mockRejectedValue(error);

    const sent = chatService.createSession().send('hi');

    await expect(sent).rejects.toBeInstanceOf(ApiError);
    await expect(sent).rejects.toThrow(message);
  });
});
