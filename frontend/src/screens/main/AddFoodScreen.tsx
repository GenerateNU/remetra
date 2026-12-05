import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, type ViewStyle } from 'react-native';
import { type RouteProp, useIsFocused, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Heart, Mic, ScanBarcode, Search, X, type LucideIcon } from 'lucide-react-native';

import { useAppNavigation } from '../../navigation/hooks';
import type { MainStackParamList } from '../../navigation/stacks/MainStack';
import { useBankStore } from '../../store/bankStore';
import { foodLogService, type FoodLogResponse } from '../../api/food_log_service';
import type { FoodItem } from '../../types/logs';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';
import { LogWash } from '../../components/LogBackground';
import { TimeRow } from '../../components/LogTimeRow';
import { MealSlotPicker, slotForDate, type MealSlot } from '../../components/MealSlotPicker';
import { LogSavedMeal, type SavedMealDraft } from '../../components/LogSavedMeal';


const MEALS_PREVIEW = 3;
const RECENT_LIMIT = 3;

const softShadow: ViewStyle = {
  shadowColor: '#3b2a24',
  shadowOpacity: 0.08,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
};

type RecentFood = { food: FoodItem; loggedAt: Date };

/** Newest-first, one entry per food, only foods still in the bank. */
export function recentFoods(logs: FoodLogResponse[], foods: FoodItem[], limit = RECENT_LIMIT): RecentFood[] {
  const byId = new Map(foods.map((food) => [food.id, food]));
  const seen = new Set<string>();
  const result: RecentFood[] = [];
  const sorted = [...logs].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  for (const log of sorted) {
    const food = byId.get(log.food_id);
    if (!food || seen.has(food.id)) continue;
    seen.add(food.id);
    result.push({ food, loggedAt: new Date(log.timestamp) });
    if (result.length === limit) break;
  }
  return result;
}

/** "Today, dinner" / "Yesterday, lunch" / "Tuesday, breakfast" / "Nov 20, lunch". */
function recentLabel(date: Date) {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysAgo = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  const day =
    daysAgo === 0
      ? 'Today'
      : daysAgo === 1
        ? 'Yesterday'
        : daysAgo < 7
          ? date.toLocaleDateString([], { weekday: 'long' })
          : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${day}, ${slotForDate(date)}`;
}

export function AddFoodScreen() {
  const navigation = useAppNavigation();
  const route = useRoute<RouteProp<MainStackParamList, 'AddFood'>>();
  const insets = useSafeAreaInsets();
  const fontsReady = useAskFonts();
  const isFocused = useIsFocused();
  const { foods, scannedFood, setScannedFood } = useBankStore();

  const [timestamp, setTimestamp] = useState(() =>
    route.params?.initialTimestamp ? new Date(route.params.initialTimestamp) : new Date()
  );
  const [slot, setSlot] = useState<MealSlot>(() => slotForDate(timestamp));
  const [query, setQuery] = useState('');
  const [showAllMeals, setShowAllMeals] = useState(false);
  const [recent, setRecent] = useState<RecentFood[]>([]);
  const [relogFood, setRelogFood] = useState<FoodItem | null>(null);
  const [relogDraft, setRelogDraft] = useState<SavedMealDraft | undefined>(undefined);
  const relogScan = useRef<{ food: FoodItem; draft: SavedMealDraft } | null>(null);

  useEffect(() => {
    let cancelled = false;
    foodLogService
      .getMyFoodLogs()
      .then((logs) => {
        if (!cancelled) setRecent(recentFoods(logs, foods));
      })
      .catch((err) => console.error('Failed to load recent foods', err));
    return () => {
      cancelled = true;
    };
  }, [foods]);

  const openDetails = (name: string, ingredients: string[], foodId?: string) =>
    navigation.navigate('FoodDetails', {
      name,
      ingredients,
      foodId,
      initialTimestamp: timestamp.toISOString(),
      slot,
    });

  // BarcodeScanner puts its result in the bank store and goes back here.
  useEffect(() => {
    if (!isFocused) return;

    const pending = relogScan.current;
    if (pending) {
      relogScan.current = null;
      const name = scannedFood?.name.trim();
      setScannedFood(null);
      setRelogDraft(
        name
          ? {
              ...pending.draft,
              customExtras: [...pending.draft.customExtras, name],
              selectedExtras: [...pending.draft.selectedExtras, name],
            }
          : pending.draft
      );
      setRelogFood(pending.food);
      return;
    }

    if (scannedFood) {
      setScannedFood(null);
      navigation.navigate('FoodDetails', {
        name: scannedFood.name,
        ingredients: scannedFood.ingredients,
        initialTimestamp: timestamp.toISOString(),
        slot,
      });
    }
  }, [isFocused, scannedFood, setScannedFood, navigation, timestamp, slot]);

  const openSavedMeal = (food: FoodItem) => {
    setRelogDraft(undefined);
    setRelogFood(food);
  };

  const scanFromSavedMeal = (draft: SavedMealDraft) => {
    if (!relogFood) return;
    relogScan.current = { food: relogFood, draft };
    setRelogFood(null);
    setTimeout(() => navigation.navigate('BarcodeScanner', {}), 300);
  };

  if (!fontsReady) return <View className="flex-1 bg-white" />;

  const q = query.trim();
  const searching = q.length > 0;
  const results = searching ? foods.filter((food) => food.name.toLowerCase().includes(q.toLowerCase())) : [];
  const meals = showAllMeals ? foods : foods.slice(0, MEALS_PREVIEW);

  return (
    <View className="flex-1 bg-white">
      <LogWash />
      <KeyboardAvoider style={{ paddingTop: insets.top }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 32 }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => navigation.goBack()}
            hitSlop={8}
            className="mt-2 h-14 w-14 items-center justify-center rounded-full bg-white/70"
            style={({ pressed }) => [softShadow, { opacity: pressed ? 0.7 : 1 }]}
          >
            <ChevronLeft size={24} color="#3b2a24" strokeWidth={1.5} />
          </Pressable>

          <Text accessibilityRole="header" className="mt-6 font-prata text-[40px] leading-[50px] text-remetra-text-primary">
            What did you eat?
          </Text>
          {!searching && (
            <Text className="mt-2 font-figtree text-[16px] text-remetra-text-secondary">
              Search, pick one of your meals, or say it.
            </Text>
          )}

          <SearchBar value={query} onChange={setQuery} />

          {searching ? (
            results.length > 0 ? (
              <View className="mt-4">
                {results.map((food, i) => (
                  <FoodRow
                    key={food.id}
                    title={food.name}
                    subtitle={food.ingredients.join(', ')}
                    action="Add"
                    onPress={() => openDetails(food.name, food.ingredients, food.id)}
                    last={i === results.length - 1}
                  />
                ))}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openDetails(q, [])}
                  className="px-8 py-6"
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
                >
                  <Text className="font-figtree-semibold text-[17px] text-remetra-text-primary">
                    Add “{q}” as something new
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View className="mt-14 items-center px-4">
                <View className="h-24 w-24 items-center justify-center rounded-full bg-remetra-line-subtle">
                  <Heart size={30} color="#6e5a50" strokeWidth={1.5} />
                </View>
                <Text className="mt-6 font-prata text-[28px] text-remetra-text-primary">No matches yet</Text>
                <Text className="mt-3 text-center font-figtree text-[16px] leading-6 text-remetra-text-secondary">
                  Add “{q}” as something new and tell us what was in it.
                </Text>
                <SoftPill label="Add it as new" onPress={() => openDetails(q, [])} className="mt-5 self-center" />
              </View>
            )
          ) : (
            <>
              <View className="mt-5 flex-row gap-3">
                {/* No voice on the frontend yet, so Say it does nothing for now. */}
                <ActionTile Icon={Mic} label="Say it" />
                <ActionTile Icon={ScanBarcode} label="Scan" onPress={() => navigation.navigate('BarcodeScanner', {})} />
              </View>

              <SectionTitle className="mt-8">Which meal?</SectionTitle>
              <View className="mt-4 gap-3">
                <MealSlotPicker value={slot} onChange={setSlot} />
                <TimeRow value={timestamp} onChange={setTimestamp} />
              </View>

              <View className="mt-8 flex-row items-center justify-between">
                <SectionTitle>Your meals</SectionTitle>
                {foods.length > MEALS_PREVIEW && (
                  <Pressable accessibilityRole="button" onPress={() => setShowAllMeals((v) => !v)} hitSlop={8}>
                    <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">
                      {showAllMeals ? 'Show less' : 'See all'}
                    </Text>
                  </Pressable>
                )}
              </View>
              {meals.length === 0 ? (
                <Text className="mt-3 font-figtree text-[15px] text-remetra-text-tertiary">
                  Meals you log will show up here.
                </Text>
              ) : (
                <View className="mt-2">
                  {meals.map((food, i) => (
                    <FoodRow
                      key={food.id}
                      title={food.name}
                      subtitle={food.ingredients.join(', ')}
                      action="Log"
                      onPress={() => openSavedMeal(food)}
                      last={i === meals.length - 1}
                    />
                  ))}
                </View>
              )}

              {recent.length > 0 && (
                <>
                  <SectionTitle className="mt-8">Recent</SectionTitle>
                  <View className="mt-2">
                    {recent.map(({ food, loggedAt }, i) => (
                      <FoodRow
                        key={food.id}
                        title={food.name}
                        subtitle={recentLabel(loggedAt)}
                        action="Log"
                        onPress={() => openSavedMeal(food)}
                        last={i === recent.length - 1}
                      />
                    ))}
                  </View>
                </>
              )}

              <SoftPill label="Add something new" onPress={() => openDetails('', [])} className="mt-8 self-start" />
            </>
          )}
        </ScrollView>
      </KeyboardAvoider>

      <LogSavedMeal
        key={relogFood?.id ?? 'closed'}
        food={relogFood}
        initialTimestamp={timestamp}
        initialDraft={relogDraft}
        onScan={scanFromSavedMeal}
        onClose={() => setRelogFood(null)}
        onLogged={() => {
          setRelogFood(null);
          navigation.popToTop();
        }}
      />
    </View>
  );
}


function SectionTitle({ children, className = '' }: { children: string; className?: string }) {
  return (
    <Text accessibilityRole="header" className={`font-prata text-[28px] leading-[36px] text-remetra-text-primary ${className}`}>
      {children}
    </Text>
  );
}

function SearchBar({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      className={`mt-6 flex-row items-center gap-3 rounded-full border bg-white px-6 py-4 ${
        focused ? 'border-remetra-text-primary' : 'border-remetra-line-subtle'
      }`}
    >
      <Search size={22} color="#6e5a50" strokeWidth={1.5} />
      <TextInput
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Search foods or dishes"
        placeholderTextColor="#7a7068"
        accessibilityLabel="Search foods or dishes"
        autoCorrect={false}
        returnKeyType="search"
        className="flex-1 font-figtree text-[17px] text-remetra-text-primary"
        style={{ padding: 0 }}
      />
      {value.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChange('')} hitSlop={8}>
          <X size={20} color="#6e5a50" strokeWidth={1.5} />
        </Pressable>
      )}
    </View>
  );
}

function ActionTile({ Icon, label, onPress }: { Icon: LucideIcon; label: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="flex-1 items-center gap-2 rounded-3xl bg-remetra-line-subtle py-5"
      style={({ pressed }) => ({ opacity: pressed && onPress ? 0.7 : 1 })}
    >
      <Icon size={24} color="#3b2a24" strokeWidth={1.5} />
      <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">{label}</Text>
    </Pressable>
  );
}

function FoodRow({
  title,
  subtitle,
  action,
  onPress,
  last,
}: {
  title: string;
  subtitle?: string;
  action: 'Log' | 'Add';
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${action} ${title}`}
      className={`flex-row items-center gap-4 py-5 ${last ? '' : 'border-b border-remetra-line-subtle'}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <View className="flex-1">
        <Text numberOfLines={1} className="font-figtree-semibold text-[17px] text-remetra-text-primary">
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} className="mt-1 font-figtree text-[15px] text-remetra-text-tertiary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Text className="font-figtree-semibold text-[17px] text-remetra-text-primary">{action}</Text>
    </Pressable>
  );
}

function SoftPill({ label, onPress, className = '' }: { label: string; onPress: () => void; className?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`rounded-full bg-remetra-line-subtle px-7 py-4 ${className}`}
      style={({ pressed }) => [softShadow, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Text className="font-figtree-semibold text-[17px] text-remetra-text-primary">{label}</Text>
    </Pressable>
  );
}