import { useMemo, useState } from 'react';
import { SymptomsByDayCard } from './EarlyInsightsCards';
import { DayDetailSheet, dayEntries } from './DayDetailSheet';
import type { FoodLogResponse } from '../../api/food_log_service';
import type { SymptomLogResponse } from '../../api/symptom_log_service';
import { useBankStore } from '../../store/bankStore';
import { useUIStore } from '../../store/uiStore';
import { buildHeatmapWeeks, timestampForDay, type HeatmapDay } from '../../utils/earlyInsights';

/**
 * Figma "Symptoms by day" with its day sheet: tap a day to see what was logged, or to log a missed day.
 * Self-contained so both the early Insights screen and the weekly results screen can show it.
 * Food and symptom names come from the bank store, so the caller should have fetched foods and symptoms.
 */
export function SymptomsByDay({
  symptomLogs,
  foodLogs,
}: {
  symptomLogs: SymptomLogResponse[];
  foodLogs: FoodLogResponse[];
}) {
  const foods = useBankStore((s) => s.foods);
  const symptoms = useBankStore((s) => s.symptoms);
  const openLogModal = useUIStore((s) => s.openLogModal);
  const [selected, setSelected] = useState<HeatmapDay | null>(null);

  const weeks = useMemo(() => buildHeatmapWeeks(symptomLogs, foodLogs), [symptomLogs, foodLogs]);

  const entries = useMemo(() => {
    if (!selected || selected.level === 'not_logged') return [];
    const foodNames = Object.fromEntries(foods.map((f) => [f.id, f.name]));
    const symptomInfo = Object.fromEntries(symptoms.map((s) => [s.id, { name: s.name, location: s.location }]));
    return dayEntries(selected.day, symptomLogs, foodLogs, foodNames, symptomInfo);
  }, [selected, symptomLogs, foodLogs, foods, symptoms]);

  const logDay = (day: string) => {
    setSelected(null);
    openLogModal('select_type', timestampForDay(day));
  };

  return (
    <>
      <SymptomsByDayCard weeks={weeks} onSelectDay={setSelected} />
      <DayDetailSheet day={selected} entries={entries} onClose={() => setSelected(null)} onLogDay={logDay} />
    </>
  );
}
