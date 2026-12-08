import { apiClient, ApiError } from './client';

export interface IngredientLabelsPayload {
  avoid: string[];
  suspect: string[];
  safe: string[];
}

export const ingredientService = {
  async searchTaxonomy(q: string): Promise<string[]> {
    try {
      const { data } = await apiClient.get<string[]>('/ingredients/search', { params: { q } });
      return data;
    } catch (err: any) {
      const detail = err.response?.data?.detail;
      throw new ApiError(typeof detail === 'string' ? detail : 'Failed to search ingredients');
    }
  },

  // GET /users/me/ingredients/labels -> get_my_ingredient_labels()
  // The onboarding food groups (e.g. "Dairy") each list adds up to, so edit screens can show the same chips
  async getLabels(): Promise<IngredientLabelsPayload> {
    try {
      const { data } = await apiClient.get<IngredientLabelsPayload>('/users/me/ingredients/labels');
      return data;
    } catch (err: any) {
      const detail = err.response?.data?.detail;
      throw new ApiError(typeof detail === 'string' ? detail : 'Failed to load food preferences');
    }
  },

  // PUT /users/me/ingredients/labels -> replace_my_ingredient_labels()
  async replaceLabels(payload: IngredientLabelsPayload): Promise<void> {
    try {
      await apiClient.put('/users/me/ingredients/labels', payload);
    } catch (err: any) {
      const detail = err.response?.data?.detail;
      const message = typeof detail === 'string' ? detail : 'Failed to save food preferences';
      throw new ApiError(message);
    }
  },
};
