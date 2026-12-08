import { fireEvent, render, screen } from '@testing-library/react-native';
import { LogDateTimePicker } from '../LogDateTimePicker';

// The native spinner can't render under jest, so stand in a View that keeps its props
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (props: object) => <View {...props} /> };
});

const lunch = new Date(2026, 11, 6, 12, 30);

test('the spinner always uses its light look, so it stays readable in dark mode (#225)', () => {
  render(<LogDateTimePicker value={lunch} onChange={jest.fn()} />);
  fireEvent.press(screen.getByText('Change'));

  const picker = screen.getByTestId('log-date-time-picker');
  expect(picker.props.themeVariant).toBe('light');
  expect(picker.props.textColor).toBe('#3B2A24');
});

test('Done saves the time picked in the spinner', () => {
  const onChange = jest.fn();
  render(<LogDateTimePicker value={lunch} onChange={onChange} />);
  fireEvent.press(screen.getByText('Change'));

  const breakfast = new Date(2026, 11, 6, 8, 15);
  fireEvent(screen.getByTestId('log-date-time-picker'), 'onChange', { type: 'set' }, breakfast);
  fireEvent.press(screen.getByText('Done'));

  expect(onChange).toHaveBeenCalledWith(breakfast);
  expect(screen.queryByTestId('log-date-time-picker')).toBeNull();
});

test('Cancel keeps the original time', () => {
  const onChange = jest.fn();
  render(<LogDateTimePicker value={lunch} onChange={onChange} />);
  fireEvent.press(screen.getByText('Change'));

  fireEvent(screen.getByTestId('log-date-time-picker'), 'onChange', { type: 'set' }, new Date(2026, 11, 6, 8, 15));
  fireEvent.press(screen.getByText('Cancel'));

  expect(onChange).not.toHaveBeenCalled();
});
