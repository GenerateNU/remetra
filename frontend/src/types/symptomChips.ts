/**
 * The short chip lists from the Figma symptom sheets.
 *
 * Each chip shows a friendly label but saves one of the values in symptomOptions.ts, because the
 * backend routes symptoms to a family from those exact values (backend/data/symptom_routing.yaml):
 * "Lower stomach" must be saved as "Abdomen" to count as a GI symptom. The label is kept in the
 * symptom's name ("Cramping — Lower stomach") so the sheet can show the same chip again.
 */

export interface SymptomChip {
  label: string;
  value: string;
}

export const SENSATION_CHIPS: SymptomChip[] = [
  { label: 'Cramping', value: 'Cramping' },
  { label: 'Bloating', value: 'Bloating' },
  { label: 'Nausea', value: 'Nausea' },
  { label: 'Headache', value: 'Pain' },
  { label: 'Itchy skin', value: 'Itching' },
  { label: 'Joint pain', value: 'Aching' },
  { label: 'Tired', value: 'Fatigue' },
];

export const LOCATION_CHIPS: SymptomChip[] = [
  { label: 'Lower stomach', value: 'Abdomen' },
  { label: 'Upper stomach', value: 'Abdomen' },
  { label: 'Head', value: 'Head' },
  { label: 'Skin', value: 'Skin' },
  { label: 'Joints', value: 'Joints (Multiple)' },
];

const NAME_SEPARATOR = ' — ';

export function symptomName(sensation: SymptomChip, location: SymptomChip): string {
  return `${sensation.label}${NAME_SEPARATOR}${location.label}`;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The chip to show as selected for a saved value. Uses the label in the symptom's name when it
 * matches, else the only chip with that value. Otherwise returns a one-off chip for the saved
 * value, so nothing the person logged is hidden or silently changed.
 */
export function chipFor(chips: SymptomChip[], savedValue: string, nameLabel: string | undefined): SymptomChip {
  const byLabel = nameLabel ? chips.find((c) => same(c.label, nameLabel) && same(c.value, savedValue)) : undefined;
  if (byLabel) return byLabel;
  const byValue = chips.filter((c) => same(c.value, savedValue));
  if (byValue.length === 1) return byValue[0];
  return { label: savedValue, value: savedValue };
}

/** The sensation and location labels in a name like "Cramping — Lower stomach" */
export function labelsFromName(name: string): { sensation?: string; location?: string } {
  const [sensation, location] = name.split(NAME_SEPARATOR);
  return { sensation, location };
}
