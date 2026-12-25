import { apiClient, ApiError } from './client';

export type CheckInChoice = 'good' | 'okay' | 'not_great';
export type CheckInSource = 'notification' | 'in_app';

export interface CreateCheckInPayload {
  choice: CheckInChoice;
  checked_in_at?: string; // ISO time with offset; defaults to now on the server
  food_log_id?: string | null;
  source?: CheckInSource;
}

export interface CheckInResponse {
  id: string;
  choice: CheckInChoice;
  checked_in_at: string;
  food_log_id: string | null;
  source: CheckInSource;
}

export interface MealFollowUpResponse {
  should_schedule: boolean;
  fire_at: string;
  title: string;
  body: string;
  data: { log_type: 'symptom'; food_log_id: string };
}

/** An error that also says whether retrying could help: no `status` means the server wasn't reached. */
export class CheckInSaveError extends ApiError {}

export const checkInService = {
  // create_check_in()
  async createCheckIn(payload: CreateCheckInPayload): Promise<CheckInResponse> {
    try {
      const { data } = await apiClient.post<CheckInResponse>('/check-ins', payload);
      return data;
    } catch (err: any) {
      throw new CheckInSaveError(err.response?.data?.detail ?? 'Failed to save check-in', err.response?.status);
    }
  },

  // list_check_ins(): the day's check-ins on the user's clock, oldest first
  async listCheckIns(date: string, tz: string): Promise<CheckInResponse[]> {
    try {
      const { data } = await apiClient.get<CheckInResponse[]>('/check-ins', { params: { date, tz } });
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to load check-ins');
    }
  },

  // get_meal_follow_up(): when to ask how a meal went
  async getMealFollowUp(foodLogId: string): Promise<MealFollowUpResponse> {
    try {
      const { data } = await apiClient.get<MealFollowUpResponse>(`/meal-follow-ups/${foodLogId}`);
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to load meal follow-up');
    }
  },
};
