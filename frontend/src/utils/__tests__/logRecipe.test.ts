import { foodService } from '../../api/food_service';
import { foodLogService } from '../../api/food_log_service';
import { useBankStore } from '../../store/bankStore';
import { logRecipeAsEaten } from '../logRecipe';

jest.mock('../../api/food_service', () => ({ foodService: { createFood: jest.fn() } }));
jest.mock('../../api/food_log_service', () => ({ foodLogService: { createFoodLog: jest.fn() } }));
jest.mock('../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));

const createFood = foodService.createFood as jest.Mock;
const createFoodLog = foodLogService.createFoodLog as jest.Mock;
const at = new Date(2026, 11, 7, 19, 16);
const recipe = { title: 'Salmon dinner', ingredients: [{ name: 'Salmon' }, { name: 'Garlic' }] };

beforeEach(() => {
  jest.clearAllMocks();
  createFood.mockResolvedValue({ id: 'new-food' });
  createFoodLog.mockResolvedValue({});
  useBankStore.setState({
    foods: [{ id: 'saved', name: 'Salmon dinner', ingredients: ['garlic', 'salmon'] }],
    fetchFoods: jest.fn(async () => {}),
  });
});

test('reuses a saved food with the same name and ingredients', async () => {
  await logRecipeAsEaten(recipe, at);

  expect(createFood).not.toHaveBeenCalled();
  expect(createFoodLog).toHaveBeenCalledWith(expect.objectContaining({ food_id: 'saved', timestamp: at.toISOString() }));
});

test('a swapped ingredient makes a new food, so the log says what was really eaten', async () => {
  await logRecipeAsEaten({ ...recipe, ingredients: [{ name: 'Salmon' }, { name: 'Garlic-infused oil' }] }, at);

  expect(createFood).toHaveBeenCalledWith({ name: 'Salmon dinner', ingredients: ['Salmon', 'Garlic-infused oil'] });
  expect(createFoodLog).toHaveBeenCalledWith(expect.objectContaining({ food_id: 'new-food' }));
});
