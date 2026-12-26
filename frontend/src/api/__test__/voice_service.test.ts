import { apiClient, ApiError } from '../client';
import { voiceParseService, voiceErrorMessage, VOICE_PARSE_FAILED } from '../voice_service';

const postSpy = jest.spyOn(apiClient, 'post');

const httpError = (status: number) => ({ response: { status, data: { detail: 'x' } } });

afterEach(() => {
  postSpy.mockReset();
});

afterAll(() => {
  postSpy.mockRestore();
});

describe('voiceErrorMessage', () => {
  test('400 means the audio was empty', () => {
    expect(voiceErrorMessage(httpError(400))).toBe("We didn't catch any audio. Try recording again.");
  });

  test('413 means the recording was too long', () => {
    expect(voiceErrorMessage(httpError(413))).toBe('That recording is too long. Try a shorter voice note.');
  });

  test('429 means the hourly voice limit was hit', () => {
    expect(voiceErrorMessage(httpError(429))).toBe(
      "You've used voice logging a lot this hour. Try again later, or type your meal instead.",
    );
  });

  test('502 means the backend could not parse the audio', () => {
    expect(voiceErrorMessage(httpError(502))).toBe(VOICE_PARSE_FAILED);
  });

  test('403 ai_consent_required asks for AI consent', () => {
    const refused = { response: { status: 403, data: { detail: 'ai_consent_required' } } };
    expect(voiceErrorMessage(refused)).toBe(
      'Say it uses AI. Agree to the AI features to log by voice, or type your meal instead.',
    );
  });

  test('a timeout is reported as a connection problem', () => {
    expect(voiceErrorMessage({ code: 'ECONNABORTED' })).toBe(
      "Couldn't reach the server. Check your connection.",
    );
  });

  test('a request with no response is reported as a connection problem', () => {
    expect(voiceErrorMessage(new Error('Network Error'))).toBe(
      "Couldn't reach the server. Check your connection.",
    );
  });

  test('any other status falls back to a generic message', () => {
    expect(voiceErrorMessage(httpError(500))).toBe('Something went wrong processing your recording.');
  });
});

describe('voiceParseService.parseVoice', () => {
  test('uploads the recording as multipart form data and returns the parse', async () => {
    const parsed = { transcript: 'I had toast with butter', name: 'Toast', ingredients: ['bread', 'butter'] };
    postSpy.mockResolvedValue({ data: parsed });
    const appendSpy = jest.spyOn(FormData.prototype, 'append');

    const result = await voiceParseService.parseVoice('file:///tmp/voice.m4a');

    expect(result).toEqual(parsed);
    const [url, body, config] = postSpy.mock.calls[0];
    expect(url).toBe('/voice/parse');
    expect(body).toBeInstanceOf(FormData);
    expect(appendSpy).toHaveBeenCalledWith(
      'file',
      expect.objectContaining({ uri: 'file:///tmp/voice.m4a', type: 'audio/mp4' }),
    );
    appendSpy.mockRestore();
    expect(config?.headers).toEqual(expect.objectContaining({ 'Content-Type': 'multipart/form-data' }));
    expect(config?.timeout).toBeGreaterThan(10000);
  });

  test('keeps a parse that has only ingredients', async () => {
    postSpy.mockResolvedValue({ data: { transcript: 'rice', name: '', ingredients: ['rice'] } });

    await expect(voiceParseService.parseVoice('file:///x.m4a')).resolves.toEqual(
      expect.objectContaining({ ingredients: ['rice'] }),
    );
  });

  test('rejects a successful response with nothing usable in it', async () => {
    postSpy.mockResolvedValue({ data: { transcript: '', name: '   ', ingredients: [] } });

    const call = voiceParseService.parseVoice('file:///x.m4a');

    await expect(call).rejects.toBeInstanceOf(ApiError);
    await expect(call).rejects.toThrow(VOICE_PARSE_FAILED);
  });

  test.each([
    [httpError(400), "We didn't catch any audio. Try recording again."],
    [httpError(502), VOICE_PARSE_FAILED],
    [{ code: 'ECONNABORTED' }, "Couldn't reach the server. Check your connection."],
  ])('turns a failed request into an ApiError with a readable message', async (err, message) => {
    postSpy.mockRejectedValue(err);

    const call = voiceParseService.parseVoice('file:///x.m4a');

    await expect(call).rejects.toBeInstanceOf(ApiError);
    await expect(call).rejects.toThrow(message);
  });
});
