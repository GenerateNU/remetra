import { fireEvent, render, screen } from '@testing-library/react-native';
import { MAX_MEALS, YourMeals } from '../YourMeals';

const foods = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `f${i}`, name: `Meal ${i}`, ingredients: ['a', 'b'] }));

const noop = jest.fn();

test('shows every saved meal when there are no more than the cap', () => {
  render(<YourMeals foods={foods(MAX_MEALS)} onLog={noop} onViewHistory={noop} />);

  expect(screen.getAllByLabelText(/^Log Meal \d+ again$/)).toHaveLength(MAX_MEALS);
});

test('caps the row at the first 5 meals', () => {
  render(<YourMeals foods={foods(15)} onLog={noop} onViewHistory={noop} />);

  expect(screen.getAllByLabelText(/^Log Meal \d+ again$/)).toHaveLength(MAX_MEALS);
  expect(screen.getByText('Meal 4')).toBeTruthy();
  expect(screen.queryByText('Meal 5')).toBeNull();
});

test('View History is there with or without saved meals', () => {
  const onViewHistory = jest.fn();
  const { rerender } = render(<YourMeals foods={foods(3)} onLog={noop} onViewHistory={onViewHistory} />);
  fireEvent.press(screen.getByText('View History'));
  expect(onViewHistory).toHaveBeenCalledTimes(1);

  rerender(<YourMeals foods={[]} onLog={noop} onViewHistory={onViewHistory} />);
  fireEvent.press(screen.getByLabelText('View History'));
  expect(onViewHistory).toHaveBeenCalledTimes(2);
});
