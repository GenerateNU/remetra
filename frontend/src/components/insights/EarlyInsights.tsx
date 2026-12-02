import { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Prata_400Regular } from '@expo-google-fonts/prata';
import { Figtree_400Regular, Figtree_600SemiBold } from '@expo-google-fonts/figtree';
import { SkyBackground } from '../weekly/SkyBackground';
import { GrowingCard, InfoNote, NextStepsCard } from './EarlyInsightsCards';
import { SymptomsByDay } from './SymptomsByDay';
import type { FoodLogResponse } from '../../api/food_log_service';
import type { SymptomLogResponse } from '../../api/symptom_log_service';
import { useAppNavigation } from '../../navigation/hooks';
import { shortDate, weekdayDate } from '../../utils/weeklyUpdate';
import { loggedDays, upcomingUpdate } from '../../utils/earlyInsights';

/**
 * Figma "Insights / Early, still growing" (Remetra Design, node 7304:1054). Takes over the Analysis tab until
 * there are enough logs for an analysis.
 */
export function EarlyInsights({
  symptomLogs,
  foodLogs,
}: {
  symptomLogs: SymptomLogResponse[];
  foodLogs: FoodLogResponse[];
}) {
  const [fontsLoaded, fontError] = useFonts({ Prata_400Regular, Figtree_400Regular, Figtree_600SemiBold });
  const navigation = useAppNavigation();
  const daysLogged = useMemo(() => loggedDays(symptomLogs, foodLogs).size, [symptomLogs, foodLogs]);
  const update = upcomingUpdate(foodLogs);

  // Text drawn before its font loads stays in the system font, so hold everything until the fonts are ready
  if (!fontsLoaded && !fontError) {
    return (
      <View className="flex-1 bg-white">
        <ActivityIndicator testID="early-insights-loading" color="#b2939b" style={{ marginTop: 120 }} />
      </View>
    );
  }

  const eyebrow = `${update.isFirst ? 'First' : 'Next'} update ${weekdayDate(update.date)}`;
  const steps = [
    update.isFirst
      ? `Every Sunday you get a weekly update, starting ${shortDate(update.date)}.`
      : 'Every Sunday you get a weekly update.',
    'Early updates say “still learning” for most foods. That’s normal.',
    'After about 2 weeks, foods that look fine start to show up, and your plant blooms when Remetra finds something new.',
  ];

  return (
    <View testID="early-insights" className="flex-1 bg-white">
      <SkyBackground height={380} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, gap: 16, paddingHorizontal: 16, paddingTop: 54, paddingBottom: 48 }}>
        {/* Figma "Top bar" (Large): eyebrow date and Prata title */}
        <View className="w-full gap-[2px] px-[8px] py-[12px]">
          <Text className="font-figtree-semibold text-[12px] uppercase leading-[16px] tracking-[0.96px] text-remetra-text-tertiary">
            {eyebrow}
          </Text>
          <Text className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">Insights</Text>
        </View>
        {/* Dev builds only: reach the weekly results screens (and their sample switcher) before 30 logs */}
        {__DEV__ && (
          <Pressable
            testID="dev-open-weekly-results"
            onPress={() => navigation.navigate('WeeklyResults')}
            accessibilityRole="button"
            className="rounded-[16px] border border-dashed border-remetra-chip-line px-[12px] py-[10px]"
          >
            <Text className="font-figtree-semibold text-[12px] text-remetra-text-tertiary">
              DEV · Open weekly results (sample data inside) ›
            </Text>
          </Pressable>
        )}
        <GrowingCard daysLogged={daysLogged} />
        <NextStepsCard steps={steps} />
        <SymptomsByDay symptomLogs={symptomLogs} foodLogs={foodLogs} />
        <InfoNote>Log calm days too. A day with no symptoms is as useful as a hard one.</InfoNote>
        <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
          These are patterns in your logs, not a diagnosis.
        </Text>
      </ScrollView>
    </View>
  );
}
