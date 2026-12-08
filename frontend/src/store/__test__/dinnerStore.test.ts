import { ApiError } from '../../api/client';
import { SAMPLE_RECIPE } from '../../api/__fixtures__/dinner';
import { dinnerService } from '../../api/dinner_service';
import { toDayKey } from '../../utils/dayKey';
import { dayFor, freshDay, MAX_RECHECKS, RECHECK_MS, useDinnerStore } from '../dinnerStore';

jest.mock('../../api/dinner_service', () => ({
  ...jest.requireActual('../../api/dinner_service'),
  dinnerService: { getTonightsDinner: jest.fn() },
}));

const mockGet = dinnerService.getTonightsDinner as jest.Mock;
const today = toDayKey(new Date());

beforeEach(() => {
  jest.clearAllMocks();
  useDinnerStore.getState().clearDinner();
  mockGet.mockResolvedValue({ date: today, recipe: SAMPLE_RECIPE, reason: null });
});

test('loads tonight’s dinner for today', async () => {
  await useDinnerStore.getState().loadDinner();

  const state = useDinnerStore.getState();
  expect(mockGet).toHaveBeenCalledTimes(1);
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

const notReady = { date: today, recipe: null, reason: 'not_ready' };

describe('when the dinner is still being written', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    useDinnerStore.getState().clearDinner();
    jest.useRealTimers();
  });

  test('it says not ready, then checks back until the dinner arrives', async () => {
    mockGet.mockResolvedValueOnce(notReady);
    await useDinnerStore.getState().loadDinner();
    expect(useDinnerStore.getState()).toMatchObject({ dinner: null, reason: 'not_ready', status: 'ready' });

    await jest.advanceTimersByTimeAsync(RECHECK_MS);

    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(useDinnerStore.getState()).toMatchObject({ reason: null, dinner: { recipe: SAMPLE_RECIPE } });
    await jest.advanceTimersByTimeAsync(RECHECK_MS * 3);
    expect(mockGet).toHaveBeenCalledTimes(2); // nothing more to check
  });

  test('it stops checking on its own after the last check', async () => {
    mockGet.mockResolvedValue(notReady);
    await useDinnerStore.getState().loadDinner();

    await jest.advanceTimersByTimeAsync(RECHECK_MS * (MAX_RECHECKS + 3));

    expect(mockGet).toHaveBeenCalledTimes(MAX_RECHECKS + 1);
    expect(useDinnerStore.getState().reason).toBe('not_ready');
  });

  test('a failed check keeps not ready on screen instead of an error', async () => {
    mockGet.mockResolvedValueOnce(notReady).mockRejectedValueOnce(new ApiError('Server is down'));
    await useDinnerStore.getState().loadDinner();

    await jest.advanceTimersByTimeAsync(RECHECK_MS);

    expect(useDinnerStore.getState()).toMatchObject({ status: 'ready', reason: 'not_ready', error: null });
  });

  test('nothing fits is final, so it doesn’t check back', async () => {
    mockGet.mockResolvedValue({ date: today, recipe: null, reason: 'excluded' });
    await useDinnerStore.getState().loadDinner();

    await jest.advanceTimersByTimeAsync(RECHECK_MS * 2);

    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(useDinnerStore.getState().reason).toBe('excluded');
  });

  test('signing out stops the checks and drops an answer that arrives late', async () => {
    let answer: (value: unknown) => void = () => {};
    mockGet.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const loading = useDinnerStore.getState().loadDinner();

    useDinnerStore.getState().clearDinner();
    answer({ date: today, recipe: SAMPLE_RECIPE, reason: null });
    await loading;

    expect(useDinnerStore.getState()).toMatchObject({ dinner: null, loadedFor: null, status: 'idle' });
  });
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
