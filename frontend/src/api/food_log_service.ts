import { apiClient, ApiError } from './client';

export interface CreateFoodLogPayload {
  food_id: string; 
  quantity?: string;
  timestamp: string; 
  notes?: string;
  username: string;
}

export interface UpdateFoodLogPayload {
  quantity?: string;
  timestamp?: string;
  notes?: string | null; // null clears them
}

export interface FoodLogResponse {
  id: string; 
  food_id: string;
  quantity: string | null;
  timestamp: string;
  notes: string | null;
  username: string;
  created_at: string;
}

// Lets other parts of the app react to a new meal (e.g. schedule the lock-screen check-in)
// without the logging screens knowing about them.
type FoodLoggedListener = (log: FoodLogResponse) => void;
const foodLoggedListeners = new Set<FoodLoggedListener>();

export function onFoodLogged(listener: FoodLoggedListener): () => void {
  foodLoggedListeners.add(listener);
  return () => foodLoggedListeners.delete(listener);
}

// service functions

export const foodLogService = {

  // create_food_log()
  async createFoodLog(payload: CreateFoodLogPayload): Promise<FoodLogResponse> {
    try {
      const { data } = await apiClient.post<FoodLogResponse>('/food-log/', payload);
      foodLoggedListeners.forEach((listener) => listener(data));
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to create food log');
    }
  },

  // get_my_food_logs()
  async getMyFoodLogs(): Promise<FoodLogResponse[]> {
    try {
      const { data } = await apiClient.get<FoodLogResponse[]>('/food-log/user/me');
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to fetch food logs');
    }
  },

  // update_food_log()
  async updateFoodLog(foodLogId: string, payload: UpdateFoodLogPayload): Promise<FoodLogResponse> {
    try {
      const { data } = await apiClient.put<FoodLogResponse>(`/food-log/${foodLogId}`, payload);
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? `Failed to update food log ${foodLogId}`, err.response?.status);
    }
  },

  // get_food_log()
  async getFoodLogById(foodLogId: string): Promise<FoodLogResponse> {
    try {
      const { data } = await apiClient.get<FoodLogResponse>(`/food-log/${foodLogId}`);
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? `Failed to fetch food log ${foodLogId}`);
    }
  },

  // delete_food_log()
  async deleteFoodLog(foodLogId: string): Promise<FoodLogResponse> {
    try {
      const { data } = await apiClient.delete<FoodLogResponse>(`/food-log/${foodLogId}`);
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? `Failed to delete food log ${foodLogId}`, err.response?.status);
    }
  },
};