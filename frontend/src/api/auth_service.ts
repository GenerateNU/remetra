import { apiClient, ApiError } from './client';

export interface MeResponse {
  username: string;
  email: string;
  dob?: string | null;
  disease?: string[] | null;
  weight?: number | null;
  gender?: string | null;
  medication?: string[] | null;
  timezone?: string | null;
  /** When they agreed to their data going to Google Gemini for the AI features; null until they do. */
  ai_consent_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface UserUpdatePayload {
  dob?: string;
  gender?: string;
  weight?: number;
  disease?: string[];
  medication?: string[];
  timezone?: string | null;
}

export const authService = {
  // GET /auth/me -> get_current_user()
  async getMe(): Promise<MeResponse> {
    try {
      const { data } = await apiClient.get('/auth/me');
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to fetch user profile');
    }
  },

  // PUT /auth/me -> update_profile()
  async updateProfile(payload: UserUpdatePayload): Promise<MeResponse> {
    try {
      const { data } = await apiClient.put('/auth/me', payload);
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to update profile');
    }
  },

  // POST /auth/me/ai-consent -> give_ai_consent()
  async giveAiConsent(): Promise<MeResponse> {
    try {
      const { data } = await apiClient.post('/auth/me/ai-consent');
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to save your choice');
    }
  },

  // DELETE /auth/me/ai-consent -> withdraw_ai_consent()
  async withdrawAiConsent(): Promise<MeResponse> {
    try {
      const { data } = await apiClient.delete('/auth/me/ai-consent');
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to save your choice');
    }
  },
};
