import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SymptomsOverTimeScreen } from '../SymptomsOverTimeScreen';
import { symptomLogService, type SymptomLogResponse } from '../../../api/symptom_log_service';
import { useBankStore } from '../../../store/bankStore';
import { ApiError } from '../../../api/client';

jest.mock('expo-font', () => ({ useFonts: () => [true] }));
jest.mock('@expo-google-fonts/prata', () => ({ Prata_400Regular: 0 }));
jest.mock('@expo-google-fonts/figtree', () => ({ Figtree_400Regular: 0, Figtree_600SemiBold: 0 }));
jest.mock('../../../components/weekly/SkyBackground', () => ({ SkyBackground: () => null }));
// Victory doesn't load under jest; symptomWeekCount is tested in utils/__tests__/symptomStats.test.ts
jest.mock('victory-native', () => ({}));
jest.mock('../../../components/SymptomsOverTimeChart', () => ({
  ...jest.requireActual('../../../components/SymptomsOverTimeChart'),
  SymptomsOverTimeChart: () => null,
}));
jest.mock('../../../api/symptom_log_service', () => ({
  symptomLogService: { getMySymptomLogs: jest.fn() },
}));
const mockGoBack = jest.fn();
jest.mock('../../../navigation/hooks', () => ({
  useAppNavigation: () => ({ goBack: mockGoBack }),
}));

const mockGetLogs = symptomLogService.getMySymptomLogs as jest.Mock;
const DAY_MS = 24 * 60 * 60 * 1000;

function log(id: string, symptomId: string, intensity: number, daysAgo: number): SymptomLogResponse {
  const timestamp = new Date(Date.now() - daysAgo * DAY_MS).toISOString();
  return {
    id,
    symptom_id: symptomId,
    intensity,
    timestamp,
    duration: null,
    notes: null,
    username: 'u',
    created_at: timestamp,
    family: null,
    route: 'model',
    safety_message: null,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  useBankStore.setState({
    symptoms: [
      { id: 'bloat', name: 'Bloating', location: 'Stomach', sensation: 'Pressure' },
      { id: 'head', name: 'Headache', location: 'Head', sensation: 'Throbbing' },
      { id: 'itch', name: 'Itching', location: 'Skin', sensation: 'Itch' },
    ],
    fetchSymptoms: jest.fn().mockResolvedValue(undefined),
  });
});

async function renderWith(logs: SymptomLogResponse[]) {
  mockGetLogs.mockResolvedValue(logs);
  render(<SymptomsOverTimeScreen />);
  await waitFor(() => expect(screen.queryByTestId('symptoms-over-time-loading')).toBeNull());
}

describe('SymptomsOverTimeScreen', () => {
  it('shows the chart and one row per symptom, most logged first, with count and average severity', async () => {
    await renderWith([log('1', 'head', 4, 1), log('2', 'bloat', 2, 1), log('3', 'bloat', 5, 15), log('4', 'bloat', 6, 16)]);

    expect(screen.getByTestId('symptoms-over-time-chart')).toBeTruthy();
    expect(screen.getByText('Bloating')).toBeTruthy();
    expect(screen.getByText('3 times')).toBeTruthy();
    expect(screen.getByText('Avg severity 4.3 / 10')).toBeTruthy();
    expect(screen.getByText('1 time')).toBeTruthy();
    expect(screen.queryByText('Itching')).toBeNull();

    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Bloating')).toBeLessThan(tree.indexOf('Headache'));
  });

  it('explains the missing chart when every log is in one week', async () => {
    await renderWith([log('1', 'head', 4, 0)]);

    expect(screen.getByTestId('symptoms-over-time-one-week')).toBeTruthy();
    expect(screen.queryByTestId('symptoms-over-time-chart')).toBeNull();
    expect(screen.getByText('Headache')).toBeTruthy();
  });

  it('shows an empty message with no symptom logs', async () => {
    await renderWith([]);

    expect(screen.getByTestId('symptoms-over-time-empty')).toBeTruthy();
  });

  it('shows the error and retries', async () => {
    mockGetLogs.mockRejectedValueOnce(new ApiError('Failed to fetch symptom logs'));
    mockGetLogs.mockResolvedValueOnce([log('1', 'head', 4, 0)]);
    render(<SymptomsOverTimeScreen />);

    fireEvent.press(await screen.findByText('Try again'));

    expect(await screen.findByText('Headache')).toBeTruthy();
  });

  it('goes back', async () => {
    await renderWith([]);

    fireEvent.press(screen.getByText('Back'));

    expect(mockGoBack).toHaveBeenCalled();
  });
});
