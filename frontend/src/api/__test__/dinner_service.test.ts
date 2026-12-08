import { SAMPLE_RECIPE } from '../__fixtures__/dinner';
import { dinnerService } from '../dinner_service';
import { apiClient, ApiError } from '../client';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  apiClient: { get: jest.fn() },
}));

const mockGet = apiClient.get as jest.Mock;

beforeEach(() => jest.clearAllMocks());

test('loads tonight’s dinner from the backend', async () => {
  const dinner = { date: '2026-12-07', recipe: SAMPLE_RECIPE, reason: null };
  mockGet.mockResolvedValue({ data: dinner });

  await expect(dinnerService.getTonightsDinner()).resolves.toEqual(dinner);
  expect(mockGet).toHaveBeenCalledWith('/dinner/tonight');
});

test('passes on why there is no dinner', async () => {
  const none = { date: '2026-12-07', recipe: null, reason: 'not_ready' };
  mockGet.mockResolvedValue({ data: none });

  await expect(dinnerService.getTonightsDinner()).resolves.toEqual(none);
});

test('errors carry the backend detail', async () => {
  mockGet.mockRejectedValue({ response: { data: { detail: 'Something went wrong' } } });

  await expect(dinnerService.getTonightsDinner()).rejects.toEqual(new ApiError('Something went wrong'));
});

test('errors without a detail get the generic message', async () => {
  mockGet.mockRejectedValue(new Error('Network Error'));

  await expect(dinnerService.getTonightsDinner()).rejects.toEqual(new ApiError('Couldn’t load tonight’s dinner.'));
});
