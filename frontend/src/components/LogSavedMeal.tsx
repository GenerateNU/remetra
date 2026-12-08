import { useEffect, useMemo, useState } from 'react';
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
import type { FoodItem, FoodLogEntry } from '../types/logs';
import { VoiceLogSheet } from './voice/VoiceLogSheet';
import { useVoiceSheet } from './voice/useVoiceSheet';

const MAX_EXTRAS = 4;

const norm = (s: string) => s.trim().toLowerCase();
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => norm(x) === norm(b[i]));

/** Why a servings value can't be logged, or null if it's a whole number of at least 1. */
export function servingsError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter how many servings you had.';
  if (!/^\d+$/.test(trimmed) || Number(trimmed) < 1) return 'Servings must be a whole number, like 1 or 2.';
  return null;
}

export type SavedMealDraft = {
  ingredients: string[];
  customExtras: string[];
  selectedExtras: string[];
  timestamp: Date;
  name?: string;
  servings?: string;
  notes?: string;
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
  /** The log was saved; entry carries its id so the caller can offer Undo. */
  onLogged: (entry: FoodLogEntry) => void;
}

export function LogSavedMeal({ food, initialTimestamp, initialDraft, onScan, onClose, onLogged }: LogSavedMealProps) {
  const insets = useSafeAreaInsets();
  const username = useAuthStore((s) => s.user.name) ?? '';
  const foods = useBankStore((s) => s.foods);
  const addFood = useBankStore((s) => s.addFood);

  const [ingredients, setIngredients] = useState<string[]>(initialDraft?.ingredients ?? food?.ingredients ?? []);
  const [customExtras, setCustomExtras] = useState<string[]>(initialDraft?.customExtras ?? []);
  const [selectedExtras, setSelectedExtras] = useState<string[]>(initialDraft?.selectedExtras ?? []);
  const [timestamp, setTimestamp] = useState(initialDraft?.timestamp ?? initialTimestamp);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(initialDraft?.name ?? food?.name ?? '');
  const [servings, setServings] = useState(initialDraft?.servings ?? '1');
  const [notes, setNotes] = useState(initialDraft?.notes ?? '');
  // Stays mounted while it slides closed, so iOS can't leave a frozen layer behind (#220, #228)
  const voiceSheet = useVoiceSheet();
  const servingsProblem = servingsError(servings);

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

  // Said ingredients come in as extras, already picked. One that's already a chip just gets picked.
  const addSaidIngredients = (meal: { ingredients: string[] }) => {
    voiceSheet.close();
    const chips = [...extraChips];
    const picked = [...selectedExtras];
    for (const raw of meal.ingredients) {
      const said = raw.trim();
      if (!said || ingredients.some((i) => norm(i) === norm(said))) continue;
      let chip = chips.find((c) => norm(c) === norm(said));
      if (!chip) {
        chip = said;
        chips.push(said);
      }
      if (!picked.includes(chip)) picked.push(chip);
    }
    setCustomExtras((prev) => [...prev, ...chips.slice(extraChips.length)]);
    setSelectedExtras(picked);
  };

  const draft = (): SavedMealDraft => ({
    ingredients,
    customExtras,
    selectedExtras,
    timestamp,
    name,
    servings,
    notes,
  });

  const finalIngredients = [
    ...ingredients,
    ...selectedExtras.filter((e) => !ingredients.some((i) => norm(i) === norm(e))),
  ];
  // Names are unique per user, so a name already used by a meal with other ingredients can't be logged
  const trimmedName = name.trim();
  const sameName = foods.find((f) => norm(f.name) === norm(trimmedName));
  const nameProblem = !trimmedName
    ? 'Give this meal a name.'
    : sameName && !sameList(sameName.ingredients, finalIngredients)
      ? `You already have a meal called “${sameName.name}”. Give this version its own name.`
      : null;
  const canLog = !saving && !servingsProblem && !nameProblem;

  // Same name and ingredients as a saved meal → log that meal. Anything else → save it as a new meal and log
  // that; the saved meal this started from isn't edited.
  const handleLog = async () => {
    if (!food || !canLog) return;
    setSaving(true);
    setError(null);

    const foodId = sameName ? sameName.id : await addFood(trimmedName, finalIngredients);
    if (!foodId) {
      setError("Couldn't save this food. Try again.");
      setSaving(false);
      return;
    }

    const count = Number(servings.trim());
    try {
      const created = await foodLogService.createFoodLog({
        food_id: foodId,
        quantity: `${count} serving(s)`,
        timestamp: timestamp.toISOString(),
        notes: notes.trim() || undefined,
        username,
      });
      useUIStore.getState().notifyLogCreated();
      onLogged({
        type: 'food',
        foodId,
        name: trimmedName,
        ingredients: finalIngredients,
        servings: count,
        timestamp,
        logId: created.id,
      });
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
                <ActionTile Icon={Mic} label="Say it" onPress={voiceSheet.open} />
                <ActionTile Icon={ScanBarcode} label="Scan" onPress={() => onScan(draft())} />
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

              <SectionTitle className="mt-6">Name</SectionTitle>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="e.g. Turkey sandwich"
                placeholderTextColor="#7a7068" // remetra-text-tertiary
                accessibilityLabel="Name"
                className={`mt-3 rounded-2xl border bg-white px-4 py-3 font-figtree text-[16px] text-remetra-text-primary ${
                  nameProblem ? 'border-remetra-ember' : 'border-remetra-line-subtle'
                }`}
              />
              {nameProblem && (
                <Text accessibilityRole="alert" className="mt-2 font-figtree text-[14px] text-remetra-ember">
                  {nameProblem}
                </Text>
              )}

              <SectionTitle className="mt-6">How many servings?</SectionTitle>
              <TextInput
                value={servings}
                onChangeText={setServings}
                keyboardType="number-pad"
                placeholder="1"
                placeholderTextColor="#7a7068" // remetra-text-tertiary
                accessibilityLabel="Servings"
                className={`mt-3 rounded-2xl border bg-white px-4 py-3 font-figtree text-[16px] text-remetra-text-primary ${
                  servingsProblem ? 'border-remetra-ember' : 'border-remetra-line-subtle'
                }`}
              />
              {servingsProblem && (
                <Text accessibilityRole="alert" className="mt-2 font-figtree text-[14px] text-remetra-ember">
                  {servingsProblem}
                </Text>
              )}

              <View className="mt-6">
                <TimeRow value={timestamp} onChange={setTimestamp} />
              </View>

              <SectionTitle className="mt-6">Notes</SectionTitle>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                multiline
                placeholder="Anything else about this meal (optional)"
                placeholderTextColor="#7a7068" // remetra-text-tertiary
                accessibilityLabel="Notes"
                className="mt-3 min-h-[88px] rounded-2xl border border-remetra-line-subtle bg-white px-4 py-3 font-figtree text-[16px] text-remetra-text-primary"
                style={{ textAlignVertical: 'top' }}
              />

              {error && <Text className="mt-4 text-center font-figtree text-[14px] text-remetra-ember">{error}</Text>}

              <Pressable
                onPress={handleLog}
                disabled={!canLog}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canLog }}
                className="mt-6 items-center rounded-full bg-remetra-emergency py-4"
                style={{ opacity: canLog ? 1 : 0.4 }}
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

      {voiceSheet.mounted && (
        <VoiceLogSheet
          key={voiceSheet.key}
          visible={voiceSheet.visible}
          onClose={voiceSheet.close}
          onTypeInstead={voiceSheet.close}
          onParsed={addSaidIngredients}
          onDismissed={voiceSheet.dismissed}
        />
      )}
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