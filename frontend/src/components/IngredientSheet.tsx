import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mic, ScanBarcode, Search, X, type LucideIcon } from 'lucide-react-native';

import { KeyboardAvoider } from './KeyboardAvoider';
import { ingredientService } from '../api/ingredient_service';
import { useBankStore } from '../store/bankStore';
import type { FoodItem } from '../types/logs';

const MAX_RESULTS = 8;

const norm = (s: string) => s.trim().toLowerCase();

export type IngredientOption = { name: string; meals: string[] };

/** Every ingredient in the user's saved foods, once each, with the meals it appears in. */
export function ingredientOptions(foods: FoodItem[]): IngredientOption[] {
  const byKey = new Map<string, IngredientOption>();
  for (const food of foods) {
    for (const ingredient of food.ingredients) {
      const key = norm(ingredient);
      if (!key) continue;
      const option = byKey.get(key) ?? { name: ingredient.trim(), meals: [] };
      if (!option.meals.includes(food.name)) option.meals.push(food.name);
      byKey.set(key, option);
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function mealsLabel(meals: string[]) {
  const shown = meals.slice(0, 2).join(', ');
  return meals.length > 2 ? `In ${shown} +${meals.length - 2} more` : `In ${shown}`;
}

interface AddIngredientSheetProps {
  visible: boolean;
  /** Ingredients already on the food, hidden from the results. */
  current: string[];
  onAdd: (ingredient: string) => void;
  onScan: () => void;
  onClose: () => void;
}

export function IngredientSheet({ visible, current, onAdd, onScan, onClose }: AddIngredientSheetProps) {
  const insets = useSafeAreaInsets();
  const foods = useBankStore((s) => s.foods);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);

  // Created once; held in state (not a ref) so reading it during render is allowed.
  const [slide] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (visible) {
      slide.setValue(0);
      Animated.timing(slide, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slide]);
  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [400, 0] });

  const q = query.trim();
  const taken = new Set(current.map(norm));
  const [taxonomyResults, setTaxonomyResults] = useState<string[]>([]);
  const searchId = useRef(0);

  useEffect(() => {
    const id = ++searchId.current;
    if (!q) {
      const frame = requestAnimationFrame(() => {
        if (id === searchId.current) setTaxonomyResults([]);
      });
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(() => {
      ingredientService.searchTaxonomy(q).then((names) => {
        if (id === searchId.current) setTaxonomyResults(names);
      }).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [q]);

  const bankOptions = q
    ? ingredientOptions(foods).filter(
        (option) => !taken.has(norm(option.name)) && norm(option.name).includes(norm(q))
      )
    : [];
  const bankKeys = new Set(bankOptions.map((o) => norm(o.name)));
  const taxonomyOnly = taxonomyResults
    .filter((name) => !taken.has(norm(name)) && !bankKeys.has(norm(name)))
    .map((name) => ({ name, meals: [] as string[] }));
  const results = [...bankOptions, ...taxonomyOnly].slice(0, MAX_RESULTS);
  const exactMatch = results.some((option) => norm(option.name) === norm(q));

  // Clear the search on the way out, so the sheet opens empty next time.
  const close = () => {
    setQuery('');
    onClose();
  };

  const add = (ingredient: string) => {
    if (!ingredient.trim()) return;
    onAdd(ingredient.trim());
    close();
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={close}>
      <KeyboardAvoider>
        <View className="flex-1 justify-end">
          {/* Backdrop sits behind the panel, so it never competes with the ScrollView for touches. */}
          <Pressable
            className="absolute inset-0 bg-black/40"
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <Animated.View
            className="max-h-[90%] w-full rounded-t-3xl bg-white"
            style={{ transform: [{ translateY }], paddingBottom: insets.bottom + 12 }}
          >
            <View className="mb-2 mt-2.5 h-1 w-10 self-center rounded-full bg-remetra-line-subtle" />

            <ScrollView className="px-6" keyboardShouldPersistTaps="handled">
              <Text accessibilityRole="header" className="mt-3 font-prata text-[32px] leading-[40px] text-remetra-text-primary">
                Add an ingredient
              </Text>

              <View
                className={`mt-5 flex-row items-center gap-3 rounded-full border bg-white px-5 py-3.5 ${
                  focused ? 'border-remetra-text-primary' : 'border-remetra-line-subtle'
                }`}
              >
                <Search size={20} color="#6e5a50" /* remetra-text-secondary */ strokeWidth={1.5} />
                <TextInput
                  autoFocus
                  value={query}
                  onChangeText={setQuery}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onSubmitEditing={() => add(q)}
                  placeholder="Search ingredients"
                  placeholderTextColor="#7a7068" // remetra-text-tertiary
                  accessibilityLabel="Search ingredients"
                  autoCorrect={false}
                  returnKeyType="search"
                  className="flex-1 font-figtree text-[16px] text-remetra-text-primary"
                  style={{ padding: 0 }}
                />
                {query.length > 0 && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8}>
                    <X size={18} color="#6e5a50" /* remetra-text-secondary */ strokeWidth={1.5} />
                  </Pressable>
                )}
              </View>

              <View className="mt-4 flex-row gap-3">
                {/* No voice on the frontend yet, so Say it does nothing for now. */}
                <ActionTile Icon={Mic} label="Say it" />
                <ActionTile Icon={ScanBarcode} label="Scan" onPress={onScan} />
              </View>

              <View className="mt-3 pb-4">
                {results.map((option, i) => (
                  <ResultRow
                    key={option.name}
                    title={option.name}
                    subtitle={option.meals.length > 0 ? mealsLabel(option.meals) : undefined}
                    onPress={() => add(option.name)}
                    last={i === results.length - 1 && exactMatch}
                  />
                ))}
                {q.length > 0 && !exactMatch && <ResultRow title={`Add “${q}”`} onPress={() => add(q)} last />}
              </View>
            </ScrollView>
          </Animated.View>
        </View>
      </KeyboardAvoider>
    </Modal>
  );
}

function ActionTile({ Icon, label, onPress }: { Icon: LucideIcon; label: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="flex-1 items-center gap-1.5 rounded-2xl bg-remetra-line-subtle py-4"
      style={({ pressed }) => ({ opacity: pressed && onPress ? 0.7 : 1 })}
    >
      <Icon size={20} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.5} />
      <Text className="font-figtree-semibold text-[14px] text-remetra-text-primary">{label}</Text>
    </Pressable>
  );
}

function ResultRow({
  title,
  subtitle,
  onPress,
  last,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `Add ${title}` : title}
      className={`flex-row items-center gap-4 py-4 ${last ? '' : 'border-b border-remetra-line-subtle'}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <View className="flex-1">
        <Text numberOfLines={1} className="font-figtree-semibold text-[15px] text-remetra-text-primary">
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} className="mt-0.5 font-figtree text-[13px] text-remetra-text-tertiary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {subtitle ? <Text className="font-figtree-semibold text-[15px] text-remetra-text-primary">Add</Text> : null}
    </Pressable>
  );
}