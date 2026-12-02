import { fireEvent, render, screen } from '@testing-library/react-native';
import { EarlyInsights } from '../insights/EarlyInsights';
import { useBankStore } from '../../store/bankStore';
import { useUIStore } from '../../store/uiStore';
import { toDayKey } from '../../utils/dayKey';
import type { FoodLogResponse } from '../../api/food_log_service';
import type { SymptomLogResponse } from '../../api/symptom_log_service';

jest.mock('expo-font', () => ({ useFonts: () => [true] }));
jest.mock('@expo-google-fonts/prata', () => ({ Prata_400Regular: 0 }));
jest.mock('@expo-google-fonts/figtree', () => ({ Figtree_400Regular: 0, Figtree_600SemiBold: 0 }));
jest.mock('../weekly/SkyBackground', () => ({ SkyBackground: () => null }));
const mockNavigate = jest.fn();
jest.mock('../../navigation/hooks', () => ({ useAppNavigation: () => ({ navigate: mockNavigate }) }));

// Logs relative to today so they always land inside the three-week grid
function daysAgo(n: number, hour = 12): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
}

const twoDaysAgo = daysAgo(2);
const foodLogs: FoodLogResponse[] = [
  {
    id: 'f1',
    food_id: 'food-1',
    quantity: '1 bowl',
    timestamp: daysAgo(2, 8).toISOString(),
    notes: null,
    username: 'u',
    created_at: '',
  },
];
const symptomLogs: SymptomLogResponse[] = [
  {
    id: 's1',
    symptom_id: 'sym-1',
    intensity: 5,
    timestamp: daysAgo(2, 14).toISOString(),
    duration: null,
    notes: null,
    username: 'u',
    created_at: '',
    family: 'gi',
    route: 'model',
    safety_message: null,
  },
];

beforeEach(() => {
  useBankStore.setState({
    foods: [{ id: 'food-1', name: 'Yogurt bowl', ingredients: [] }],
    symptoms: [{ id: 'sym-1', name: 'Bloating', location: 'Lower stomach', sensation: 'Pressure' }],
  });
  useUIStore.setState({ showLogModal: false });
});

describe('EarlyInsights', () => {
  it('shows the growing card with days logged, next steps and the heatmap', () => {
    render(<EarlyInsights symptomLogs={symptomLogs} foodLogs={foodLogs} />);

    expect(screen.getByText('Your first insights are growing')).toBeTruthy();
    expect(screen.getByText('1 of 14 days logged')).toBeTruthy();
    expect(screen.getByText('What happens next')).toBeTruthy();
    expect(screen.getByText('Symptoms by day')).toBeTruthy();
    expect(screen.getByText(/^First update /)).toBeTruthy();
  });

  it('caps the days logged at 14', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...foodLogs[0], id: `f${i}`, timestamp: daysAgo(i).toISOString() }));

    render(<EarlyInsights symptomLogs={[]} foodLogs={many} />);

    expect(screen.getByText('14 of 14 days logged')).toBeTruthy();
  });

  it('opens a logged day with its food and symptom rows', () => {
    render(<EarlyInsights symptomLogs={symptomLogs} foodLogs={foodLogs} />);

    fireEvent.press(screen.getByTestId(`heatmap-${toDayKey(twoDaysAgo)}`));

    expect(screen.getByText('Moderate symptoms. Here’s what you logged.')).toBeTruthy();
    expect(screen.getByText('Yogurt bowl')).toBeTruthy();
    expect(screen.getByText('1 bowl')).toBeTruthy();
    expect(screen.getByText('Bloating')).toBeTruthy();
    expect(screen.getByText('Lower stomach')).toBeTruthy();
    expect(screen.getByText('Intensity 5')).toBeTruthy();

    fireEvent.press(screen.getByText('Close'));
    expect(screen.queryByTestId('day-sheet')).toBeNull();
  });

  it('offers to log a missed day, opening the log modal on that day', () => {
    render(<EarlyInsights symptomLogs={symptomLogs} foodLogs={foodLogs} />);
    const missed = daysAgo(1);

    fireEvent.press(screen.getByTestId(`heatmap-${toDayKey(missed)}`));
    expect(screen.getByText('Not logged. Missed days don’t count either way.')).toBeTruthy();
    fireEvent.press(screen.getByText('Log this day now'));

    const { showLogModal, initialLogTimestamp } = useUIStore.getState();
    expect(showLogModal).toBe(true);
    expect(toDayKey(initialLogTimestamp)).toBe(toDayKey(missed));
    expect(screen.queryByTestId('day-sheet')).toBeNull();
  });

  it('has a dev-only link to the weekly results screens', () => {
    render(<EarlyInsights symptomLogs={[]} foodLogs={[]} />);

    fireEvent.press(screen.getByTestId('dev-open-weekly-results'));

    expect(mockNavigate).toHaveBeenCalledWith('WeeklyResults');
  });

  it('hides the dev link outside dev builds', () => {
    const dev = (global as any).__DEV__;
    (global as any).__DEV__ = false;
    try {
      render(<EarlyInsights symptomLogs={[]} foodLogs={[]} />);
      expect(screen.queryByTestId('dev-open-weekly-results')).toBeNull();
    } finally {
      (global as any).__DEV__ = dev;
    }
  });
});
