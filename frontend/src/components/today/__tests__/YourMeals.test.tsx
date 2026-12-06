import { fireEvent, render, screen } from '@testing-library/react-native';
import { MAX_MEALS, YourMeals } from '../YourMeals';

const foods = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `f${i}`, name: `Meal ${i}`, ingredients: ['a', 'b'] }));

const noop = jest.fn();

test('shows every saved meal when there are no more than the cap', () => {
  render(<YourMeals foods={foods(MAX_MEALS)} onLog={noop} onAddExtras={noop} onSeeAll={noop} />);

  expect(screen.getAllByLabelText(/^Log Meal \d+ again$/)).toHaveLength(MAX_MEALS);
});

test('caps the row at the first 5 meals and leaves the rest to See all', () => {
  const onSeeAll = jest.fn();
  render(<YourMeals foods={foods(15)} onLog={noop} onAddExtras={noop} onSeeAll={onSeeAll} />);

  expect(screen.getAllByLabelText(/^Log Meal \d+ again$/)).toHaveLength(MAX_MEALS);
  expect(screen.getByText('Meal 4')).toBeTruthy();
  expect(screen.queryByText('Meal 5')).toBeNull();

  fireEvent.press(screen.getByLabelText('See all meals'));
  expect(onSeeAll).toHaveBeenCalled();
});
