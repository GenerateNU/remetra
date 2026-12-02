import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useFonts } from 'expo-font';
import { Prata_400Regular } from '@expo-google-fonts/prata';
import { Figtree_400Regular, Figtree_600SemiBold } from '@expo-google-fonts/figtree';
import { SkyBackground } from '../../components/weekly/SkyBackground';
import { InsightSection } from '../../components/weekly/InsightParts';
import { SymptomsOverTimeChart, symptomWeekCount } from '../../components/SymptomsOverTimeChart';
import { CARD_SHADOW } from '../../components/insights/EarlyInsightsCards';
import { symptomLogService, SymptomLogResponse } from '../../api/symptom_log_service';
import { useBankStore } from '../../store/bankStore';
import { useAppNavigation } from '../../navigation/hooks';
import { symptomCounts, type SymptomCount } from '../../utils/symptomStats';

const TEXT_PRIMARY = '#3b2a24'; // remetra-text-primary

/**
 * Figma spec "05 Symptoms over time" (Remetra Design, node 7143:1054): kept from the Analysis tab, symptoms only.
 * A weekly stacked chart by symptom, then each symptom's count and average severity. Pushed from Insights.
 */
export function SymptomsOverTimeScreen() {
  const navigation = useAppNavigation();
  const [fontsLoaded, fontError] = useFonts({ Prata_400Regular, Figtree_400Regular, Figtree_600SemiBold });
  const fetchSymptoms = useBankStore((s) => s.fetchSymptoms);
  const [logs, setLogs] = useState<SymptomLogResponse[]>([]);
  const [counts, setCounts] = useState<SymptomCount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0); // bumped by "Try again" to refetch

  useEffect(() => {
    Promise.all([fetchSymptoms(), symptomLogService.getMySymptomLogs()])
      .then(([, data]) => {
        setLogs(data);
        setCounts(symptomCounts(data, useBankStore.getState().symptoms));
        setError(null);
      })
      .catch((err: any) => setError(err.message ?? 'Failed to load symptoms'))
      .finally(() => setIsLoading(false));
  }, [attempt, fetchSymptoms]);

  const retry = () => {
    setIsLoading(true);
    setError(null);
    setAttempt((n) => n + 1);
  };

  // Text drawn before its font loads stays in the system font, so hold everything until the fonts are ready
  if (!fontsLoaded && !fontError) {
    return (
      <View className="flex-1 bg-white">
        <ActivityIndicator testID="symptoms-over-time-loading" color="#b2939b" style={{ marginTop: 120 }} />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-white">
      <SkyBackground />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 56, paddingBottom: 48 }}>
        {/* Figma "Top bar" (Back): pushed screen */}
        <View className="w-full gap-[4px] px-[8px] py-[12px]">
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            className="ml-[-6px] mb-[4px] flex-row items-center gap-[2px] self-start"
          >
            <ChevronLeft size={18} color={TEXT_PRIMARY} strokeWidth={2} />
            <Text className="font-figtree-semibold text-[14px] text-remetra-text-primary">Back</Text>
          </TouchableOpacity>
          <View className="gap-[2px]">
            <Text className="font-figtree-semibold text-[12px] uppercase leading-[16px] tracking-[0.96px] text-remetra-text-tertiary">
              Insights
            </Text>
            <Text className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">Symptoms over time</Text>
          </View>
        </View>

        {isLoading ? (
          <ActivityIndicator testID="symptoms-over-time-loading" color="#b2939b" style={{ marginTop: 48 }} />
        ) : error ? (
          <View className="mt-[40px] items-center gap-[12px]">
            <Text className="text-center font-figtree text-[14px] text-remetra-rose">{error}</Text>
            <TouchableOpacity
              onPress={retry}
              accessibilityRole="button"
              className="rounded-full bg-remetra-primary px-[20px] py-[10px]"
            >
              <Text className="font-figtree-semibold text-[14px] text-white">Try again</Text>
            </TouchableOpacity>
          </View>
        ) : counts.length === 0 ? (
          <MessageCard
            testID="symptoms-over-time-empty"
            title="No symptoms logged yet"
            body="Once you log symptoms, you’ll see how often each one comes up from week to week."
          />
        ) : (
          <View className="mt-[20px] gap-[20px]">
            {symptomWeekCount(logs) < 2 ? (
              <MessageCard
                testID="symptoms-over-time-one-week"
                title="Your chart starts next week"
                body="The weekly chart needs symptoms from at least two weeks. Your counts so far are below."
              />
            ) : (
              <View
                testID="symptoms-over-time-chart"
                style={CARD_SHADOW}
                className="w-full gap-[8px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[16px]"
              >
                <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">Each week</Text>
                <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
                  How many times you logged each symptom, by week
                </Text>
                <SymptomsOverTimeChart
                  variant="insights"
                  logs={logs}
                  symptomNames={Object.fromEntries(counts.map((s) => [s.symptomId, s.name]))}
                />
              </View>
            )}
            <InsightSection title="By symptom" testID="symptoms-over-time-list">
              <View className="gap-[10px]">
                {counts.map((item) => (
                  <SymptomRow key={item.symptomId} item={item} />
                ))}
              </View>
            </InsightSection>
            <Text className="text-center font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
              These are patterns in your logs, not a diagnosis.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function MessageCard({ title, body, testID }: { title: string; body: string; testID: string }) {
  return (
    <View
      testID={testID}
      className="mt-[20px] w-full gap-[12px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[20px]"
    >
      <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">{title}</Text>
      <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">{body}</Text>
    </View>
  );
}

/** Figma "List row", styled like "Log entry row": name and location, average severity, and a count pill. */
function SymptomRow({ item }: { item: SymptomCount }) {
  const times = `${item.count} ${item.count === 1 ? 'time' : 'times'}`;
  return (
    <View
      testID={`symptom-row-${item.symptomId}`}
      className="w-full flex-row items-center gap-[16px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[16px]"
    >
      <View className="flex-1 gap-[2px]">
        <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">{item.name}</Text>
        <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
          {`Avg severity ${item.avgIntensity.toFixed(1)} / 10`}
        </Text>
      </View>
      <View className="rounded-full bg-remetra-plum-wash px-[8px] py-[2px]">
        <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.12px] text-remetra-plum">{times}</Text>
      </View>
    </View>
  );
}
