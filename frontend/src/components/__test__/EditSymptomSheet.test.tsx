import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { EditSymptomSheet } from '../EditSymptomSheet';
import { symptomLogService } from '../../api/symptom_log_service';
import { useBankStore } from '../../store/bankStore';
import { SymptomTimelineEntry } from '../../types/timeline';

jest.mock('react-native-safe-area-context', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use imports
  require('react-native-safe-area-context/jest/mock').default
);
jest.mock('../../api/symptom_log_service', () => ({
  symptomLogService: {
    updateSymptomLog: jest.fn().mockResolvedValue({}),
    createSymptomLog: jest.fn().mockResolvedValue({}),
    deleteSymptomLog: jest.fn().mockResolvedValue(undefined),
  },
}));

const entry: SymptomTimelineEntry = {
  type: 'symptom',
  id: 'log-1',
  name: 'Cramping — Lower stomach',
  location: 'Abdomen',
  sensation: 'Cramping',
  intensity: 4,
  duration: 30,
  notes: 'after lunch',
  timestamp: new Date('2026-12-01T14:00:00'),
};

beforeEach(() => {
  jest.clearAllMocks();
  useBankStore.setState({ symptoms: [] });
});

test('shows the saved chips as selected', async () => {
  render(<EditSymptomSheet entry={entry} visible onClose={jest.fn()} onDone={jest.fn()} />);
  // The sheet renders once its fonts finish loading
  expect((await screen.findByLabelText('Cramping')).props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('Lower stomach').props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('Upper stomach').props.accessibilityState.selected).toBe(false);
});

test('saving without changing the symptom updates the log in place', async () => {
  const onDone = jest.fn();
  render(<EditSymptomSheet entry={entry} visible onClose={jest.fn()} onDone={onDone} />);

  fireEvent.press(await screen.findByText('Save changes'));

  await waitFor(() => expect(onDone).toHaveBeenCalledWith({ kind: 'updated', patch: expect.objectContaining({ intensity: 4 }) }));
  expect(symptomLogService.updateSymptomLog).toHaveBeenCalledWith('log-1', expect.objectContaining({ intensity: 4 }));
  expect(symptomLogService.createSymptomLog).not.toHaveBeenCalled();
});

test('changing where it is logs it again under the new symptom, then deletes the old log', async () => {
  const addSymptom = jest.fn().mockResolvedValue('sym-2');
  useBankStore.setState({ addSymptom });
  const onDone = jest.fn();
  render(<EditSymptomSheet entry={entry} visible onClose={jest.fn()} onDone={onDone} />);

  fireEvent.press(await screen.findByLabelText('Upper stomach'));
  fireEvent.press(screen.getByText('Save changes'));

  await waitFor(() => expect(onDone).toHaveBeenCalledWith({ kind: 'replaced' }));
  expect(addSymptom).toHaveBeenCalledWith('Cramping — Upper stomach', 'Abdomen', 'Cramping');
  expect(symptomLogService.createSymptomLog).toHaveBeenCalledWith(
    expect.objectContaining({ symptom_id: 'sym-2', intensity: 4, duration: 30, notes: 'after lunch' })
  );
  expect(symptomLogService.deleteSymptomLog).toHaveBeenCalledWith('log-1');
});

test('reuses a matching symptom instead of creating a duplicate', async () => {
  const addSymptom = jest.fn();
  useBankStore.setState({
    addSymptom,
    symptoms: [{ id: 'sym-skin', name: 'Itchy skin — Skin', location: 'Skin', sensation: 'Itching' }],
  });
  render(<EditSymptomSheet entry={entry} visible onClose={jest.fn()} onDone={jest.fn()} />);

  fireEvent.press(await screen.findByLabelText('Itchy skin'));
  fireEvent.press(screen.getByLabelText('Skin'));
  fireEvent.press(screen.getByText('Save changes'));

  await waitFor(() =>
    expect(symptomLogService.createSymptomLog).toHaveBeenCalledWith(expect.objectContaining({ symptom_id: 'sym-skin' }))
  );
  expect(addSymptom).not.toHaveBeenCalled();
});

test('if logging the new symptom fails, the old log is kept', async () => {
  useBankStore.setState({ addSymptom: jest.fn().mockResolvedValue('sym-2') });
  (symptomLogService.createSymptomLog as jest.Mock).mockRejectedValueOnce(new Error('down'));
  const onDone = jest.fn();
  render(<EditSymptomSheet entry={entry} visible onClose={jest.fn()} onDone={onDone} />);

  fireEvent.press(await screen.findByLabelText('Head'));
  fireEvent.press(screen.getByText('Save changes'));

  expect(await screen.findByText('Couldn’t save your changes. Please try again.')).toBeTruthy();
  expect(symptomLogService.deleteSymptomLog).not.toHaveBeenCalled();
  expect(onDone).not.toHaveBeenCalled();
});
