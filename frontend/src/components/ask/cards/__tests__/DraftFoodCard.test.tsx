import { fireEvent, render, screen } from '@testing-library/react-native';
import { DraftFoodCard } from '../DraftFoodCard';
import type { ChatCard } from '../../../../types/chat';

type FoodCard = Extract<ChatCard, { type: 'draft_food' }>;

const draft = (overrides: Partial<FoodCard> = {}): FoodCard => ({
  type: 'draft_food',
  food: 'Grilled cheese',
  meal: 'Snack',
  loggedAt: '2026-12-07T21:42:00',
  ingredients: ['gluten-free bread', 'cheddar'],
  status: 'draft',
  ...overrides,
});

describe('DraftFoodCard', () => {
  it('shows the food, meal, time and ingredients as a draft', () => {
    const onSave = jest.fn();
    const onEdit = jest.fn();
    render(<DraftFoodCard card={draft()} onSave={onSave} onEdit={onEdit} />);

    expect(screen.getByText('Food entry')).toBeTruthy();
    expect(screen.getByText('Not saved yet')).toBeTruthy();
    expect(screen.getByText('Grilled cheese')).toBeTruthy();
    expect(screen.getByText('Snack · 9:42 PM')).toBeTruthy();
    expect(screen.getByText('gluten-free bread, cheddar')).toBeTruthy();

    fireEvent.press(screen.getByText('Save to log'));
    fireEvent.press(screen.getByText('Edit'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('leaves out the ingredients line when there are none', () => {
    render(<DraftFoodCard card={draft({ ingredients: undefined })} onSave={jest.fn()} onEdit={jest.fn()} />);

    expect(screen.queryByText('gluten-free bread, cheddar')).toBeNull();
  });

  it('keeps the details and swaps the buttons for the saved banner once saved', () => {
    render(<DraftFoodCard card={draft({ status: 'saved' })} onSave={jest.fn()} onEdit={jest.fn()} />);

    expect(screen.getByText('Grilled cheese')).toBeTruthy();
    expect(screen.getByText('Saved to today’s log')).toBeTruthy();
    expect(screen.queryByText('Not saved yet')).toBeNull();
    expect(screen.queryByText('Save to log')).toBeNull();
  });

  it('shows the error note when saving failed', () => {
    render(<DraftFoodCard card={draft({ status: 'error' })} onSave={jest.fn()} onEdit={jest.fn()} />);

    expect(screen.getByText('Couldn’t save that entry. Please try again.')).toBeTruthy();
    expect(screen.getByText('Save to log')).toBeTruthy();
  });
});
