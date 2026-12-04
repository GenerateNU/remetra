// Sample GET /results/weekly responses, one per screen state. Shapes match the backend; slugs and group ids
// come from backend/data/taxonomy/components.yaml.
import type { LabelMember, WeeklyLabel, WeeklyLabelItem, WeeklyResultsResponse } from '../weekly_results_service';

// First meal about two and a half weeks ago, so the sample header reads like a real user's ("Week 3 update")
const FIRST_MEAL_AT = new Date(Date.now() - 17 * 24 * 60 * 60 * 1000).toISOString();

// Taxonomy text for the slugs used below, copied from components.yaml
const MEMBERS: Record<string, Omit<LabelMember, 'slug'>> = {
  fructans_allium: {
    display_name: 'Onion & garlic family',
    category: 'fodmap',
    definition: 'Fructan carbohydrates from Allium plants: onion, garlic, leek, shallot and scallion bulbs.',
  },
  lactose: {
    display_name: 'Milk sugar (lactose)',
    category: 'fodmap',
    definition: 'The milk sugar lactose, which causes symptoms when the lactase enzyme is low.',
  },
  milk_protein: {
    display_name: 'Milk protein',
    category: 'protein_allergen',
    definition: 'Casein and whey proteins from the milk of cows, goats, sheep and other ruminants.',
  },
  capsaicin: {
    display_name: 'Chili heat',
    category: 'meal_property',
    definition: 'Capsaicinoids, the compounds that make chilies hot; bell pepper has none.',
  },
  nightshades: {
    display_name: 'Nightshades',
    category: 'meal_property',
    definition: 'Foods from plants in the Solanaceae family: tomato, potato, eggplant, peppers and related fruits.',
  },
  gluten: {
    display_name: 'Gluten',
    category: 'protein_allergen',
    definition: 'The storage proteins in wheat, rye, barley and their hybrids.',
  },
  fructans_grain: {
    display_name: 'Wheat, rye & barley carbs',
    category: 'fodmap',
    definition: 'Fructan carbohydrates (fructose chains) from wheat, rye and barley, measured separately from gluten.',
  },
  egg: {
    display_name: 'Egg',
    category: 'protein_allergen',
    definition: 'Proteins from the eggs of chickens, ducks, geese, quail and other fowl.',
  },
};

const item = (id: string, display_name: string, label: WeeklyLabel, members: string[] = [id]): WeeklyLabelItem => ({
  id,
  display_name,
  is_group: members.length > 1,
  member_slugs: members,
  members: members.map((slug) => ({ slug, ...MEMBERS[slug] })),
  label,
});

// A planted onion trigger, with an always-together group among the other labels.
export const withTrigger: WeeklyResultsResponse = {
  likely_trigger: [item('fructans_allium', 'Onion & garlic family', 'likely_trigger')],
  still_learning: [
    item('dairy', 'Dairy (lactose or milk protein)', 'still_learning', ['lactose', 'milk_protein']),
    item('chili', 'Chili peppers', 'still_learning', ['capsaicin', 'nightshades']),
  ],
  looks_fine: [
    item('wheat', 'Wheat, rye & barley (gluten or wheat carbs)', 'looks_fine', ['gluten', 'fructans_grain']),
    item('egg', 'Egg', 'looks_fine'),
  ],
  no_clear_pattern: false,
  groups_checked: 3,
  groups_total: 31,
  first_meal_at: FIRST_MEAL_AT,
};

// Most foods look fine and nothing is close to a trigger.
export const noClearPattern: WeeklyResultsResponse = {
  likely_trigger: [],
  still_learning: [item('chili', 'Chili peppers', 'still_learning', ['capsaicin', 'nightshades'])],
  looks_fine: [
    item('wheat', 'Wheat, rye & barley (gluten or wheat carbs)', 'looks_fine', ['gluten', 'fructans_grain']),
    item('dairy', 'Dairy (lactose or milk protein)', 'looks_fine', ['lactose', 'milk_protein']),
    item('egg', 'Egg', 'looks_fine'),
  ],
  no_clear_pattern: true,
  groups_checked: 3,
  groups_total: 31,
  first_meal_at: FIRST_MEAL_AT,
};

// Foods have been eaten but nothing has enough data for a label yet.
export const allStillLearning: WeeklyResultsResponse = {
  likely_trigger: [],
  still_learning: [
    item('dairy', 'Dairy (lactose or milk protein)', 'still_learning', ['lactose', 'milk_protein']),
    item('fructans_allium', 'Onion & garlic family', 'still_learning'),
  ],
  looks_fine: [],
  no_clear_pattern: false,
  groups_checked: 0,
  groups_total: 31,
  first_meal_at: FIRST_MEAL_AT,
};

// A new user: no stored confidences or no settled meals yet.
export const empty: WeeklyResultsResponse = {
  likely_trigger: [],
  still_learning: [],
  looks_fine: [],
  no_clear_pattern: false,
  groups_checked: 0,
  groups_total: 0,
  first_meal_at: null,
};

// Logging for three days: too early for any results.
export const beforeDay7: WeeklyResultsResponse = {
  ...empty,
  first_meal_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
};

// A group trigger whose members span two categories, for the expanded card.
export const withGroupTrigger: WeeklyResultsResponse = {
  ...withTrigger,
  likely_trigger: [item('dairy', 'Dairy (lactose or milk protein)', 'likely_trigger', ['lactose', 'milk_protein'])],
  still_learning: [],
};

// Logged for over a week, but nothing eaten enough for a label.
export const emptyAfterAWeek: WeeklyResultsResponse = {
  ...empty,
  first_meal_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
};
