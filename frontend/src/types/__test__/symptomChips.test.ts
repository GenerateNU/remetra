import { chipFor, labelsFromName, LOCATION_CHIPS, SENSATION_CHIPS, symptomName } from '../symptomChips';
import { locationOptions, sensationOptions } from '../symptomOptions';

test('every chip saves a value the backend routing knows, except Nausea', () => {
  // Nausea has no entry in symptomOptions; GI routing only looks at location, so it still counts as GI
  for (const chip of SENSATION_CHIPS.filter((c) => c.label !== 'Nausea')) {
    expect(sensationOptions).toContain(chip.value);
  }
  for (const chip of LOCATION_CHIPS) {
    expect(locationOptions).toContain(chip.value);
  }
});

test('both stomach chips save Abdomen so they stay in the GI family', () => {
  expect(LOCATION_CHIPS.filter((c) => c.value === 'Abdomen').map((c) => c.label)).toEqual([
    'Lower stomach',
    'Upper stomach',
  ]);
});

test('the name keeps the labels so the same chips come back', () => {
  const name = symptomName(SENSATION_CHIPS[0], LOCATION_CHIPS[1]);
  expect(name).toBe('Cramping — Upper stomach');
  const labels = labelsFromName(name);
  expect(chipFor(LOCATION_CHIPS, 'Abdomen', labels.location).label).toBe('Upper stomach');
  expect(chipFor(SENSATION_CHIPS, 'Cramping', labels.sensation).label).toBe('Cramping');
});

test('a saved value with one matching chip selects it without the name', () => {
  expect(chipFor(SENSATION_CHIPS, 'fatigue', undefined).label).toBe('Tired');
  expect(chipFor(LOCATION_CHIPS, 'Skin', 'something else').label).toBe('Skin');
});

test('an ambiguous or unknown saved value becomes its own chip', () => {
  expect(chipFor(LOCATION_CHIPS, 'Abdomen', undefined)).toEqual({ label: 'Abdomen', value: 'Abdomen' });
  expect(chipFor(LOCATION_CHIPS, 'Knees', undefined)).toEqual({ label: 'Knees', value: 'Knees' });
});
