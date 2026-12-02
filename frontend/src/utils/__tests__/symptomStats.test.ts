import type { SymptomLogResponse } from '../../api/symptom_log_service';
import { symptomCounts } from '../symptomStats';
import { symptomWeekCount } from '../../components/SymptomsOverTimeChart';

jest.mock('victory-native', () => ({}));

const log = (symptom_id: string, intensity: number, timestamp = '2026-12-01T12:00:00Z') =>
  ({ id: `${symptom_id}-${intensity}-${timestamp}`, symptom_id, intensity, timestamp }) as SymptomLogResponse;

const symptoms = [
  { id: 'a', name: 'A', location: 'Head', sensation: 'Ache' },
  { id: 'b', name: 'B', location: 'Gut', sensation: 'Cramp' },
  { id: 'c', name: 'C', location: 'Skin', sensation: 'Itch' },
];

describe('symptomCounts', () => {
  it('counts and averages per symptom, most logged first, dropping unlogged symptoms', () => {
    const result = symptomCounts([log('a', 3), log('b', 2), log('b', 5), log('b', 6)], symptoms);

    expect(result.map((s) => [s.symptomId, s.count, s.avgIntensity])).toEqual([
      ['b', 3, 4.3],
      ['a', 1, 3],
    ]);
  });

  it('ignores logs for symptoms not in the bank', () => {
    expect(symptomCounts([log('zzz', 5)], symptoms)).toEqual([]);
  });
});

describe('symptomWeekCount', () => {
  it('counts distinct Monday-start weeks', () => {
    expect(
      symptomWeekCount([
        log('a', 1, '2026-11-24T12:00:00Z'), // Tue
        log('a', 1, '2026-11-26T12:00:00Z'), // Thu, same week
        log('a', 1, '2026-12-01T12:00:00Z'), // next Tue
      ]),
    ).toBe(2);
  });
});
