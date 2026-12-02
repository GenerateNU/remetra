import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { FINE_PRINT, TriggerCard, WHY_BY_CATEGORY, whyParagraphs } from '../weekly/TriggerCard';
import { LooksFineCard } from '../weekly/LooksFineCard';
import { StillLearningCard } from '../weekly/StillLearningCard';
import { ProgressCard } from '../weekly/ProgressCard';
import { BloomRing } from '../weekly/BloomRing';
import { withGroupTrigger, withTrigger } from '../../api/__fixtures__/weeklyResults';

describe('TriggerCard', () => {
  it('shows the food, the likely trigger tag, and pattern-not-diagnosis copy', () => {
    // Arrange / Act
    render(<TriggerCard item={withTrigger.likely_trigger[0]} />);

    // Assert
    expect(screen.getByText('Onion & garlic family')).toBeTruthy();
    expect(screen.getByText('Likely trigger')).toBeTruthy();
    expect(screen.getByText(/discussing it with your clinician or dietitian/)).toBeTruthy();
  });
});

describe('TriggerCard expanded', () => {
  it('expands to the spec sections and collapses with Show less', () => {
    render(<TriggerCard item={withTrigger.likely_trigger[0]} />);
    expect(screen.queryByTestId('trigger-details-fructans_allium')).toBeNull();

    fireEvent.press(screen.getByText('Why might this happen?'));

    expect(screen.getByTestId('trigger-details-fructans_allium')).toBeTruthy();
    for (const heading of ['What’s in this group', 'Why it can cause symptoms', 'How we noticed it', 'What to do next']) {
      expect(screen.getByText(heading)).toBeTruthy();
    }
    expect(
      screen.getByText('Fructan carbohydrates from Allium plants: onion, garlic, leek, shallot and scallion bulbs.'),
    ).toBeTruthy();
    expect(screen.getByText(WHY_BY_CATEGORY.fodmap)).toBeTruthy();
    expect(screen.getByText(FINE_PRINT)).toBeTruthy();

    fireEvent.press(screen.getByText('Show less'));
    expect(screen.queryByTestId('trigger-details-fructans_allium')).toBeNull();
  });

  it('lists every member of a group and explains each category once', () => {
    render(<TriggerCard item={withGroupTrigger.likely_trigger[0]} />);

    fireEvent.press(screen.getByText('Why might this happen?'));

    expect(screen.getByText('Milk sugar (lactose)')).toBeTruthy();
    expect(screen.getByText('Milk protein')).toBeTruthy();
    expect(screen.getByText(WHY_BY_CATEGORY.fodmap)).toBeTruthy();
    expect(screen.getByText(WHY_BY_CATEGORY.protein_allergen)).toBeTruthy();
  });

  it('skips categories it has no text for', () => {
    expect(
      whyParagraphs([
        { slug: 'a', display_name: 'A', category: 'fodmap', definition: null },
        { slug: 'b', display_name: 'B', category: 'fodmap', definition: null },
        { slug: 'c', display_name: 'C', category: 'new_category', definition: null },
      ]),
    ).toEqual([WHY_BY_CATEGORY.fodmap]);
  });
});

describe('LooksFineCard', () => {
  it('shows one chip per food', () => {
    render(<LooksFineCard items={withTrigger.looks_fine} />);

    const card = screen.getByTestId('looks-fine-card');
    expect(within(card).getByText('Wheat, rye & barley (gluten or wheat carbs)')).toBeTruthy();
    expect(within(card).getByText('Egg')).toBeTruthy();
    expect(screen.getByTestId('looks-fine-wheat')).toBeTruthy();
  });
});

describe('StillLearningCard', () => {
  it.each([
    [1, '1 food group'],
    [3, '3 food groups'],
  ])('shows %i as "%s"', (count, text) => {
    render(<StillLearningCard count={count} />);

    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText('Still learning')).toBeTruthy();
  });
});

describe('ProgressCard', () => {
  it('shows the counts and next update, and links to the results', () => {
    const onSeeInsights = jest.fn();
    render(<ProgressCard checked={15} total={35} nextUpdate="Sunday, Oct 27" onSeeInsights={onSeeInsights} />);

    expect(screen.getByText('We’ve checked 15 of 35 food groups')).toBeTruthy();
    expect(screen.getByText('Next update Sunday, Oct 27')).toBeTruthy();
    fireEvent.press(screen.getByText('See insights'));
    expect(onSeeInsights).toHaveBeenCalled();
  });
});

describe('BloomRing', () => {
  it('draws no progress arc at zero', () => {
    render(<BloomRing progress={0} />);

    expect(screen.queryByTestId('bloom-ring-progress')).toBeNull();
  });

  it('draws the arc in proportion to progress', () => {
    render(<BloomRing progress={0.5} />);

    const [dash, gap] = String(screen.getByTestId('bloom-ring-progress').props.strokeDasharray)
      .split(/[ ,]+/)
      .map(Number);
    expect(dash / gap).toBeCloseTo(0.5);
  });
});
