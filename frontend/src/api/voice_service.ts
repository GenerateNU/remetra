import { apiClient, ApiError, isAiConsentRequired } from './client';

export interface VoiceParseResponse {
  transcript: string; 
  name: string;
  ingredients: string[];
}

export const VOICE_PARSE_FAILED = "We couldn't understand that. Try recording again.";

export function voiceErrorMessage(err: any): string {
    if (err?.code === 'ECONNABORTED' || !err?.response) {
      return "Couldn't reach the server. Check your connection.";
    }

    if (isAiConsentRequired(err)) {
        return 'Say it uses AI. Agree to the AI features to log by voice, or type your meal instead.';
    }

    switch (err.response?.status) {
        case 400:
            return "We didn't catch any audio. Try recording again.";
        case 413:
            return 'That recording is too long. Try a shorter voice note.';
        case 429:
            return "You've used voice logging a lot this hour. Try again later, or type your meal instead.";
        case 502:
            return VOICE_PARSE_FAILED;
    }
    return 'Something went wrong processing your recording.';
}

export const voiceParseService = {
  // parseVoice()
  async parseVoice(uri: string): Promise<VoiceParseResponse> {
    const formData = new FormData();
    formData.append('file', { uri, name: 'voice.m4a', type: 'audio/mp4' } as any);
    
    let data: VoiceParseResponse;
    try {
      ({ data } = await apiClient.post<VoiceParseResponse>('/voice/parse', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 30000,
      }));
    } catch (err: any) {
      throw new ApiError(voiceErrorMessage(err));
    }
    if (!data.name.trim() && data.ingredients.length === 0) {
      throw new ApiError(VOICE_PARSE_FAILED);
    }
    return data;

  },

};