import { apiClient, ApiError } from './client';

// Mirrors backend/schemas/weekly_results.py from the weekly results screen.
// Labels only: the backend never sends confidence numbers.
export type WeeklyLabel = 'looks_fine' | 'likely_trigger' | 'still_learning';

export type ComponentCategory = 'fodmap' | 'protein_allergen' | 'food_chemical' | 'meal_property';

/** One component behind a label, with its taxonomy text. */
export interface LabelMember {
  slug: string;
  display_name: string;
  category: ComponentCategory | string;
  definition: string | null;
}

export interface WeeklyLabelItem {
  id: string;
  display_name: string;
  is_group: boolean;
  member_slugs: string[];
  members: LabelMember[];
  label: WeeklyLabel;
}

export interface WeeklyResultsResponse {
  likely_trigger: WeeklyLabelItem[];
  still_learning: WeeklyLabelItem[];
  looks_fine: WeeklyLabelItem[];
  no_clear_pattern: boolean;
  groups_checked: number;
  groups_total: number;
  first_meal_at: string | null;
}

export const weeklyResultsService = {
  async getWeekly(): Promise<WeeklyResultsResponse> {
    try {
      const { data } = await apiClient.get<WeeklyResultsResponse>('/results/weekly');
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to fetch weekly results');
    }
  },
};
