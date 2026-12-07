import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { EARLY_TIME_ERROR, EditLogSheet, LOCKED_NOTE, isLocked, servingsFrom } from '../EditLogSheet';
import { foodLogService } from '../../../api/food_log_service';
import { symptomLogService } from '../../../api/symptom_log_service';
import { ApiError } from '../../../api/client';
import { useUIStore } from '../../../store/uiStore';
import type { FoodTimelineEntry, SymptomTimelineEntry } from '../../../types/timeline';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
// The real time row opens a native picker; this one sets the time it's given in a test
let pickTime: (date: Date) => void = () => {};
jest.mock('../../LogTimeRow', () => ({
  TimeRow: ({ onChange }: { onChange: (date: Date) => void }) => {
    pickTime = onChange;
    return null;
  },
}));
jest.mock('../../../api/food_log_service', () => ({
  foodLogService: { updateFoodLog: jest.fn(), deleteFoodLog: jest.fn() },
}));
jest.mock('../../../api/symptom_log_service', () => ({
  symptomLogService: { updateSymptomLog: jest.fn(), deleteSymptomLog: jest.fn() },
}));

const updateFoodLog = foodLogService.updateFoodLog as jest.Mock;
const deleteFoodLog = foodLogService.deleteFoodLog as jest.Mock;
const updateSymptomLog = symptomLogService.updateSymptomLog as jest.Mock;
const deleteSymptomLog = symptomLogService.deleteSymptomLog as jest.Mock;

const at = new Date('2026-12-06T13:00:00Z');
const LAST_RUN = '2026-12-06T08:00:00Z'; // before `at`, so these logs are still editable

const oats: FoodTimelineEntry = {
  type: 'food',
  id: 'fl1',
  name: 'Overnight oats',
  ingredients: ['oats'],
  quantity: '1 serving(s)',
  notes: null,
  timestamp: at,
};
const bloating: SymptomTimelineEntry = {
  type: 'symptom',
  id: 'sl1',
  name: 'Bloating',
  location: 'Abdomen',
  sensation: 'Pressure',
  intensity: 4,
  duration: null,
  notes: 'after lunch',
  timestamp: at,
};

function open(entry: FoodTimelineEntry | SymptomTimelineEntry, lockedBefore: string | null = LAST_RUN) {
  const onClose = jest.fn();
  render(<EditLogSheet entry={entry} lockedBefore={lockedBefore} onClose={onClose} />);
  return onClose;
}

/** Presses the destructive button of the confirm Alert. */
function confirmAlert() {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2];
  buttons.find((b: { style?: string }) => b.style === 'destructive').onPress();
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  useUIStore.setState({ logVersion: 0 });
});

describe('isLocked', () => {
  test('nothing is locked before the first nightly run', () => {
    expect(isLocked(at, null)).toBe(false);
  });

  test('a log at or before the last run is locked', () => {
    expect(isLocked(new Date(LAST_RUN), LAST_RUN)).toBe(true);
    expect(isLocked(new Date('2026-12-06T07:00:00Z'), LAST_RUN)).toBe(true);
    expect(isLocked(at, LAST_RUN)).toBe(false);
  });
});

test('servingsFrom reads the number out of the stored quantity', () => {
  expect(servingsFrom('2 serving(s)')).toBe('2');
  expect(servingsFrom('1 cup')).toBe('1 cup');
  expect(servingsFrom(null)).toBe('1');
});

describe('a food log', () => {
  test('saves servings, time and notes', async () => {
    const onClose = open(oats);

    fireEvent.changeText(screen.getByLabelText('Servings'), '2');
    fireEvent.changeText(screen.getByLabelText('Notes'), ' felt full ');
    fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateFoodLog).toHaveBeenCalledWith('fl1', {
      quantity: '2 serving(s)',
      timestamp: at.toISOString(),
      notes: 'felt full',
    });
    expect(useUIStore.getState().logVersion).toBe(1);
  });

  test('clearing the notes clears them', async () => {
    const onClose = open({ ...oats, notes: 'old note' });

    fireEvent.changeText(screen.getByLabelText('Notes'), '  ');
    fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateFoodLog).toHaveBeenCalledWith('fl1', expect.objectContaining({ notes: null }));
  });

  test('flags servings that are not a whole number', () => {
    open(oats);

    fireEvent.changeText(screen.getByLabelText('Servings'), '1.5');

    expect(screen.getByText('Servings must be a whole number, like 1 or 2.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).props.accessibilityState).toEqual({ disabled: true });
  });

  test('will not move it to a time the results already cover', () => {
    open(oats);

    act(() => pickTime(new Date('2026-12-06T07:00:00Z')));

    expect(screen.getByText(EARLY_TIME_ERROR)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).props.accessibilityState).toEqual({ disabled: true });
  });

  test('a log locked since Today loaded shows the backend’s reason and refreshes Today', async () => {
    updateFoodLog.mockRejectedValueOnce(
      new ApiError("This log is already part of your results, so it can't be changed or deleted.", 409)
    );
    const onClose = open(oats);

    fireEvent.press(screen.getByText('Save changes'));

    expect(await screen.findByText("This log is already part of your results, so it can't be changed or deleted.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(useUIStore.getState().logVersion).toBe(1);
  });

  test('any other failed save shows a friendly message, not the raw server one', async () => {
    updateFoodLog.mockRejectedValueOnce(new ApiError('Failed to update food log fl1', 500));
    open(oats);

    fireEvent.press(screen.getByText('Save changes'));

    expect(await screen.findByText("Couldn't save your changes. Try again.")).toBeTruthy();
    expect(screen.queryByText('Failed to update food log fl1')).toBeNull();
    expect(useUIStore.getState().logVersion).toBe(0);
  });

  test('leaves the servings alone when they were not changed', async () => {
    const onClose = open(oats);

    fireEvent.changeText(screen.getByLabelText('Notes'), 'felt full');
    fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateFoodLog).toHaveBeenCalledWith('fl1', { timestamp: at.toISOString(), notes: 'felt full' });
  });

  test('an older quantity like "1 cup" does not block editing the notes, and is kept', async () => {
    const onClose = open({ ...oats, quantity: '1 cup' });

    expect(screen.queryByText('Servings must be a whole number, like 1 or 2.')).toBeNull();
    fireEvent.changeText(screen.getByLabelText('Notes'), 'felt full');
    fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateFoodLog).toHaveBeenCalledWith('fl1', expect.not.objectContaining({ quantity: expect.anything() }));
  });

  test('Delete asks first, then deletes', async () => {
    deleteFoodLog.mockResolvedValueOnce({});
    const onClose = open(oats);

    fireEvent.press(screen.getByText('Delete this log'));
    expect(deleteFoodLog).not.toHaveBeenCalled();
    confirmAlert();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(deleteFoodLog).toHaveBeenCalledWith('fl1');
    expect(useUIStore.getState().logVersion).toBe(1);
  });

  test('a failed delete says so', async () => {
    deleteFoodLog.mockRejectedValueOnce(new ApiError('Failed to delete food log fl1', 500));
    open(oats);

    fireEvent.press(screen.getByText('Delete this log'));
    confirmAlert();

    expect(await screen.findByText("Couldn't delete this log. Try again.")).toBeTruthy();
  });

  test('a delete refused because the log is locked says why', async () => {
    deleteSymptomLog.mockRejectedValueOnce(new ApiError('', 409));
    open(bloating);

    fireEvent.press(screen.getByText('Delete this log'));
    confirmAlert();

    expect(await screen.findByText(LOCKED_NOTE)).toBeTruthy();
    expect(useUIStore.getState().logVersion).toBe(1);
  });

  test('Cancel closes without saving', () => {
    const onClose = open(oats);

    fireEvent.press(screen.getByText('Cancel'));

    expect(onClose).toHaveBeenCalled();
    expect(updateFoodLog).not.toHaveBeenCalled();
  });
});

describe('a symptom log', () => {
  test('saves intensity, time and notes', async () => {
    const onClose = open(bloating);

    expect(screen.getByLabelText('Notes').props.value).toBe('after lunch');
    fireEvent(screen.getByLabelText('How strong was it'), 'valueChange', 7);
    fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateSymptomLog).toHaveBeenCalledWith('sl1', { intensity: 7, timestamp: at.toISOString(), notes: 'after lunch' });
  });

  test('deletes after confirming', async () => {
    deleteSymptomLog.mockResolvedValueOnce(undefined);
    const onClose = open(bloating);

    fireEvent.press(screen.getByText('Delete this log'));
    confirmAlert();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(deleteSymptomLog).toHaveBeenCalledWith('sl1');
  });
});

describe('a log already in the results', () => {
  const early = new Date('2026-12-06T07:00:00Z');

  test('is read-only: details and Close, no edit or delete', () => {
    const onClose = open({ ...oats, timestamp: early, quantity: '2 serving(s)', notes: 'with berries' });

    expect(screen.getByText(LOCKED_NOTE)).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('with berries')).toBeTruthy();
    expect(screen.queryByLabelText('Servings')).toBeNull();
    expect(screen.queryByText('Save changes')).toBeNull();
    expect(screen.queryByText('Delete this log')).toBeNull();

    fireEvent.press(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalled();
  });

  test('shows a symptom’s intensity', () => {
    open({ ...bloating, timestamp: early });

    expect(screen.getByText('4 of 10')).toBeTruthy();
    expect(screen.queryByLabelText('How strong was it')).toBeNull();
  });
});
