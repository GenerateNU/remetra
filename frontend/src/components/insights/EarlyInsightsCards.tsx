import type { ReactNode } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import PlantHorizon from '../../assets/insights/plant-horizon.svg';
import PlantGrowing from '../../assets/insights/plant-growing.svg';
import InfoIcon from '../../assets/insights/info.svg';
import { DAYS_TO_FIRST_PATTERNS, type HeatmapDay, type SymptomLevel } from '../../utils/earlyInsights';

// Cards from Figma "Insights / Early, still growing" (Remetra Design, node 7304:1054).

/** Figma card drop shadow: 0 8 12 rgba(99,49,31,0.08). Same values as the weekly ProgressCard. */
export const CARD_SHADOW: ViewStyle = {
  shadowColor: '#63311f',
  shadowOpacity: 0.08,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 8 },
  elevation: 3,
};

function Card({ children, className, testID }: { children: ReactNode; className: string; testID?: string }) {
  return (
    <View
      testID={testID}
      style={CARD_SHADOW}
      className={`w-full rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white ${className}`}
    >
      {children}
    </View>
  );
}

function CardTitle({ children }: { children: string }) {
  return <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">{children}</Text>;
}

/** Figma "Growing": the plant, and how many of the first two weeks have been logged. */
export function GrowingCard({ daysLogged }: { daysLogged: number }) {
  const shown = Math.min(daysLogged, DAYS_TO_FIRST_PATTERNS);
  return (
    <Card testID="growing-card" className="items-center gap-[12px] p-[20px]">
      {/* Figma "Plant" (stage Growing): horizon line under the sprout, both 120x140 */}
      <View className="h-[140px] w-[120px]">
        <PlantHorizon width={120} height={140} style={{ position: 'absolute', top: 0, left: 0 }} />
        <PlantGrowing width={120} height={140} style={{ position: 'absolute', top: 0, left: 0 }} />
      </View>
      <Text className="text-center font-prata text-[20px] leading-[28px] text-remetra-text-primary">
        Your first insights are growing
      </Text>
      <Text className="text-center font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">
        Most people see their first patterns after about 2 weeks of logging. Until then, your plant shows how far
        you’ve come.
      </Text>
      <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">
        {`${shown} of ${DAYS_TO_FIRST_PATTERNS} days logged`}
      </Text>
    </Card>
  );
}

/** Figma "What happens next": three numbered step rows. */
export function NextStepsCard({ steps }: { steps: string[] }) {
  return (
    <Card testID="next-steps-card" className="gap-[4px] p-[16px]">
      <CardTitle>What happens next</CardTitle>
      {steps.map((step, i) => (
        <View key={step} className="w-full flex-row items-start gap-[14px] py-[12px]">
          <View className="size-[28px] items-center justify-center rounded-full bg-remetra-line-subtle">
            <Text className="font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] text-remetra-text-primary">
              {String(i + 1)}
            </Text>
          </View>
          <Text className="flex-1 font-figtree text-[14px] leading-[20px] text-remetra-text-primary">{step}</Text>
        </View>
      ))}
    </Card>
  );
}

const CELL_CLASS: Record<SymptomLevel, string> = {
  none: 'bg-remetra-fine-bg',
  mild: 'bg-remetra-ember-end',
  moderate: 'bg-remetra-trigger-line',
  strong: 'bg-remetra-trigger-line',
  not_logged: 'border-[0.5px] border-dashed border-remetra-chip-line bg-white',
};

const LEGEND: { level: SymptomLevel; label: string }[] = [
  { level: 'none', label: 'No symptoms' },
  { level: 'mild', label: 'Mild' },
  { level: 'moderate', label: 'Moderate' },
  { level: 'strong', label: 'Strong' },
  { level: 'not_logged', label: 'Not logged' },
];

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Figma "Heatmap cell": one day, 36px with a 10px corner (14px in the legend). */
function HeatmapCell({ level, size }: { level: SymptomLevel; size: 14 | 36 }) {
  return <View className={`rounded-[10px] ${CELL_CLASS[level]}`} style={{ width: size, height: size }} />;
}

/** Figma "Symptoms by day": the last three weeks, worst symptom per day. Tapping a day opens it. */
export function SymptomsByDayCard({ weeks, onSelectDay }: { weeks: HeatmapDay[][]; onSelectDay: (day: HeatmapDay) => void }) {
  return (
    <Card testID="symptoms-by-day-card" className="gap-[12px] p-[16px]">
      <CardTitle>Symptoms by day</CardTitle>
      <View className="w-full flex-row justify-between">
        {WEEKDAYS.map((label, i) => (
          <Text
            key={i}
            className="w-[36px] text-center font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary"
          >
            {label}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0].day} className="w-full flex-row justify-between">
          {week.map((cell) =>
            cell.isFuture ? (
              <View key={cell.day} testID={`heatmap-${cell.day}`} className="size-[36px]" />
            ) : (
              <Pressable
                key={cell.day}
                testID={`heatmap-${cell.day}`}
                onPress={() => onSelectDay(cell)}
                accessibilityRole="button"
                accessibilityLabel={`${cell.day}: ${LEGEND.find((l) => l.level === cell.level)?.label}`}
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
              >
                <HeatmapCell level={cell.level} size={36} />
              </Pressable>
            ),
          )}
        </View>
      ))}
      <View className="w-full flex-row flex-wrap items-center gap-x-[12px] gap-y-[8px]">
        {LEGEND.map(({ level, label }) => (
          <View key={level} className="flex-row items-center gap-[6px]">
            <HeatmapCell level={level} size={14} />
            <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">{label}</Text>
          </View>
        ))}
      </View>
      <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
        Tap a day to see what you logged.
      </Text>
    </Card>
  );
}

/** Figma "Info note" (Accent): icon and a short reminder on a warm-gray pill. */
export function InfoNote({ children }: { children: string }) {
  return (
    <View className="w-full flex-row items-center gap-[10px] rounded-[16px] bg-remetra-line-subtle px-[14px] py-[12px]">
      <InfoIcon width={18} height={18} />
      <Text className="flex-1 font-figtree text-[12px] leading-[16px] text-remetra-text-secondary">{children}</Text>
    </View>
  );
}
