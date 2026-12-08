import { dinnerService, SAMPLE_RECIPE } from '../dinner_service';
import { apiClient, ApiError } from '../client';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  apiClient: { get: jest.fn() },
}));

const mockGet = apiClient.get as jest.Mock;
const sample = { date: '2026-12-07', recipe: SAMPLE_RECIPE };

beforeEach(() => {
  jest.clearAllMocks();
  dinnerService.useSampleData = true;
});

test('returns the sample dinner for the given day while sample data is on, without calling the API', async () => {
  await expect(dinnerService.getTonightsDinner('2026-12-07')).resolves.toEqual(sample);
  expect(mockGet).not.toHaveBeenCalled();
});

test('the sample recipe has quantities, steps and swaps', () => {
  expect(SAMPLE_RECIPE.ingredients.every((ingredient) => ingredient.quantity)).toBe(true);
  expect(SAMPLE_RECIPE.steps.length).toBeGreaterThan(0);
  expect(SAMPLE_RECIPE.swaps?.length).toBeGreaterThan(0);
});

test('calls the dinner endpoint when sample data is off', async () => {
  dinnerService.useSampleData = false;
  mockGet.mockResolvedValue({ data: sample });

  await expect(dinnerService.getTonightsDinner('2026-12-07')).resolves.toEqual(sample);
  expect(mockGet).toHaveBeenCalledWith('/dinner/tonight');
});

test('returns null when no idea fits today', async () => {
  dinnerService.useSampleData = false;
  mockGet.mockResolvedValue({ data: null });

  await expect(dinnerService.getTonightsDinner('2026-12-07')).resolves.toBeNull();
});

test('errors carry the backend detail', async () => {
  dinnerService.useSampleData = false;
  mockGet.mockRejectedValue({ response: { data: { detail: 'Something went wrong' } } });

  await expect(dinnerService.getTonightsDinner('2026-12-07')).rejects.toEqual(new ApiError('Something went wrong'));
});
