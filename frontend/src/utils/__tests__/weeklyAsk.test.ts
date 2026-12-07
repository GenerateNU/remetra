import { weeklyAskOpening } from '../weeklyAsk';
import type { WeeklyResultsResponse } from '../../api/weekly_results_service';

const now = new Date(2026, 11, 6, 15, 0); // Sunday, Dec 6 2026

function results(overrides: Partial<WeeklyResultsResponse> = {}): WeeklyResultsResponse {
  return {
    likely_trigger: [
      {
        id: 'onion-garlic',
        display_name: 'Onion & garlic family',
        is_group: true,
        member_slugs: [],
        members: [],
        label: 'likely_trigger',
      },
    ],
    looks_fine: Array.from({ length: 6 }, (_, index) => ({
      id: `fine-${index}`,
      display_name: `Group ${index + 1}`,
      is_group: false,
      member_slugs: [],
      members: [],
      label: 'looks_fine' as const,
    })),
    still_learning: [],
    no_clear_pattern: false,
    groups_checked: 7,
    groups_total: 26,
    first_meal_at: new Date(2026, 10, 22, 12, 0).toISOString(),
    ...overrides,
  };
}

describe('weeklyAskOpening', () => {
  it('builds the week N message from likely triggers and looks-fine groups', () => {
    const opening = weeklyAskOpening(results(), now);

    expect(opening.blocks[0]).toEqual({
      type: 'text',
      text: 'Your week 3 update is ready. Onion & garlic family is now a likely trigger, and six food groups look fine. Want me to walk you through it?',
    });
    expect(opening.blocks[1]).toEqual({ type: 'suggestions', items: ['Walk me through it', 'Not now'] });
    expect(opening.at.getDay()).toBe(0);
    expect(opening.at.getHours()).toBe(9);
  });

  it('says results are still on the way before the first week has settled', () => {
    const opening = weeklyAskOpening(results({ first_meal_at: new Date(2026, 11, 4, 12, 0).toISOString() }), now);

    expect(opening.blocks).toEqual([
      {
        type: 'text',
        text: 'Your first results are on the way. Keep logging each evening. Results only appear once they’re settled.',
      },
    ]);
  });

  it('names several triggers and a single food group', () => {
    const opening = weeklyAskOpening(
      results({
        likely_trigger: [
          {
            id: 'onion',
            display_name: 'Onion & garlic family',
            is_group: true,
            member_slugs: [],
            members: [],
            label: 'likely_trigger',
          },
          {
            id: 'dairy',
            display_name: 'Dairy',
            is_group: true,
            member_slugs: [],
            members: [],
            label: 'likely_trigger',
          },
        ],
        looks_fine: [
          {
            id: 'rice',
            display_name: 'Rice',
            is_group: false,
            member_slugs: [],
            members: [],
            label: 'looks_fine',
          },
        ],
      }),
      now
    );

    expect(opening.blocks[0]).toMatchObject({
      text: 'Your week 3 update is ready. Onion & garlic family and Dairy are now likely triggers, and one food group looks fine. Want me to walk you through it?',
    });
  });
});
