import { ApiError } from '../../api/client';
import { dinnerService, SAMPLE_RECIPE } from '../../api/dinner_service';
import { toDayKey } from '../../utils/dayKey';
import { dayFor, freshDay, useDinnerStore } from '../dinnerStore';

jest.mock('../../api/dinner_service', () => ({
  ...jest.requireActual('../../api/dinner_service'),
  dinnerService: { getTonightsDinner: jest.fn() },
}));

const mockGet = dinnerService.getTonightsDinner as jest.Mock;
const today = toDayKey(new Date());

beforeEach(() => {
  jest.clearAllMocks();
  useDinnerStore.getState().clearDinner();
  mockGet.mockResolvedValue({ date: today, recipe: SAMPLE_RECIPE });
});

test('loads tonight’s dinner for today', async () => {
  await useDinnerStore.getState().loadDinner();

  const state = useDinnerStore.getState();
  expect(mockGet).toHaveBeenCalledWith(today);
  expect(state.dinner?.recipe.title).toBe(SAMPLE_RECIPE.title);
  expect(state.loadedFor).toBe(today);
  expect(state.status).toBe('ready');
});

test('a failed load keeps the backend message', async () => {
  mockGet.mockRejectedValue(new ApiError('Server is down'));
  await useDinnerStore.getState().loadDinner();

  expect(useDinnerStore.getState()).toMatchObject({ status: 'error', error: 'Server is down' });
});

test('an unexpected failure gets the generic message', async () => {
  mockGet.mockRejectedValue(new Error('boom'));
  await useDinnerStore.getState().loadDinner();

  expect(useDinnerStore.getState().error).toBe('Couldn’t load tonight’s dinner. Please try again.');
});

test('swaps switch on and off', () => {
  const { setSwap } = useDinnerStore.getState();
  setSwap('Garlic', true);
  setSwap('Onion', true);
  setSwap('Garlic', false);

  expect(useDinnerStore.getState().day.swapsOn).toEqual(['Onion']);
});

test('Not tonight is remembered, and making the dinner clears it', () => {
  useDinnerStore.getState().setNotTonight(true);
  expect(useDinnerStore.getState().day.notTonight).toBe(true);

  const at = new Date();
  useDinnerStore.getState().markMade(at);

  expect(useDinnerStore.getState().day).toMatchObject({ notTonight: false, madeAt: at.toISOString() });
});

test('yesterday’s choices never carry over', () => {
  const yesterday = { date: '2000-01-01', notTonight: true, swapsOn: ['Garlic'], madeAt: '2000-01-01T19:00:00Z' };

  expect(dayFor(yesterday, today)).toEqual(freshDay(today));
  expect(dayFor({ ...yesterday, date: today }, today)).toEqual({ ...yesterday, date: today });

  useDinnerStore.setState({ day: yesterday });
  useDinnerStore.getState().setSwap('Onion', true);
  expect(useDinnerStore.getState().day).toEqual({ ...freshDay(today), swapsOn: ['Onion'] });
});
