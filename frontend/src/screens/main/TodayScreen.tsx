import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, Sparkles } from 'lucide-react-native';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { CheckInCard, type CheckIn } from '../../components/today/CheckInCard';
import { EditLogSheet, isLocked } from '../../components/today/EditLogSheet';
import { LogMealCard } from '../../components/today/LogMealCard';
import { LogSavedMeal } from '../../components/LogSavedMeal';
import { TodaySoFar } from '../../components/today/TodaySoFar';
import { TonightSection } from '../../components/today/TonightSection';
import { InfoNote, SMALL_SHADOW, TODAY_COLORS } from '../../components/today/TodayParts';
import { TodaySky } from '../../components/today/TodaySky';
import { TodayToast } from '../../components/today/TodayToast';
import { WeekStrip } from '../../components/today/WeekStrip';
import { YourMeals } from '../../components/today/YourMeals';
import { VoiceLogSheet } from '../../components/voice/VoiceLogSheet';
import { useVoiceSheet } from '../../components/voice/useVoiceSheet';
import { checkInService } from '../../api/check_in_service';
import { foodLogService } from '../../api/food_log_service';
import { symptomLogService } from '../../api/symptom_log_service';
import { useSavedMealSheet } from '../../hooks/useSavedMealSheet';
import { useToday } from '../../hooks/useToday';
import { useAppNavigation, useTabBarClearance } from '../../navigation/hooks';
import { TAB_BAR_TOP_SPACE } from '../../navigation/TodayTabBar';
import { useBankStore } from '../../store/bankStore';
import { useCalendarStore } from '../../store/calendarStore';
import { useDinnerStore } from '../../store/dinnerStore';
import { useUIStore } from '../../store/uiStore';
import { useAuthStore } from '../../store/useAuthStore';
import type { FoodItem, FoodPrefill, LogEntry } from '../../types/logs';
import type { TimelineEntry } from '../../types/timeline';
import { saveInAppCheckIn } from '../../notifications/pendingCheckIns';
import { toDayKey } from '../../utils/dayKey';
import { deviceTimeZone } from '../../utils/timezone';
import { greeting, hasLoggedBefore, hubState, mealOfDay, monthsOf, weekLabel, weekOf } from '../../utils/todayHub';
import { toTimelineEntries } from '../../utils/timelineEntries';

// The tab bar floats over this screen. Ask Remetra sits 16pt above its pill, the toast 12pt above Ask Remetra,
// and the scroll content ends clear of both.
const ASK_HEIGHT = 52;
const ASK_GAP = 16;
const TOAST_GAP = 12;
const CONTENT_GAP = 28;

interface Toast {
  message: string;
  undoable?: LogEntry; // the entry Undo deletes
}

/** Undo deletes the log, which the backend refuses once the nightly model has read it (e.g. a backdated meal). */
function toastFor(entry: LogEntry, lockedBefore?: string | null): Toast {
  const message = entry.type === 'food' ? `${mealOfDay(entry.timestamp)} logged` : 'Symptom logged';
  const undoable = entry.logId && !isLocked(entry.timestamp, lockedBefore) ? entry : undefined;
  return { message, undoable };
}

function deleteLog(entry: LogEntry & { logId: string }): Promise<unknown> {
  return entry.type === 'food'
    ? foodLogService.deleteFoodLog(entry.logId)
    : symptomLogService.deleteSymptomLog(entry.logId);
}

/** The home tab: check in, log a meal, re-log a saved one, and see the week and today at a glance. */
export function TodayScreen() {
  useAskFonts();
  const navigation = useAppNavigation();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  // The bar reports its full height, including the room above the pill for the raised +
  const pillTop = Math.max(useTabBarClearance() - TAB_BAR_TOP_SPACE, 0);
  const askBottom = pillTop + ASK_GAP;

  // The name they gave at sign-up, never the username
  const firstName = useAuthStore((s) => s.user.firstName);
  const { foods, symptoms, fetchFoods, fetchSymptoms } = useBankStore();
  const openLogModal = useUIStore((s) => s.openLogModal);
  const logVersion = useUIStore((s) => s.logVersion);
  const notifyLogCreated = useUIStore((s) => s.notifyLogCreated);
  const lastLoggedEntry = useUIStore((s) => s.lastLoggedEntry);
  const { months, days, loadMonth, loadDay, reload } = useCalendarStore();

  const today = useToday();
  const week = useMemo(() => weekOf(today), [today]);
  const weekMonths = useMemo(() => monthsOf(week), [week]);

  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);
  const [editing, setEditing] = useState<TimelineEntry | null>(null);
  const lockedBefore = days[today]?.locked_before;

  // Confirm a submitted log, but only if it happened while Today was on screen
  const [seenEntry, setSeenEntry] = useState(lastLoggedEntry);
  if (lastLoggedEntry !== seenEntry) {
    setSeenEntry(lastLoggedEntry);
    if (lastLoggedEntry && isFocused) setToast(toastFor(lastLoggedEntry, lockedBefore));
  }

  // Delete the log just made, then refetch everything that shows logs (notifyLogCreated bumps logVersion)
  const undo = useCallback(
    (entry: LogEntry) => {
      if (!entry.logId) return;
      deleteLog({ ...entry, logId: entry.logId }).then(
        () => notifyLogCreated(),
        () => setToast({ message: "Couldn't undo that log. Try again." })
      );
    },
    [notifyLogCreated]
  );

  const run = useCallback(
    (work: () => Promise<unknown>) => work().then(() => setError(false), () => setError(true)),
    []
  );

  // Bank lists, once
  useEffect(() => {
    const bank = useBankStore.getState();
    if (bank.foods.length === 0) fetchFoods();
    if (bank.symptoms.length === 0) fetchSymptoms();
  }, [fetchFoods, fetchSymptoms]);

  // Load this week's months and today's logs whenever they're missing. History's refresh() can drop
  // them from the cache, so this also puts them back.
  const missingMonths = weekMonths.filter((m) => !months[m]);
  const dayMissing = !days[today];
  const missingKey = `${missingMonths.join(',')}|${dayMissing}`;
  useEffect(() => {
    if (missingMonths.length === 0 && !dayMissing) return;
    run(() => Promise.all([...missingMonths.map(loadMonth), ...(dayMissing ? [loadDay(today)] : [])]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);

  // A new log can land today or change the week, so refetch both
  useEffect(() => {
    if (logVersion === 0) return;
    run(() => reload(weekMonths, [today]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logVersion]);


  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      fetchFoods(),
      fetchSymptoms(),
      run(() => reload(weekMonths, [today])),
      useDinnerStore.getState().loadDinner(),
    ]);
    setRefreshing(false);
  }, [fetchFoods, fetchSymptoms, run, reload, weekMonths, today]);

  const dayData = days[today];
  const entries = useMemo(
    () => (dayData ? toTimelineEntries(dayData.food_logs, dayData.symptom_logs, foods, symptoms) : []),
    [dayData, foods, symptoms]
  );

  const weekMonthData = weekMonths.map((m) => months[m]);
  const weekLoaded = weekMonthData.every(Boolean);
  const loggedBefore = hasLoggedBefore(weekMonthData) || entries.length > 0;
  const loggedDays = useMemo(() => {
    const set = new Set<string>();
    for (const m of weekMonths) {
      for (const d of months[m]?.days ?? []) if (d.status !== 'empty' && week.includes(d.date)) set.add(d.date);
    }
    return set;
  }, [months, weekMonths, week]);

  const state = dayData && weekLoaded ? hubState(loggedBefore, entries) : null;

  const logFood = (food: FoodItem) => openLogModal('food', undefined, { food });
  // Your meals re-logs in the same sheet as the food log's saved meals
  const relog = useSavedMealSheet();
  const viewHistory = () => navigation.navigate('LogHistory');
  const newMeal = (mealName: string) => navigation.navigate('FoodDetails', { name: mealName, ingredients: [] });
  const addSymptom = () => openLogModal('symptom');

  // Say it opens the voice sheet over Today. The food log only opens once the sheet is fully gone, so there's never
  // a second Modal stacked on it (#220): with what was said to review and log, or on search for "Type it instead".
  const voice = useVoiceSheet();
  const afterVoice = useRef<FoodPrefill | 'type' | null>(null);
  const sayIt = () => {
    afterVoice.current = null;
    voice.open();
  };
  const voiceParsed = (meal: { name: string; ingredients: string[] }) => {
    afterVoice.current = { name: meal.name, ingredients: meal.ingredients };
    voice.close();
  };
  const typeInstead = () => {
    afterVoice.current = 'type';
    voice.close();
  };
  const voiceGone = () => {
    voice.dismissed();
    const next = afterVoice.current;
    afterVoice.current = null;
    if (next === 'type') openLogModal('food');
    else if (next) openLogModal('food', undefined, { prefill: next });
  };
  // Change keeps the old check-in listed until a new pick replaces it
  const [checkIn, setCheckIn] = useState<CheckIn | null>(null);
  const todaysCheckIn = checkIn && toDayKey(checkIn.at) === today ? checkIn : null;
  const onCheckIn = (picked: CheckIn) => {
    setCheckIn(picked);
    saveInAppCheckIn(picked.choice, picked.at).catch(() => undefined);
    if (picked.choice === 'not_great') addSymptom();
  };

  // Show the check-in made on Today earlier today, e.g. before the app was closed. Answers to the
  // meal notification aren't "how are you right now", so only in-app ones fill the card.
  useEffect(() => {
    let cancelled = false;
    checkInService.listCheckIns(today, deviceTimeZone()).then(
      (rows) => {
        const inApp = rows.filter((row) => row.source === 'in_app');
        const latest = inApp[inApp.length - 1];
        if (cancelled || !latest) return;
        const loaded: CheckIn = { choice: latest.choice, at: new Date(latest.checked_in_at) };
        // A pick made while this was loading is newer, so it wins
        setCheckIn((current) => (current && current.at >= loaded.at ? current : loaded));
      },
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [today]);

  const now = new Date();
  const dateLabel = now
    .toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
    .toUpperCase();

  return (
    <View className="flex-1 bg-white">
      <TodaySky />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingHorizontal: 16, paddingBottom: askBottom + ASK_HEIGHT + CONTENT_GAP, gap: 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={TODAY_COLORS.textTertiary} />}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View className="flex-row items-center gap-3 px-2 py-3">
          <View className="flex-1 gap-0.5">
            <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.96px] text-remetra-text-tertiary">
              {dateLabel}
            </Text>
            {/* Wraps onto a second line instead of cutting a long name off */}
            <Text className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">
              {firstName ? `${greeting(now)}, ${firstName}` : greeting(now)}
            </Text>
          </View>
          {/* No notifications yet, so the bell is decoration only */}
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="rounded-full border-[0.5px] border-white/75 bg-white p-3"
            style={{ ...SMALL_SHADOW, shadowRadius: 4 }}
          >
            <Bell size={22} color={TODAY_COLORS.textPrimary} strokeWidth={1.5} />
          </View>
        </View>

        {/* Keyed by day so a check-in from yesterday doesn't carry over: the card opens fresh each morning */}
        <CheckInCard key={today} onChoose={onCheckIn} saved={todaysCheckIn} />

        <LogMealCard
          foods={foods}
          onSelectFood={logFood}
          onNewMeal={newMeal}
          onScan={() => navigation.navigate('BarcodeScanner', { returnTo: 'log' })}
          onSayIt={sayIt}
        />

        <YourMeals foods={foods} onLog={relog.open} onViewHistory={viewHistory} />

        <WeekStrip
          days={week}
          today={today}
          loggedDays={loggedDays}
          loggedBefore={loggedBefore}
          label={weekLabel(loggedBefore, loggedDays.size)}
        />

        {error && <InfoNote>Couldn&apos;t load your logs. Pull down to try again.</InfoNote>}

        <TodaySoFar state={state} entries={entries} checkIn={todaysCheckIn} onSelect={setEditing} />

        <TonightSection />
      </ScrollView>

      {/* Ask Remetra entry point */}
      <TouchableOpacity
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Ask Remetra"
        onPress={() => navigation.navigate('AskRemetra', { entry: 'log' })}
        className="absolute right-4 h-[52px] flex-row items-center justify-center gap-2 rounded-full border-[0.5px] border-white/20 bg-remetra-ink px-[18px]"
        style={{ ...SMALL_SHADOW, bottom: askBottom }}
      >
        <Sparkles size={22} color="white" strokeWidth={1.5} />
        <Text className="font-figtree-semibold text-[16px] leading-[20px] tracking-[0.16px] text-white">Ask Remetra</Text>
      </TouchableOpacity>

      {editing && (
        <EditLogSheet key={editing.id} entry={editing} lockedBefore={lockedBefore} onClose={() => setEditing(null)} />
      )}

      <LogSavedMeal
        key={relog.food?.id ?? 'closed'}
        food={relog.food}
        initialTimestamp={new Date()}
        initialDraft={relog.draft}
        onScan={relog.scan}
        onClose={relog.close}
        onLogged={(entry) => {
          relog.close();
          setToast(toastFor(entry, lockedBefore));
        }}
      />

      {voice.mounted && (
        <VoiceLogSheet
          key={voice.key}
          visible={voice.visible}
          onClose={voice.close}
          onTypeInstead={typeInstead}
          onParsed={voiceParsed}
          onDismissed={voiceGone}
        />
      )}

      {toast && (
        <TodayToast
          message={toast.message}
          bottom={askBottom + ASK_HEIGHT + TOAST_GAP}
          onUndo={toast.undoable ? () => undo(toast.undoable!) : undefined}
          onDismiss={dismissToast}
        />
      )}
    </View>
  );
}
