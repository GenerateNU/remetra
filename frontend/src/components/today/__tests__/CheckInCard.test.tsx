import { fireEvent, render, screen } from '@testing-library/react-native';
import { CheckInCard } from '../CheckInCard';

const at = () => new Date(2026, 11, 1, 14, 14);

test('shows the three options until one is picked', () => {
  render(<CheckInCard now={at} />);

  expect(screen.getByText('How are you feeling right now?')).toBeTruthy();
  expect(screen.getByText('I feel good')).toBeTruthy();
  expect(screen.getByText('Okay')).toBeTruthy();
  expect(screen.getByText('Not great')).toBeTruthy();
});

test('picking an option shows the checked-in state with the time', () => {
  render(<CheckInCard now={at} />);

  fireEvent.press(screen.getByLabelText('Okay'));

  expect(screen.getByText("You're feeling okay")).toBeTruthy();
  expect(screen.getByText(/Checked in at 2:14\sPM/)).toBeTruthy();
  expect(screen.queryByText('How are you feeling right now?')).toBeNull();
});

test('Change reopens the options', () => {
  render(<CheckInCard now={at} />);
  fireEvent.press(screen.getByLabelText('I feel good'));
  expect(screen.getByText("You're feeling good")).toBeTruthy();

  fireEvent.press(screen.getByLabelText('Change check-in'));

  expect(screen.getByText('How are you feeling right now?')).toBeTruthy();
  expect(screen.queryByText("You're feeling good")).toBeNull();
});

test('reports each pick, so Today can open the symptom log on Not great', () => {
  const onChoose = jest.fn();
  render(<CheckInCard now={at} onChoose={onChoose} />);

  fireEvent.press(screen.getByLabelText('Not great'));

  expect(onChoose).toHaveBeenCalledWith({ choice: 'not_great', at: at() });
  expect(screen.getByText("You're not feeling great")).toBeTruthy();
});

test('shows a check-in saved earlier as already answered', () => {
  render(<CheckInCard now={at} saved={{ choice: 'good', at: new Date(2026, 11, 1, 9, 5) }} />);

  expect(screen.getByText("You're feeling good")).toBeTruthy();
  expect(screen.getByText(/Checked in at 9:05\sAM/)).toBeTruthy();
});
