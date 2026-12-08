import { ingredientService } from '../ingredient_service';
import { apiClient, ApiError } from '../client';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  apiClient: { get: jest.fn(), put: jest.fn() },
}));

const mockGet = apiClient.get as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

test('searchTaxonomy calls the search endpoint with query param', async () => {
  mockGet.mockResolvedValue({ data: ['potato', 'sweet potato'] });

  const results = await ingredientService.searchTaxonomy('potato');

  expect(mockGet).toHaveBeenCalledWith('/ingredients/search', { params: { q: 'potato' } });
  expect(results).toEqual(['potato', 'sweet potato']);
});

test('searchTaxonomy throws ApiError on failure', async () => {
  mockGet.mockRejectedValue({ response: { data: { detail: 'Server error' } } });

  await expect(ingredientService.searchTaxonomy('potato')).rejects.toEqual(
    new ApiError('Server error')
  );
});

test('searchTaxonomy uses fallback message when no detail', async () => {
  mockGet.mockRejectedValue({ response: { data: {} } });

  await expect(ingredientService.searchTaxonomy('potato')).rejects.toEqual(
    new ApiError('Failed to search ingredients')
  );
});
