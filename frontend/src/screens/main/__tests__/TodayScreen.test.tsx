import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TodayScreen } from '../TodayScreen';
import { calendarService } from '../../../api/calendar_service';
import { useBankStore } from '../../../store/bankStore';
import { useCalendarStore } from '../../../store/calendarStore';
import { useUIStore } from '../../../store/uiStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { addDays, toDayKey } from '../../../utils/dayKey';
import { monthRange } from '../../../utils/calendarGrid';
import { greeting, mealOfDay } from '../../../utils/todayHub';
import { foodLogService } from '../../../api/food_log_service';
import { SAMPLE_RECIPE } from '../../../api/__fixtures__/dinner';
import { dinnerService } from '../../../api/dinner_service';
import { useDinnerStore } from '../../../store/dinnerStore';
import { checkInService } from '../../../api/check_in_service';
import { saveInAppCheckIn } from '../../../notifications/pendingCheckIns';

const mockNavigate = jest.fn();
jest.mock('../../../navigation/hooks', () => ({
  useAppNavigation: () => ({ navigate: mockNavigate }),
  useTabBarClearance: () => 0,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../../../api/calendar_service', () => ({
  calendarService: { getMonth: jest.fn(), getDayLogs: jest.fn() },
}));

jest.mock('../../../api/dinner_service', () => ({
  ...jest.requireActual('../../../api/dinner_service'),
  dinnerService: { getTonightsDinner: jest.fn() },
}));
jest.mock('../../../api/food_log_service', () => ({ foodLogService: { deleteFoodLog: jest.fn(), createFoodLog: jest.fn() } }));
jest.mock('../../../components/LogTimeRow', () => ({ TimeRow: () => null }));
jest.mock('../../../api/check_in_service', () => ({ checkInService: { listCheckIns: jest.fn() } }));
jest.mock('../../../notifications/pendingCheckIns', () => ({ saveInAppCheckIn: jest.fn() }));
jest.mock('../../../api/symptom_log_service', () => ({ symptomLogService: { deleteSymptomLog: jest.fn(), updateSymptomLog: jest.fn() } }));
type MockVoiceSheetProps = {
  visible: boolean;
  onClose: () => void;
  onTypeInstead: () => void;
  onParsed: (meal: { name: string; ingredients: string[] }) => void;
  onDismissed: () => void;
};
// expo-audio has no native module under jest, so the voice sheet is a stand-in that "hears" steak frites.
// "sheet gone" stands in for the Modal finishing its slide-out.
jest.mock('../../../components/voice/VoiceLogSheet', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories can't use imports */
  const { Pressable, Text, View } = require('react-native');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return {
    VoiceLogSheet: ({ visible, onClose, onTypeInstead, onParsed, onDismissed }: MockVoiceSheetProps) => (
      <View>
        <Text>{visible ? 'voice sheet open' : 'voice sheet closing'}</Text>
        <Pressable onPress={() => onParsed({ name: 'Steak Frites', ingredients: ['beef', 'potato'] })}>
          <Text>finish voice</Text>
        </Pressable>
        <Pressable onPress={onTypeInstead}>
          <Text>type instead</Text>
        </Pressable>
        <Pressable onPress={onClose}>
          <Text>cancel voice</Text>
        </Pressable>
        <Pressable onPress={onDismissed}>
          <Text>sheet gone</Text>
        </Pressable>
      </View>
    ),
  };
});

const getMonth = calendarService.getMonth as jest.Mock;
const deleteFoodLog = foodLogService.deleteFoodLog as jest.Mock;
const createFoodLog = foodLogService.createFoodLog as jest.Mock;
const getDayLogs = calendarService.getDayLogs as jest.Mock;
const getTonightsDinner = dinnerService.getTonightsDinner as jest.Mock;
const today = toDayKey(new Date());
const now = new Date();
const iso = now.toISOString();
const meal = mealOfDay(now);

const foodLog = { id: 'fl1', food_id: 'oats', quantity: '1 serving(s)', timestamp: iso, notes: null, username: 'u', created_at: iso };
const symptomLog = { id: 'sl1', symptom_id: 'fatigue', intensity: 4, duration: null, timestamp: iso, notes: null };

/** Months answer with `logged` days marked, and a streak only if anything was ever logged. */
function serve({ loggedDays = [] as string[], todayFood = [] as object[], todaySymptoms = [] as object[] } = {}) {
  getMonth.mockImplementation(async (month: string) => {
    const { start, end } = monthRange(month);
    const days = [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      days.push({ date: d, food_count: 0, symptom_count: 0, has_health_data: false, status: loggedDays.includes(d) ? 'food_only' : 'empty' });
    }
    const streak = loggedDays.length > 0 ? 1 : 0;
    return { month, days, current_streak: streak, longest_streak: streak };
  });
  getDayLogs.mockImplementation(async (day: string) => ({
    date: day,
    food_logs: day === today ? todayFood : [],
    symptom_logs: day === today ? todaySymptoms : [],
  }));
}

function setBank(foods = [{ id: 'oats', name: 'Overnight oats', ingredients: ['oats', 'milk'] }]) {
  useBankStore.setState({
    foods,
    symptoms: [{ id: 'fatigue', name: 'Fatigue', location: 'General', sensation: 'Tired' }],
    fetchFoods: jest.fn(async () => {}),
    fetchSymptoms: jest.fn(async () => {}),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  useCalendarStore.getState().clearCalendar();
  useUIStore.setState({ showLogModal: false, initialLogType: 'select_type', foodLogStart: null, logVersion: 0, lastLoggedEntry: null });
  useAuthStore.setState({ user: { ...useAuthStore.getState().user, name: 'nicole_k22', firstName: 'Nicole' } });
  setBank();
  serve();
  getTonightsDinner.mockResolvedValue({ date: '2026-12-07', recipe: null, reason: 'excluded' });
  useDinnerStore.getState().clearDinner();
  (checkInService.listCheckIns as jest.Mock).mockResolvedValue([]);
  (saveInAppCheckIn as jest.Mock).mockResolvedValue(undefined);
});

test('greets the user by their first name, not their username', async () => {
  render(<TodayScreen />);
  expect(await screen.findByText(`${greeting(new Date())}, Nicole`)).toBeTruthy();
  expect(screen.queryByText(/nicole_k22/)).toBeNull();
});

test('greets without a name when the user has none', async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user, firstName: null } });
  render(<TodayScreen />);
  expect(await screen.findByText(greeting(new Date()))).toBeTruthy();
  expect(screen.queryByText(/nicole_k22/)).toBeNull();
});

test('lets a long greeting wrap instead of cutting it off', async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user, firstName: 'Maximiliana-Josephine' } });
  render(<TodayScreen />);
  const header = await screen.findByText(`${greeting(new Date())}, Maximiliana-Josephine`);
  expect(header.props.numberOfLines).toBeUndefined();
});

describe('day one', () => {
  test('shows the first-day empty states', async () => {
    setBank([]);
    render(<TodayScreen />);

    expect(await screen.findByText('Your first day. Log anything to start, even a calm day counts.')).toBeTruthy();
    expect(screen.getByText('Your first day')).toBeTruthy();
    expect(screen.getByText('Save meals you eat often, then log them again in one tap.')).toBeTruthy();
  });

  test('drops the chips the hub does not support', async () => {
    render(<TodayScreen />);
    await screen.findByText(/Your first day\. Log anything/);

    expect(screen.queryByText('Add symptom')).toBeNull();
    expect(screen.queryByText('Medication or other')).toBeNull();
    expect(screen.queryByText('No symptoms today')).toBeNull();
  });
});

test('a returning user with nothing today gets the plain empty note', async () => {
  serve({ loggedDays: [addDays(today, -1)] });
  render(<TodayScreen />);

  expect(await screen.findByText('Nothing logged yet today. A meal, a symptom or a calm day all count.')).toBeTruthy();
  expect(screen.queryByText('Your first day')).toBeNull();
});

test('a calm day lists today’s meals, with no symptoms', async () => {
  serve({ loggedDays: [today], todayFood: [foodLog] });
  render(<TodayScreen />);

  expect(await screen.findByText('Overnight oats')).toBeTruthy();
  expect(screen.getByText(meal)).toBeTruthy();
  expect(screen.queryByText(/^Intensity/)).toBeNull();
  expect(screen.queryByText(/Nothing logged yet today/)).toBeNull();
});

test('a day in progress lists symptoms with their intensity, and marks today logged', async () => {
  serve({ loggedDays: [today], todayFood: [foodLog], todaySymptoms: [symptomLog] });
  render(<TodayScreen />);

  expect(await screen.findByText('Fatigue')).toBeTruthy();
  expect(screen.getByText('Intensity 4')).toBeTruthy();
  expect(screen.getByTestId(`logged-${today}`)).toBeTruthy();
  expect(screen.getByText('1 of 7 days logged')).toBeTruthy();
});

test('Log on a saved meal opens the saved meal sheet, not the food log', async () => {
  render(<TodayScreen />);
  fireEvent.press(await screen.findByLabelText('Log Overnight oats again'));

  expect(screen.getByText('Log Overnight oats')).toBeTruthy();
  expect(screen.getByLabelText('Servings')).toBeTruthy();
  expect(screen.getByLabelText('Notes')).toBeTruthy();
  expect(useUIStore.getState().showLogModal).toBe(false);
});

test('logging from the saved meal sheet closes it and shows the toast', async () => {
  createFoodLog.mockResolvedValueOnce({ id: 'fl1' });
  render(<TodayScreen />);
  fireEvent.press(await screen.findByLabelText('Log Overnight oats again'));

  fireEvent.changeText(screen.getByLabelText('Servings'), '2');
  fireEvent.press(screen.getByText('Log it'));

  expect(await screen.findByText(`${meal} logged`)).toBeTruthy();
  expect(createFoodLog).toHaveBeenCalledWith(expect.objectContaining({ food_id: 'oats', quantity: '2 serving(s)' }));
  expect(screen.queryByText('Log Overnight oats')).toBeNull();
  expect(screen.getByLabelText('Undo')).toBeTruthy();
});

test('Scan in the saved meal sheet opens the scanner, and reopens the sheet with the scanned food', async () => {
  jest.useFakeTimers();
  render(<TodayScreen />);
  fireEvent.press(await screen.findByLabelText('Log Overnight oats again'));
  fireEvent.changeText(screen.getByLabelText('Servings'), '3');

  fireEvent.press(screen.getAllByLabelText('Scan').at(-1)!);
  act(() => jest.advanceTimersByTime(300));
  // the sheet takes the result itself, so the food log must not open on top of it
  expect(mockNavigate).toHaveBeenCalledWith('BarcodeScanner', { returnTo: 'screen' });
  expect(screen.queryByText('Log Overnight oats')).toBeNull();

  act(() => useBankStore.getState().setScannedFood({ name: 'Granola', ingredients: [], returnTo: 'screen' }));

  expect(screen.getByText('Log Overnight oats')).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Granola' }).props.accessibilityState).toEqual({ checked: true });
  expect(screen.getByLabelText('Servings').props.value).toBe('3');
  expect(useBankStore.getState().scannedFood).toBeNull();
  jest.useRealTimers();
});

test('searching finds saved foods, and an unknown name starts a new meal', async () => {
  render(<TodayScreen />);
  const search = await screen.findByLabelText('Search foods or dishes');

  fireEvent.changeText(search, 'oat');
  fireEvent.press(screen.getByLabelText('Log Overnight oats'));
  expect(useUIStore.getState().foodLogStart).toEqual({ food: expect.objectContaining({ id: 'oats' }) });

  fireEvent.changeText(search, 'Pho');
  fireEvent.press(screen.getByText(/Save “Pho” as a new meal/));
  expect(mockNavigate).toHaveBeenCalledWith('FoodDetails', { name: 'Pho', ingredients: [] });
});

test('Scan opens the barcode scanner', async () => {
  render(<TodayScreen />);

  fireEvent.press(await screen.findByLabelText('Scan'));
  expect(mockNavigate).toHaveBeenCalledWith('BarcodeScanner', { returnTo: 'log' });
});

// #236: Say it opens the voice sheet over Today. The food log opens only once the sheet is gone, so two Modals are
// never on screen at once (#220).
describe('Say it', () => {
  beforeEach(() => useUIStore.setState({ showLogModal: false, foodLogStart: null }));

  test('opens the food log with what was said, once the voice sheet is gone', async () => {
    render(<TodayScreen />);

    fireEvent.press(await screen.findByLabelText('Say it'));
    expect(screen.getByText('voice sheet open')).toBeTruthy();
    expect(useUIStore.getState().showLogModal).toBe(false);

    fireEvent.press(screen.getByText('finish voice'));
    expect(screen.getByText('voice sheet closing')).toBeTruthy();
    expect(useUIStore.getState().showLogModal).toBe(false);

    fireEvent.press(screen.getByText('sheet gone'));
    expect(screen.queryByText(/voice sheet/)).toBeNull();
    expect(useUIStore.getState().showLogModal).toBe(true);
    expect(useUIStore.getState().initialLogType).toBe('food');
    expect(useUIStore.getState().foodLogStart).toEqual({ prefill: { name: 'Steak Frites', ingredients: ['beef', 'potato'] } });
  });

  test('Type it instead opens the food log on search', async () => {
    render(<TodayScreen />);

    fireEvent.press(await screen.findByLabelText('Say it'));
    fireEvent.press(screen.getByText('type instead'));
    fireEvent.press(screen.getByText('sheet gone'));

    expect(useUIStore.getState().showLogModal).toBe(true);
    expect(useUIStore.getState().initialLogType).toBe('food');
    expect(useUIStore.getState().foodLogStart).toBeNull();
  });

  test('closing it goes back to Today, and the next Say it starts fresh', async () => {
    render(<TodayScreen />);

    fireEvent.press(await screen.findByLabelText('Say it'));
    fireEvent.press(screen.getByText('cancel voice'));
    fireEvent.press(screen.getByText('sheet gone'));

    expect(screen.queryByText(/voice sheet/)).toBeNull();
    expect(useUIStore.getState().showLogModal).toBe(false);

    fireEvent.press(screen.getByLabelText('Say it'));
    expect(screen.getByText('voice sheet open')).toBeTruthy();
  });
});

test('Not great opens the symptom log', async () => {
  render(<TodayScreen />);

  fireEvent.press(await screen.findByLabelText('Not great'));
  expect(useUIStore.getState().initialLogType).toBe('symptom');
  expect(useUIStore.getState().showLogModal).toBe(true);
});

const loggedOats = { type: 'food' as const, foodId: 'oats', name: 'Overnight oats', ingredients: [], servings: 1, timestamp: now, logId: 'fl1' };

test('logging a meal shows a toast named for the meal, and refreshes today', async () => {
  render(<TodayScreen />);
  await screen.findByText(/Your first day\. Log anything/);
  serve({ loggedDays: [today], todayFood: [foodLog] });

  act(() => {
    useUIStore.getState().notifyLogCreated();
    useUIStore.getState().setLastLoggedEntry(loggedOats);
  });

  expect(await screen.findByText(`${meal} logged`)).toBeTruthy();
  expect(screen.getByLabelText('Undo')).toBeTruthy();
  expect(await screen.findByText(meal)).toBeTruthy();
});

test('tapping a log in Today so far opens it to edit', async () => {
  serve({ loggedDays: [today], todayFood: [foodLog] });
  render(<TodayScreen />);

  fireEvent.press(await screen.findByLabelText(/^Overnight oats, /));

  expect(screen.getByText('Edit Overnight oats')).toBeTruthy();
  expect(screen.getByText('Save changes')).toBeTruthy();
  fireEvent.press(screen.getByText('Cancel'));
  expect(screen.queryByText('Edit Overnight oats')).toBeNull();
});

test('a log already in the results opens read-only', async () => {
  serve({ loggedDays: [today], todayFood: [foodLog] });
  const getDay = getDayLogs.getMockImplementation()!;
  getDayLogs.mockImplementation(async (day: string) => ({ ...(await getDay(day)), locked_before: new Date(Date.now() + 60_000).toISOString() }));
  render(<TodayScreen />);

  fireEvent.press(await screen.findByLabelText(/^Overnight oats, /));

  expect(screen.getByText(/already part of your results/)).toBeTruthy();
  expect(screen.queryByText('Save changes')).toBeNull();
  expect(screen.getByText('Close')).toBeTruthy();
});

test('no Undo on the toast for a log already in the results', async () => {
  const getDay = getDayLogs.getMockImplementation()!;
  getDayLogs.mockImplementation(async (day: string) => ({ ...(await getDay(day)), locked_before: new Date(Date.now() + 60_000).toISOString() }));
  render(<TodayScreen />);
  await screen.findByText(/Your first day\. Log anything/);

  act(() => useUIStore.getState().setLastLoggedEntry(loggedOats));

  expect(await screen.findByText(`${meal} logged`)).toBeTruthy();
  expect(screen.queryByLabelText('Undo')).toBeNull();
});

test('Undo deletes the log just made and refreshes', async () => {
  deleteFoodLog.mockResolvedValueOnce({});
  render(<TodayScreen />);
  await screen.findByText(/Your first day\. Log anything/);
  act(() => useUIStore.getState().setLastLoggedEntry(loggedOats));

  const versionBefore = useUIStore.getState().logVersion;
  fireEvent.press(await screen.findByLabelText('Undo'));

  expect(deleteFoodLog).toHaveBeenCalledWith('fl1');
  expect(screen.queryByText(`${meal} logged`)).toBeNull();
  await waitFor(() => expect(useUIStore.getState().logVersion).toBe(versionBefore + 1));
});

test('a failed Undo says so', async () => {
  deleteFoodLog.mockRejectedValueOnce(new Error('network down'));
  render(<TodayScreen />);
  await screen.findByText(/Your first day\. Log anything/);
  act(() => useUIStore.getState().setLastLoggedEntry(loggedOats));

  fireEvent.press(await screen.findByLabelText('Undo'));

  expect(await screen.findByText("Couldn't undo that log. Try again.")).toBeTruthy();
  expect(screen.queryByLabelText('Undo')).toBeNull();
});

test('View History opens the history screen', async () => {
  render(<TodayScreen />);
  fireEvent.press(await screen.findByLabelText('View History'));
  expect(mockNavigate).toHaveBeenCalledWith('LogHistory');
});

test('Tonight’s dinner shows on Today, and the card opens its details', async () => {
  getTonightsDinner.mockResolvedValue({ date: today, recipe: SAMPLE_RECIPE, reason: null });
  render(<TodayScreen />);

  expect(await screen.findByText('Need an idea for tonight?')).toBeTruthy();
  fireEvent.press(screen.getByLabelText(`Tonight’s dinner: ${SAMPLE_RECIPE.title}`));

  expect(mockNavigate).toHaveBeenCalledWith('TonightsDinner');
});

test('when no idea fits today, Today says so', async () => {
  render(<TodayScreen />);

  expect(await screen.findByText('No ideas fit today')).toBeTruthy();
});

test('Ask Remetra opens the chat', async () => {
  render(<TodayScreen />);
  fireEvent.press(await screen.findByLabelText('Ask Remetra'));
  expect(mockNavigate).toHaveBeenCalledWith('AskRemetra', { entry: 'log' });
});

test('a check-in from yesterday clears at midnight, so the card asks again', async () => {
  const lateTonight = new Date();
  lateTonight.setHours(23, 59, 0, 0);
  jest.useFakeTimers({ now: lateTonight });
  try {
    render(<TodayScreen />);
    fireEvent.press(await screen.findByLabelText('Okay'));
    expect(screen.getByText("You're feeling okay")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(2 * 60 * 1000);
    });

    expect(screen.queryByText("You're feeling okay")).toBeNull();
    expect(screen.getByLabelText('Okay')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

describe('check-in', () => {
  const checkIn = (choice: string, source: string, at: Date) => ({
    id: `${choice}-${source}`,
    choice,
    checked_in_at: at.toISOString(),
    food_log_id: null,
    source,
  });

  test('saves each pick, with when it was made', async () => {
    render(<TodayScreen />);

    fireEvent.press(await screen.findByLabelText('Okay'));

    expect(saveInAppCheckIn).toHaveBeenCalledWith('okay', expect.any(Date));
    expect(checkInService.listCheckIns).toHaveBeenCalledWith(toDayKey(new Date()), expect.any(String));
  });

  test('shows the check-in made on Today earlier, e.g. before the app was closed', async () => {
    const earlier = new Date();
    earlier.setSeconds(0, 0);
    (checkInService.listCheckIns as jest.Mock).mockResolvedValue([checkIn('good', 'in_app', earlier)]);

    render(<TodayScreen />);

    expect(await screen.findByText("You're feeling good")).toBeTruthy();
    expect(saveInAppCheckIn).not.toHaveBeenCalled();
  });

  test('a meal notification answer does not fill the card', async () => {
    (checkInService.listCheckIns as jest.Mock).mockResolvedValue([checkIn('not_great', 'notification', new Date())]);

    render(<TodayScreen />);

    await waitFor(() => expect(checkInService.listCheckIns).toHaveBeenCalled());
    expect(await screen.findByLabelText('Okay')).toBeTruthy();
    expect(screen.queryByText("You're not feeling great")).toBeNull();
  });
});
