import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { symptomLogService } from '../../../api/symptom_log_service';
import { useBankStore } from '../../../store/bankStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useNotGreatSheetStore } from '../../../store/notGreatSheetStore';
import { logNotGreat, suggestedStart } from '../../../utils/logNotGreat';
import { valueAt } from '../IntensitySlider';
import { NotGreatForm, NotGreatSheet } from '../NotGreatSheet';

// The first render loads the icon library; give CI room
jest.setTimeout(20000);

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@clerk/expo', () => ({ useAuth: jest.fn(() => ({ isSignedIn: true })) }));
jest.mock('../../../api/symptom_log_service', () => ({ symptomLogService: { createSymptomLog: jest.fn() } }));

const createSymptomLog = symptomLogService.createSymptomLog as jest.Mock;
const ANSWERED = new Date(2026, 11, 5, 14, 14);

beforeEach(() => {
  jest.clearAllMocks();
  createSymptomLog.mockResolvedValue({});
  useAuthStore.setState((s) => ({ user: { ...s.user, name: 'ellie' } }));
  useBankStore.setState({
    symptoms: [{ id: 'cramp-lower', name: 'Cramping — Lower stomach', sensation: 'cramping', location: 'lower stomach' }],
    fetchSymptoms: jest.fn(),
    addSymptom: jest.fn(async (name: string) => `new:${name}`),
  } as never);
});

describe('logNotGreat', () => {
  it('logs each feeling at the place, reusing symptoms that already exist', async () => {
    const startedAt = new Date('2026-12-05T19:00:00Z');

    await logNotGreat({ feelings: ['Cramping', 'Bloating'], place: 'Lower stomach', intensity: 6, startedAt });

    expect(useBankStore.getState().addSymptom).toHaveBeenCalledTimes(1);
    expect(useBankStore.getState().addSymptom).toHaveBeenCalledWith(
      'Bloating — Lower stomach',
      'Lower stomach',
      'Bloating'
    );
    expect(createSymptomLog.mock.calls.map(([p]) => p)).toEqual([
      { symptom_id: 'cramp-lower', intensity: 6, timestamp: startedAt.toISOString(), username: 'ellie' },
      {
        symptom_id: 'new:Bloating — Lower stomach',
        intensity: 6,
        timestamp: startedAt.toISOString(),
        username: 'ellie',
      },
    ]);
  });

  it('uses Whole Body when no place is picked, and loads symptoms first if needed', async () => {
    useBankStore.setState({ symptoms: [] } as never);

    await logNotGreat({ feelings: ['Tired'], place: null, intensity: 3, startedAt: ANSWERED });

    expect(useBankStore.getState().fetchSymptoms).toHaveBeenCalled();
    expect(useBankStore.getState().addSymptom).toHaveBeenCalledWith('Tired — Whole Body', 'Whole Body', 'Tired');
  });

  it("throws if a symptom can't be created", async () => {
    useBankStore.setState({ addSymptom: jest.fn(async () => null) } as never);
    await expect(
      logNotGreat({ feelings: ['Nausea'], place: null, intensity: 3, startedAt: ANSWERED })
    ).rejects.toThrow("Couldn't save nausea.");
  });
});

describe('helpers', () => {
  it('suggests the answer time rounded down to the quarter hour', () => {
    expect(suggestedStart(ANSWERED)).toEqual(new Date(2026, 11, 5, 14, 0));
  });

  it('maps a touch on the slider to 1 through 10', () => {
    expect([valueAt(0, 300), valueAt(150, 300), valueAt(300, 300), valueAt(-20, 300), valueAt(50, 0)]).toEqual([
      1, 6, 10, 1, 1,
    ]);
  });
});

describe('NotGreatForm', () => {
  it('shows the Figma copy and the suggested start time', () => {
    render(<NotGreatForm answeredAt={ANSWERED} onDone={jest.fn()} />);

    expect(screen.getByText('Sorry it’s a rough one. What’s going on?')).toBeTruthy();
    expect(screen.getByText('Started around 2:00 PM')).toBeTruthy();
    expect(screen.getByLabelText('Save')).toBeDisabled(); // nothing picked yet
  });

  it('saves the picked feelings, place, and strength', async () => {
    const onDone = jest.fn();
    render(<NotGreatForm answeredAt={ANSWERED} onDone={onDone} />);

    fireEvent.press(screen.getByLabelText('Cramping'));
    fireEvent.press(screen.getByLabelText('Lower stomach'));
    fireEvent(screen.getByLabelText('How strong was it?'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    fireEvent.press(screen.getByLabelText('Save'));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(createSymptomLog).toHaveBeenCalledWith(
      expect.objectContaining({ symptom_id: 'cramp-lower', intensity: 5 })
    );
  });

  it('lets a feeling be unpicked and a place cleared', () => {
    render(<NotGreatForm answeredAt={ANSWERED} onDone={jest.fn()} />);

    fireEvent.press(screen.getByLabelText('Bloating'));
    fireEvent.press(screen.getByLabelText('Bloating'));
    fireEvent.press(screen.getByLabelText('Head'));
    fireEvent.press(screen.getByLabelText('Head'));

    expect(screen.getByLabelText('Bloating')).not.toBeChecked();
    expect(screen.getByLabelText('Head')).not.toBeChecked();
    expect(screen.getByLabelText('Save')).toBeDisabled();
  });

  it('shows an error and stays open if saving fails', async () => {
    createSymptomLog.mockRejectedValue(new Error('Failed to create symptom log'));
    const onDone = jest.fn();
    render(<NotGreatForm answeredAt={ANSWERED} onDone={onDone} />);

    fireEvent.press(screen.getByLabelText('Cramping'));
    fireEvent.press(screen.getByLabelText('Save'));

    expect(await screen.findByText('Failed to create symptom log')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('can skip the details', () => {
    const onDone = jest.fn();
    render(<NotGreatForm answeredAt={ANSWERED} onDone={onDone} />);

    fireEvent.press(screen.getByLabelText('Just log “not great” for now'));

    expect(onDone).toHaveBeenCalled();
    expect(createSymptomLog).not.toHaveBeenCalled();
  });
});

describe('NotGreatSheet', () => {
  it('opens from the store and closes when skipped', () => {
    render(<NotGreatSheet />);
    expect(screen.queryByText('Sorry it’s a rough one. What’s going on?')).toBeNull();

    act(() => useNotGreatSheetStore.getState().open({ foodLogId: 'meal-1', answeredAt: ANSWERED }));
    fireEvent.press(screen.getByLabelText('Just log “not great” for now'));

    expect(useNotGreatSheetStore.getState().request).toBeNull();
  });
});
