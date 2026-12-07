import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View, type ViewStyle } from 'react-native';
import { type RouteProp, useIsFocused, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronLeft, X } from 'lucide-react-native';

import { useAppNavigation } from '../../navigation/hooks';
import type { MainStackParamList } from '../../navigation/stacks/MainStack';
import { useBankStore } from '../../store/bankStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useUIStore } from '../../store/uiStore';
import { foodLogService } from '../../api/food_log_service';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';
import { LogWash } from '../../components/LogBackground';
import { TimeRow } from '../../components/LogTimeRow';
import { MealSlotPicker, slotForDate, type MealSlot } from '../../components/MealSlotPicker';
import { IngredientSheet } from '../../components/IngredientSheet';
import { variationName } from '../../components/LogSavedMeal';

const softShadow: ViewStyle = {
  shadowColor: '#3b2a24', // remetra-text-primary
  shadowOpacity: 0.08,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
};

const norm = (s: string) => s.trim().toLowerCase();
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => norm(x) === norm(b[i]));

/** "2 serving(s)" → "2"; anything else is shown as-is. */
const servingsFrom = (quantity?: string | null) => quantity?.replace(/\s*serving\(s\)\s*$/i, '').trim() || '1';

export function FoodDetailsScreen() {
  const navigation = useAppNavigation();
  const { params } = useRoute<RouteProp<MainStackParamList, 'FoodDetails'>>();
  const insets = useSafeAreaInsets();
  const fontsReady = useAskFonts();
  const username = useAuthStore((s) => s.user.name) ?? '';
  const { foods, addFood } = useBankStore();

  // Opened from a History card: edit that log. Its food is locked, since the backend can't change a log's food.
  const editLogId = params.editLogId;
  const isEditing = Boolean(editLogId);

  const [customName, setCustomName] = useState<string | null>(null);
  const [ingredients, setIngredients] = useState<string[]>(params.ingredients);
  const name =
    customName ?? (params.foodId ? variationName(params.name, params.ingredients, ingredients) : params.name);
  const [addingIngredient, setAddingIngredient] = useState(false);
  const scanRequested = useRef(false);
  const isFocused = useIsFocused();
  const { scannedFood, setScannedFood } = useBankStore();

  const [servings, setServings] = useState(() => (isEditing ? servingsFrom(params.quantity) : '1'));
  const [timestamp, setTimestamp] = useState(() =>
    params.initialTimestamp ? new Date(params.initialTimestamp) : new Date()
  );
  const [slot, setSlot] = useState<MealSlot>(() => params.slot ?? slotForDate(timestamp));
  const [saveAsMeal, setSaveAsMeal] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addIngredient = (value: string) => {
    const ingredient = value.trim();
    if (ingredient) {
      setIngredients((prev) => (prev.some((i) => norm(i) === norm(ingredient)) ? prev : [...prev, ingredient]));
    }
  };

  const scanIngredient = () => {
    setAddingIngredient(false);
    scanRequested.current = true;
    setTimeout(() => navigation.navigate('BarcodeScanner', {}), 300);
  };

  useEffect(() => {
    if (isFocused && scannedFood && scanRequested.current) {
      scanRequested.current = false;
      setScannedFood(null);
      addIngredient(scannedFood.name);
    }
  }, [isFocused, scannedFood]);

  const removeIngredient = (index: number) => setIngredients((prev) => prev.filter((_, i) => i !== index));

  const canLog = name.trim().length > 0 && !saving;

  // Saved food unchanged → log it. Otherwise log under this name: reuse a food with the same name and
  // ingredients, refuse a clash (names are unique per user), or create a new one. Saved foods aren't edited.
  const handleLog = async () => {
    setSaving(true);
    setError(null);

    const trimmed = name.trim();
    const existing = foods.find((f) => norm(f.name) === norm(trimmed));
    let foodId: string | null;
    if (existing) {
      if (!sameList(existing.ingredients, ingredients)) {
        setError(`You already have a meal called “${existing.name}”. Change the name to save this version.`);
        setSaving(false);
        return;
      }
      foodId = existing.id;
    } else {
      foodId = await addFood(trimmed, ingredients);
    }
    if (!foodId) {
      setError("Couldn't save this food. Try again.");
      setSaving(false);
      return;
    }

    try {
      await foodLogService.createFoodLog({
        food_id: foodId,
        quantity: `${servings} serving(s)`,
        timestamp: timestamp.toISOString(),
        username,
      });
      useUIStore.getState().notifyLogCreated();
      navigation.popToTop();
    } catch (err) {
      console.error('Failed to create food log entry:', err);
      setError("Couldn't log this. Try again.");
      setSaving(false);
    }
  };

  const handleSaveChanges = async () => {
    if (!editLogId) return;
    setSaving(true);
    setError(null);
    try {
      // Only quantity and time change; the backend leaves the log's notes as they were.
      await foodLogService.updateFoodLog(editLogId, {
        quantity: `${servings} serving(s)`,
        timestamp: timestamp.toISOString(),
      });
      useUIStore.getState().notifyLogCreated();
      navigation.goBack();
    } catch (err) {
      console.error('Failed to update food log:', err);
      setError("Couldn't save your changes. Try again.");
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editLogId) return;
    Alert.alert('Delete this food?', "This removes this log. Your saved meal isn't changed.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          setError(null);
          try {
            await foodLogService.deleteFoodLog(editLogId);
            useUIStore.getState().notifyLogCreated();
            navigation.goBack();
          } catch (err) {
            console.error('Failed to delete food log:', err);
            setError("Couldn't delete this food. Try again.");
            setSaving(false);
          }
        },
      },
    ]);
  };

  if (!fontsReady) return <View className="flex-1 bg-white" />;

  return (
    <View className="flex-1 bg-white">
      <LogWash />
      <KeyboardAvoider style={{ paddingTop: insets.top }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 32 }}
        >
          <BackButton onPress={() => navigation.goBack()} />

          <Text className="mt-6 font-figtree-semibold text-[15px] text-remetra-text-primary">Dish name</Text>
          <TextInput
            value={name}
            onChangeText={setCustomName}
            editable={!isEditing}
            placeholder="e.g. Turkey sandwich"
            placeholderTextColor="#7a7068" // remetra-text-tertiary
            accessibilityLabel="Dish name"
            className={`mt-2 rounded-2xl border border-remetra-line-subtle px-5 py-4 font-figtree text-[17px] text-remetra-text-primary ${
              isEditing ? 'bg-remetra-line-subtle' : 'bg-white'
            }`}
          />

          <SectionTitle className="mt-8">What was in it?</SectionTitle>
          {ingredients.length > 0 && (
            <View className="mt-4 flex-row flex-wrap gap-3">
              {ingredients.map((ingredient, i) => (
                <IngredientChip
                  key={`${ingredient}-${i}`}
                  label={ingredient}
                  onRemove={isEditing ? undefined : () => removeIngredient(i)}
                />
              ))}
            </View>
          )}
          {isEditing ? (
            <Text className="mt-3 font-figtree text-[13px] text-remetra-text-tertiary">
              To change what you ate, delete this and log it again.
            </Text>
          ) : (
            <SoftPill label="Add ingredient" onPress={() => setAddingIngredient(true)} className="mt-4 self-start" />
          )}

          <SectionTitle className="mt-8">How much?</SectionTitle>
          <TextInput
            value={servings}
            onChangeText={setServings}
            placeholder="e.g. '1 cup', '2 slices'"
            placeholderTextColor="#7a7068" // remetra-text-tertiary
            accessibilityLabel="Servings"
            className="mt-4 rounded-2xl border border-remetra-line-subtle bg-white px-5 py-4 font-figtree text-[17px] text-remetra-text-primary"
          />

          <SectionTitle className="mt-8">When</SectionTitle>
          <View className="mt-4 gap-3">
            <MealSlotPicker value={slot} onChange={setSlot} />
            <TimeRow value={timestamp} onChange={setTimestamp} />
          </View>

          {!isEditing && (
            <Pressable
              onPress={() => setSaveAsMeal((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: saveAsMeal }}
              className="mt-8 flex-row items-start gap-4"
            >
              <View
                className={`h-7 w-7 items-center justify-center rounded-md ${
                  saveAsMeal ? 'bg-remetra-emergency' : 'border border-remetra-text-tertiary bg-white'
                }`}
              >
                {saveAsMeal && <Check size={16} color="#ffffff" strokeWidth={2.5} />}
              </View>
              <Text className="flex-1 font-figtree text-[16px] leading-6 text-remetra-text-secondary">
                Save as one of my meals so I can log it again in one tap
              </Text>
            </Pressable>
          )}
        </ScrollView>

        <View
          className="border-t border-remetra-line-subtle bg-white px-6 pt-4"
          style={{ paddingBottom: insets.bottom + 12 }}
        >
          {error && <Text className="mb-3 text-center font-figtree text-[14px] text-remetra-ember">{error}</Text>}
          <Pressable
            onPress={isEditing ? handleSaveChanges : handleLog}
            disabled={!canLog}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canLog }}
            className="items-center rounded-full bg-remetra-emergency py-4"
            style={{ opacity: canLog ? 1 : 0.4 }}
          >
            <Text className="font-figtree-semibold text-[17px] text-white">
              {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Log it'}
            </Text>
          </Pressable>
          {isEditing && (
            <Pressable onPress={handleDelete} disabled={saving} accessibilityRole="button" className="mt-2 items-center py-3">
              <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">Delete this food</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoider>

      <IngredientSheet
        visible={addingIngredient}
        current={ingredients}
        onAdd={addIngredient}
        onScan={scanIngredient}
        onClose={() => setAddingIngredient(false)}
      />
    </View>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      hitSlop={8}
      className="mt-2 h-14 w-14 items-center justify-center rounded-full bg-white/70"
      style={({ pressed }) => [softShadow, { opacity: pressed ? 0.7 : 1 }]}
    >
      <ChevronLeft size={24} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.5} />
    </Pressable>
  );
}

function SectionTitle({ children, className = '' }: { children: string; className?: string }) {
  return (
    <Text
      accessibilityRole="header"
      className={`font-prata text-[24px] leading-[32px] text-remetra-text-primary ${className}`}
    >
      {children}
    </Text>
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

function IngredientChip({ label, onRemove }: { label: string; onRemove?: () => void }) {
  return (
    <View className="flex-row items-center gap-2 rounded-full border border-remetra-text-tertiary/40 bg-remetra-line-subtle py-2.5 pl-4 pr-3">
      <Check size={16} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.75} />
      <Text className="font-figtree-semibold text-[15px] text-remetra-text-primary">{label}</Text>
      {onRemove && (
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={8}>
          <X size={16} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.75} />
        </Pressable>
      )}
    </View>
  );
}