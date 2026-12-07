import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Mic, ScanBarcode, X, type LucideIcon } from 'lucide-react-native';

import { KeyboardAvoider } from './KeyboardAvoider';
import { TimeRow } from './LogTimeRow';
import { ingredientOptions } from './IngredientSheet';
import { useBankStore } from '../store/bankStore';
import { useAuthStore } from '../store/useAuthStore';
import { useUIStore } from '../store/uiStore';
import { foodLogService } from '../api/food_log_service';
import type { FoodItem } from '../types/logs';

const MAX_EXTRAS = 4;

const norm = (s: string) => s.trim().toLowerCase();
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => norm(x) === norm(b[i]));

export function variationName(base: string, original: string[], current: string[]): string {
  const added = current.filter((i) => !original.some((o) => norm(o) === norm(i)));
  const removed = original.filter((o) => !current.some((i) => norm(i) === norm(o)));
  const parts: string[] = [];
  if (added.length) parts.push(`+ ${added.join(', ')}`);
  if (removed.length) parts.push(`- ${removed.join(', ')}`);
  return parts.length ? `${base} ${parts.join(' ')}` : base;
}

export type SavedMealDraft = {
  ingredients: string[];
  customExtras: string[];
  selectedExtras: string[];
  timestamp: Date;
  name?: string | null;
};

/** The user's most-used ingredients from other saved meals that aren't already in this one. */
export function suggestedExtras(foods: FoodItem[], food: FoodItem, limit = MAX_EXTRAS): string[] {
  const inMeal = new Set(food.ingredients.map(norm));
  return ingredientOptions(foods)
    .filter((option) => !inMeal.has(norm(option.name)))
    .sort((a, b) => b.meals.length - a.meals.length)
    .slice(0, limit)
    .map((option) => option.name);
}

interface LogSavedMealProps {
  /** The saved meal being logged again; null hides the sheet. */
  food: FoodItem | null;
  initialTimestamp: Date;
  initialDraft?: SavedMealDraft;
  onScan: (draft: SavedMealDraft) => void;
  onClose: () => void;
  onLogged: () => void;
}

export function LogSavedMeal({ food, initialTimestamp, initialDraft, onScan, onClose, onLogged }: LogSavedMealProps) {
  const insets = useSafeAreaInsets();
  const username = useAuthStore((s) => s.user.name) ?? '';
  const foods = useBankStore((s) => s.foods);
  const addFood = useBankStore((s) => s.addFood);

  const [ingredients, setIngredients] = useState<string[]>(initialDraft?.ingredients ?? food?.ingredients ?? []);
  const [customExtras] = useState<string[]>(initialDraft?.customExtras ?? []);
  const [selectedExtras, setSelectedExtras] = useState<string[]>(initialDraft?.selectedExtras ?? []);
  const [timestamp, setTimestamp] = useState(initialDraft?.timestamp ?? initialTimestamp);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customName, setCustomName] = useState<string | null>(initialDraft?.name ?? null);

  const visible = food !== null;
  const extraChips = useMemo(() => {
    if (!food) return [];
    const suggested = suggestedExtras(foods, food);
    const extra = customExtras.filter((c) => !suggested.some((s) => norm(s) === norm(c)));
    return [...suggested, ...extra];
  }, [foods, food, customExtras]);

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

  const toggleExtra = (extra: string) =>
    setSelectedExtras((prev) => (prev.includes(extra) ? prev.filter((e) => e !== extra) : [...prev, extra]));

    const finalIngredients = [
        ...ingredients,
        ...selectedExtras.filter((e) => !ingredients.some((i) => norm(i) === norm(e))),
    ];
    const changed = food ? !sameList(finalIngredients, food.ingredients) : false;
    const versionName = food ? customName ?? variationName(food.name, food.ingredients, finalIngredients) : '';

  // Unchanged → log the saved meal. Changed → log a new food under its own name; the saved meal isn't edited.
  const handleLog = async () => {
    if (!food) return;
    setSaving(true);
    setError(null);

    let foodId: string | null = food.id;
    if (changed) {
      const name = versionName.trim();
      const existing = foods.find((f) => norm(f.name) === norm(name));
      if (existing && !sameList(existing.ingredients, finalIngredients)) {
        setError(`You already have a meal called “${existing.name}”. Change the name to save this version.`);
        setSaving(false);
        return;
      }
      foodId = existing ? existing.id : await addFood(name, finalIngredients);
    }
    if (!foodId) {
      setError("Couldn't save this food. Try again.");
      setSaving(false);
      return;
    }

    try {
      await foodLogService.createFoodLog({
        food_id: foodId,
        quantity: '1 serving(s)',
        timestamp: timestamp.toISOString(),
        username,
      });
      useUIStore.getState().notifyLogCreated();
      onLogged();
    } catch (err) {
      console.error('Failed to create food log entry:', err);
      setError("Couldn't log this. Try again.");
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <KeyboardAvoider>
        <View className="flex-1 justify-end">
          {/* Backdrop sits behind the panel, so it never competes with the ScrollView for touches. */}
          <Pressable
            className="absolute inset-0 bg-black/40"
            onPress={onClose}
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
                Log {food?.name}
              </Text>
              <Text className="mt-1 font-figtree text-[14px] leading-5 text-remetra-text-secondary">
                Change anything for this time. Your saved meal stays the same.
              </Text>

              <View className="mt-4 flex-row gap-3">
                {/* No voice on the frontend yet, so Say it does nothing for now. */}
                <ActionTile Icon={Mic} label="Say it" />
                <ActionTile
                  Icon={ScanBarcode}
                  label="Scan"
                  onPress={() => onScan({ ingredients, customExtras, selectedExtras, timestamp, name: customName })}
                />
              </View>

              <SectionTitle className="mt-6">What’s in it</SectionTitle>
              <View className="mt-3 flex-row flex-wrap gap-2.5">
                {ingredients.map((ingredient, i) => (
                  <IngredientChip
                    key={`${ingredient}-${i}`}
                    label={ingredient}
                    onRemove={() => setIngredients((prev) => prev.filter((_, idx) => idx !== i))}
                  />
                ))}
              </View>

              {extraChips.length > 0 && (
                <>
                  <SectionTitle className="mt-6">Add extras</SectionTitle>
                  <View className="mt-3 flex-row flex-wrap gap-2.5">
                    {extraChips.map((extra) => (
                      <ExtraChip
                        key={extra}
                        label={extra}
                        selected={selectedExtras.includes(extra)}
                        onPress={() => toggleExtra(extra)}
                      />
                    ))}
                  </View>
                </>
              )}

              {changed && (
                <>
                  <Text className="mt-6 font-figtree-semibold text-[15px] text-remetra-text-primary">
                    Save this version as
                  </Text>
                  <TextInput
                    value={versionName}
                    onChangeText={setCustomName}
                    accessibilityLabel="Save this version as"
                    className="mt-2 rounded-2xl border border-remetra-line-subtle bg-white px-4 py-3 font-figtree text-[16px] text-remetra-text-primary"
                  />
                </>
              )}

              <View className="mt-6">
                <TimeRow value={timestamp} onChange={setTimestamp} />
              </View>

              {error && <Text className="mt-4 text-center font-figtree text-[14px] text-remetra-ember">{error}</Text>}

              <Pressable
                onPress={handleLog}
                disabled={saving}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                className="mt-6 items-center rounded-full bg-remetra-emergency py-4"
                style={{ opacity: saving ? 0.4 : 1 }}
              >
                <Text className="font-figtree-semibold text-[17px] text-white">{saving ? 'Logging…' : 'Log it'}</Text>
              </Pressable>
              <Pressable onPress={onClose} accessibilityRole="button" className="mb-2 mt-2 items-center py-3">
                <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">Cancel</Text>
              </Pressable>
            </ScrollView>
          </Animated.View>
        </View>
      </KeyboardAvoider>
    </Modal>
  );
}


function SectionTitle({ children, className = '' }: { children: string; className?: string }) {
  return (
    <Text accessibilityRole="header" className={`font-prata text-[22px] leading-[28px] text-remetra-text-primary ${className}`}>
      {children}
    </Text>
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

function IngredientChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <View className="flex-row items-center gap-2 rounded-full border border-remetra-text-tertiary/40 bg-remetra-line-subtle py-2 pl-3.5 pr-3">
      <Check size={14} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.75} />
      <Text className="font-figtree-semibold text-[14px] text-remetra-text-primary">{label}</Text>
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={8}>
        <X size={14} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.75} />
      </Pressable>
    </View>
  );
}

function ExtraChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      className={`flex-row items-center gap-2 rounded-full border px-4 py-2 ${
        selected ? 'border-remetra-text-tertiary/40 bg-remetra-line-subtle' : 'border-remetra-chip-line bg-white'
      }`}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {selected && <Check size={14} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.75} />}
      <Text className="font-figtree text-[14px] text-remetra-text-primary">{label}</Text>
    </Pressable>
  );
}