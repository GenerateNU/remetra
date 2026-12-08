import { apiClient, ApiError } from './client';
import { deviceTimeZone } from '../utils/timezone';
import type { FoodLogResponse } from './food_log_service';
import type { SymptomLogResponse } from './symptom_log_service';

export type DayStatus = 'complete' | 'food_only' | 'symptoms_only' | 'empty';

export interface CalendarDayResponse {
  date: string; // YYYY-MM-DD in the user's local timezone
  food_count: number;
  symptom_count: number;
  has_health_data: boolean;
  status: DayStatus; // decided by the backend; the app only displays it
}

export interface CalendarMonthResponse {
  month: string; // YYYY-MM
  days: CalendarDayResponse[]; // one per day of the month, in order
  current_streak: number; // over the user's whole history, not just this month
  longest_streak: number;
}

export interface DayLogsResponse {
  date: string;
  food_logs: FoodLogResponse[]; // oldest first
  symptom_logs: SymptomLogResponse[];
  /** Logs at or before this time are already in the user's results and can't be changed. Null until the first nightly run. */
  locked_before: string | null;
}

export const calendarService = {

  // get_calendar_month()
  async getMonth(month: string): Promise<CalendarMonthResponse> {
    try {
      const { data } = await apiClient.get<CalendarMonthResponse>('/calendar/month', {
        params: { month, tz: deviceTimeZone() },
      });
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? `Failed to load calendar for ${month}`);
    }
  },

  // get_calendar_day()
  async getDayLogs(day: string): Promise<DayLogsResponse> {
    try {
      const { data } = await apiClient.get<DayLogsResponse>('/calendar/day', {
        params: { date: day, tz: deviceTimeZone() },
      });
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? `Failed to load logs for ${day}`);
    }
  },
};
