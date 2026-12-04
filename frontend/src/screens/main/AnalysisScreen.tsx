import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';
import { BackgroundGradient } from '../../components/BackgroundGradient';
import { SymptomsOverTimeChart } from '../../components/SymptomsOverTimeChart';
import { HealthTrendsChart } from '../../components/HealthTrendsChart';
import { HealthBreakdownPieChart } from '../../components/HealthBreakdownPieChart';
import { HealthCalendarHeatmap } from '../../components/HealthCalendarHeatmap';
import { symptomLogService, SymptomLogResponse } from '../../api/symptom_log_service';
import { foodLogService, FoodLogResponse } from '../../api/food_log_service';
import { healthService, HealthDayResponse } from '../../api/health_service';
import { rangeBounds, toDayKey } from '../../utils/healthChartData';
import { useBankStore } from '../../store/bankStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useAlgorithmStore } from '../../store/useAlgorithmStore';
import { useUIStore } from '../../store/uiStore';
import { EarlyInsights } from '../../components/insights/EarlyInsights';
import { symptomCounts, type SymptomCount } from '../../utils/symptomStats';
import { useAppNavigation } from '../../navigation/hooks';
import { AskEntryCard } from '../../components/ask/AskEntryCard';
import { ChevronRight } from 'lucide-react-native';
import { useTabBarInset } from '../../navigation/FloatingTabBar';

const MIN_LOGS_FOR_ANALYSIS = 30;
// Fetch the longest chart range once; the 7/30-day toggles slice it client-side
const HEALTH_TREND_DAYS = 90;

function getHealthTrendRange(): { start: string; end: string } {
  return rangeBounds(toDayKey(new Date()), HEALTH_TREND_DAYS);
}

export function AnalysisScreen() {
  const tabBarInset = useTabBarInset();
  const navigation = useAppNavigation();
  const { fetchSymptoms, fetchFoods } = useBankStore();
  const logVersion = useUIStore((s) => s.logVersion);
  const username = useAuthStore((s) => s.user.name);
  const { runAlgorithm } = useAlgorithmStore();
  const [counts, setSymptomCounts] = useState<SymptomCount[]>([]);
  const [symptomLogs, setSymptomLogs] = useState<SymptomLogResponse[]>([]);
  const [foodLogs, setFoodLogs] = useState<FoodLogResponse[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [healthRange] = useState(getHealthTrendRange);
  const [healthDays, setHealthDays] = useState<HealthDayResponse[]>([]);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        setError(null);
        // Food names are only needed by the early Insights day sheet
        await Promise.all([fetchSymptoms(), fetchFoods()]);
        const [logs, foods] = await Promise.all([
          symptomLogService.getMySymptomLogs(),
          foodLogService.getMyFoodLogs(),
        ]);

        const total = logs.length + foods.length;
        setTotalLogs(total);
        setFoodLogs(foods);

        if (total < MIN_LOGS_FOR_ANALYSIS) {
          setSymptomLogs(logs);
          return;
        }

        const ranked = symptomCounts(logs, useBankStore.getState().symptoms);

        setSymptomCounts(ranked);
        setSymptomLogs(logs);

        if (username) {
          runAlgorithm().catch(() => {});
        }
      } catch (err: any) {
        setError(err.message ?? 'Failed to load analysis');
      } finally {
        setLoading(false);
      }
    }

    load();
    // Reload after a new log so the early Insights grid and the unlock check stay current
  }, [logVersion]);

  // Loaded separately so a health-data failure doesn't block the symptom analysis
  useEffect(() => {
    healthService
      .getHealthTrends(healthRange.start, healthRange.end)
      .then(setHealthDays)
      .catch((err: any) => setHealthError(err.message ?? 'Failed to load health data'))
      .finally(() => setHealthLoading(false));
  }, [healthRange]);

  const belowThreshold = totalLogs < MIN_LOGS_FOR_ANALYSIS;

  if (loading) {
    return (
      <View className="flex-1 bg-white">
        <ActivityIndicator testID="analysis-loading" color="#b2939b" style={{ marginTop: 120 }} />
      </View>
    );
  }

  // Until there are enough logs, the tab shows Figma "Insights / Early, still growing" instead of the analysis
  if (!error && belowThreshold) {
    return <EarlyInsights symptomLogs={symptomLogs} foodLogs={foodLogs} />;
  }

  return (
    <View className="flex-1">
      <BackgroundGradient />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: 64, paddingBottom: tabBarInset }}>
        <Text className="text-2xl font-semibold text-remetra-mauve italic tracking-[1px] text-center mb-8">
          YOUR ANALYSIS
        </Text>

        <View className="mb-6">
          <AskEntryCard
            title="Ask about your results"
            subtitle="Get answers from your own logs"
            onPress={() => navigation.navigate('AskRemetra', { entry: 'insights' })}
          />
        </View>
        <WeeklyResultsEntry />

        <SectionDivider label="Symptoms by Occurrences"/>

        {error ? (
          <Text className="text-remetra-burgundy text-center mt-6">{error}</Text>
        ) : counts.length === 0 ? (
          <Text className="text-remetra-muted text-center mt-6 text-sm">
            No symptoms logged yet.
          </Text>
        ) : (
          <>
            <SymptomsOverTimeChart
              logs={symptomLogs}
              symptomNames={Object.fromEntries(counts.map(s => [s.symptomId, s.name]))}
            />

            <SectionDivider label="Details" />
            <View className="gap-2.5">
              {counts.map((item, index) => (
                <SymptomRow key={item.symptomId} rank={index + 1} item={item} />
              ))}
            </View>
          </>
        )}

        <View className="mt-6">
          <SectionDivider label="Health Trends" />
          {healthLoading ? (
            <ActivityIndicator color="#b2939b" style={{ marginTop: 24 }} />
          ) : healthError ? (
            <Text className="text-remetra-burgundy text-center mt-6">{healthError}</Text>
          ) : (
            <>
              <HealthTrendsChart days={healthDays} end={healthRange.end} />
              <HealthBreakdownPieChart days={healthDays} end={healthRange.end} />
              <HealthCalendarHeatmap days={healthDays} end={healthRange.end} />
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function SectionDivider({ label }: { label: string }) {
  return (
    <View className="flex-row items-center mb-3">
      <Text className="text-xs text-remetra-espresso mr-2 tracking-[1px]">
        {label.toUpperCase()}
      </Text>
      <View className="flex-1 h-px bg-white" />
    </View>
  );
}

function WeeklyResultsEntry() {
  const navigation = useAppNavigation();
  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('WeeklyResults')}
      accessibilityRole="button"
      className="bg-white/35 rounded-xl p-4 flex-row items-center gap-3 mb-6"
    >
      <View className="flex-1">
        <Text className="text-[15px] text-remetra-espresso font-semibold">Your weekly results</Text>
        <Text className="text-xs text-remetra-warm-brown mt-0.5">See which foods look fine and which might be triggers</Text>
      </View>
      <ChevronRight size={16} color="#5C2E14" strokeWidth={2} />
    </TouchableOpacity>
  );
}

function SymptomRow({ rank, item }: { rank: number; item: SymptomCount }) {
  const navigation = useAppNavigation();
  const subtitle = item.avgIntensity > 0
    ? `Avg severity: ${item.avgIntensity.toFixed(1)} / 10`
    : null;

  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('Correlations', { initialSymptomId: item.symptomId })}
      className="bg-white/35 rounded-xl p-4 flex-row items-center gap-3"
    >
      <Text className="text-sm font-bold text-remetra-mauve w-6 text-center">{rank}</Text>
      <View className="flex-1">
        <Text className="text-[15px] text-remetra-espresso font-semibold">{item.name}</Text>
        {subtitle ? (
          <Text className="text-xs text-remetra-warm-brown mt-0.5">{subtitle}</Text>
        ) : null}
      </View>
      <View className="bg-remetra-peach rounded-full px-2.5 py-1 min-w-9 items-center">
        <Text className="text-sm font-bold text-remetra-rose">{item.count}</Text>
      </View>
      <ChevronRight size={16} color="#5C2E14" strokeWidth={2} />
    </TouchableOpacity>
  );
}
