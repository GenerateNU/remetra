import { render, screen } from '@testing-library/react-native';
import { TodaySoFar } from '../TodaySoFar';
import type { TimelineEntry } from '../../../types/timeline';

const at = (h: number, m = 0) => new Date(2026, 11, 4, h, m);

const breakfast: TimelineEntry = {
  type: 'food', id: 'f1', name: 'Yogurt bowl', ingredients: [], quantity: '1 serving(s)', notes: null, timestamp: at(8, 10),
};
const lunch: TimelineEntry = {
  type: 'food', id: 'f2', name: 'Turkey sandwich', ingredients: [], quantity: null, notes: null, timestamp: at(12, 45),
};

const noop = () => {};

test('a check-in is listed with the logs, in time order', () => {
  render(
    <TodaySoFar state="calm" entries={[breakfast, lunch]} checkIn={{ choice: 'okay', at: at(14, 14) }} onAddSymptom={noop} />
  );

  expect(screen.getByText('Felt okay')).toBeTruthy();
  expect(screen.getByText('Quick check-in')).toBeTruthy();
  const titles = screen.getAllByText(/Yogurt bowl|Turkey sandwich|Felt okay/).map((t) => t.props.children);
  expect(titles).toEqual(['Yogurt bowl', 'Turkey sandwich', 'Felt okay']);
});

test('food rows show their meal, not the quantity', () => {
  render(<TodaySoFar state="calm" entries={[breakfast, lunch]} onAddSymptom={noop} />);

  expect(screen.getByText('Breakfast')).toBeTruthy();
  expect(screen.getByText('Lunch')).toBeTruthy();
  expect(screen.queryByText('1 serving(s)')).toBeNull();
});

test('a check-in alone replaces the empty note', () => {
  render(<TodaySoFar state="day_one" entries={[]} checkIn={{ choice: 'not_great', at: at(9) }} onAddSymptom={noop} />);

  expect(screen.getByText('Not feeling great')).toBeTruthy();
  expect(screen.queryByText(/Your first day/)).toBeNull();
});

test('without a check-in, an empty day still shows its note', () => {
  render(<TodaySoFar state="day_one" entries={[]} checkIn={null} onAddSymptom={noop} />);

  expect(screen.getByText('Your first day. Log anything to start, even a calm day counts.')).toBeTruthy();
});
