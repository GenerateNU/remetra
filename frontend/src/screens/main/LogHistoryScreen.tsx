import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell } from 'lucide-react-native';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { BackButton } from '../../components/profile/ProfileKit';
import { EntryRow } from '../../components/today/TodaySoFar';
import { InfoNote, SectionTitle, SMALL_SHADOW, TODAY_COLORS } from '../../components/today/TodayParts';
import { HISTORY_SKY, TodaySky } from '../../components/today/TodaySky';
import { foodLogService, type FoodLogResponse } from '../../api/food_log_service';
import { symptomLogService, type SymptomLogResponse } from '../../api/symptom_log_service';
import { useToday } from '../../hooks/useToday';
import { useAppNavigation } from '../../navigation/hooks';
import { useBankStore } from '../../store/bankStore';
import { useUIStore } from '../../store/uiStore';
import type { TimelineEntry } from '../../types/timeline';
import { groupByDay, type HistoryDay } from '../../utils/historyDays';
import { toTimelineEntries } from '../../utils/timelineEntries';

interface Logs {
  food: FoodLogResponse[];
  symptoms: SymptomLogResponse[];
}

/** Figma "Screen / 01 History": every meal and symptom the user has logged, grouped by day, newest first. */
export function LogHistoryScreen() {
  useAskFonts();
  const navigation = useAppNavigation();
  const insets = useSafeAreaInsets();
  const today = useToday();

  const { foods, symptoms, fetchFoods, fetchSymptoms } = useBankStore();
  const openLogModal = useUIStore((s) => s.openLogModal);
  const logVersion = useUIStore((s) => s.logVersion);

  const [logs, setLogs] = useState<Logs | null>(null); // null until the first load finishes
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([foodLogService.getMyFoodLogs(), symptomLogService.getMySymptomLogs()]).then(
        ([food, symptomLogs]) => {
          setLogs({ food, symptoms: symptomLogs });
          setError(false);
        },
        () => setError(true)
      ),
    []
  );

  // Names come from the food and symptom banks, so load them if nothing else has yet
  useEffect(() => {
    const bank = useBankStore.getState();
    if (bank.foods.length === 0) fetchFoods();
    if (bank.symptoms.length === 0) fetchSymptoms();
  }, [fetchFoods, fetchSymptoms]);

  // On open, and again whenever a log is created, edited or deleted anywhere in the app
  useEffect(() => {
    load();
  }, [load, logVersion]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([load(), fetchFoods(), fetchSymptoms()]);
    setRefreshing(false);
  }, [load, fetchFoods, fetchSymptoms]);

  const sections = useMemo(() => {
    if (!logs) return [];
    const entries = toTimelineEntries(logs.food, logs.symptoms, foods, symptoms);
    return groupByDay(entries, today).map((d) => ({ ...d, data: d.entries }));
  }, [logs, foods, symptoms, today]);

  const header = (
    <View className="gap-1 px-2 py-3">
      <View className="mb-2">
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-0.5">
          <Text className="font-figtree-semibold text-[12px] uppercase leading-[16px] tracking-[0.96px] text-remetra-text-tertiary">
            Your history
          </Text>
          <Text className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">Log</Text>
        </View>
        {/* No notifications yet, so the bell is decoration only (same as Today) */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="rounded-full border-[0.5px] border-white/75 bg-white p-3"
          style={{ ...SMALL_SHADOW, shadowRadius: 4 }}
        >
          <Bell size={22} color={TODAY_COLORS.textPrimary} strokeWidth={1.5} />
        </View>
      </View>
    </View>
  );

  const empty =
    logs === null ? (
      error ? (
        <InfoNote>Couldn&apos;t load your history. Pull down to try again.</InfoNote>
      ) : (
        <ActivityIndicator size="small" color={TODAY_COLORS.textTertiary} />
      )
    ) : (
      <InfoNote>Nothing logged yet. Meals and symptoms you log will show up here.</InfoNote>
    );

  return (
    <View className="flex-1 bg-remetra-sheet">
      <TodaySky colors={HISTORY_SKY} id="history-sky-glow" />
      <SectionList<TimelineEntry, HistoryDay & { data: TimelineEntry[] }>
        sections={sections}
        keyExtractor={(entry) => `${entry.type}-${entry.id}`}
        renderItem={({ item }) => <EntryRow entry={item} />}
        renderSectionHeader={({ section }) => (
          <View className="mb-3 flex-row items-center justify-between">
            <SectionTitle>{section.title}</SectionTitle>
            {section.day === today && (
              <Pressable accessibilityRole="button" accessibilityLabel="Add log" onPress={() => openLogModal()} hitSlop={8}>
                <Text className="font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] text-remetra-text-primary">
                  + Add log
                </Text>
              </Pressable>
            )}
          </View>
        )}
        // Figma spacing: 12 under a day title, 8 between rows, 16 between days
        ItemSeparatorComponent={() => <View className="h-2" />}
        renderSectionFooter={() => <View className="h-4" />}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View className="gap-4">
            {header}
            {error && logs !== null && <InfoNote>Couldn&apos;t refresh your history. Pull down to try again.</InfoNote>}
          </View>
        }
        ListHeaderComponentStyle={{ marginBottom: 16 }}
        ListEmptyComponent={empty}
        contentContainerStyle={{ paddingTop: insets.top, paddingHorizontal: 16, paddingBottom: insets.bottom + 48 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={TODAY_COLORS.textTertiary} />}
      />
    </View>
  );
}
