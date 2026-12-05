export interface FoodItem {
  id: string;
  name: string;
  ingredients: string[];
}

export interface SymptomItem {
  id: string;
  name: string;
  location: string;
  sensation: string;
}

export interface FoodLogEntry {
  type: "food";
  foodId: string;
  name: string;
  ingredients: string[];
  servings: number;
  timestamp: Date;
  logId?: string; // the created food log, so it can be undone
}

export interface SymptomLogEntry {
  type: "symptom";
  symptomId: string;
  name: string;
  location: string;
  sensation: string;
  intensity: number; // 1-10
  timestamp: Date;
  durationMinutes: number | null;
  logId?: string; // the created symptom log, so it can be undone
}

export type LogEntry = FoodLogEntry | SymptomLogEntry;

export type LogType = "food" | "symptom";
export type ModalStep = "select_type" | "food" | "symptom";

/** Opens the food form in "new food" mode with these fields filled in. */
export interface FoodPrefill {
  name: string;
  ingredients: string[];
  timestamp?: Date;
}

/**
 * What the food form starts with when the log modal opens: a saved food already selected, or a new-food prefill.
 * `addExtras` focuses Notes so the user can say what they added to the saved meal this time.
 */
export type FoodLogStart = { food: FoodItem; addExtras?: boolean } | { prefill: FoodPrefill };
