import { FoodLogEntry, FoodItem, FoodPrefill } from "../types/logs";
import { useBankStore } from "../store/bankStore";
import { Chips } from "./GenericChipComponent";
import { foodLogService } from "../api/food_log_service";
import { useAuthStore } from "../store/useAuthStore";
import { useNavigation } from '@react-navigation/native';
import { useUIStore } from "../store/uiStore";
import { useState, useEffect, useRef } from "react";
import { View, Text, Pressable, TextInput, type TextInputInstance } from "react-native";
import { ArrowLeft, Mic, ScanBarcode, Search, type LucideIcon } from "lucide-react-native";
import { VoiceLogSheet } from "./voice/VoiceLogSheet";
import { useVoiceSheet } from "./voice/useVoiceSheet";
import { TimeRow } from "./LogTimeRow";

export type { FoodPrefill };

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface FoodLogFormProps {
  onSubmit: (entry: FoodLogEntry) => void;
  onBack: () => void;
  onCloseModal: () => void;
  prefill?: FoodPrefill;
  /** A saved food to start with already selected (e.g. a one-tap re-log from Today). */
  initialFood?: FoodItem;
  initialTimestamp?: Date;
}

export const FoodLogForm: React.FC<FoodLogFormProps> = ({ onSubmit, onBack, onCloseModal, prefill, initialFood, initialTimestamp }) => {
  const username = useAuthStore((s) => s.user.name) ?? "";
  const { foods, addFood } = useBankStore();
  const navigation = useNavigation<any>();

  const [searchQuery, setSearchQuery] = useState(initialFood?.name ?? "");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(initialFood ?? null);
  const [isCustom, setIsCustom] = useState(Boolean(prefill ?? useBankStore.getState().scannedFood));

  const { scannedFood, setScannedFood } = useBankStore();
  const [customName, setCustomName] = useState(prefill?.name ?? scannedFood?.name ?? "");
  const [customIngredients, setCustomIngredients] = useState<string[]>(
    prefill?.ingredients ?? scannedFood?.ingredients ?? []
  );

  useEffect(() => {
    if (scannedFood) {
      setScannedFood(null);
    }
  }, [scannedFood, setScannedFood]);

  const [servings, setServings] = useState("1");
  const [timestamp, setTimestamp] = useState(() => prefill?.timestamp ?? initialTimestamp ?? new Date());

  // The form can stay mounted between opens (e.g. when the modal opens straight to food)
  const [prevInitialTimestamp, setPrevInitialTimestamp] = useState(initialTimestamp);
  if (initialTimestamp !== prevInitialTimestamp) {
    setPrevInitialTimestamp(initialTimestamp);
    if (initialTimestamp) setTimestamp(initialTimestamp);
  }
  const [prevInitialFood, setPrevInitialFood] = useState(initialFood);
  if (initialFood !== prevInitialFood) {
    setPrevInitialFood(initialFood);
    if (initialFood) {
      setSelectedFood(initialFood);
      setIsCustom(false);
      setSearchQuery(initialFood.name);
    }
  }
  const [notes, setNotes] = useState("");
  const voiceSheet = useVoiceSheet();
  const searchInputRef = useRef<TextInputInstance>(null);

  const filtered = foods.filter((f) =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // "Type it instead" from the voice sheet: back to search with the keyboard up
  const handleTypeInstead = () => {
    voiceSheet.close();
    setTimeout(() => searchInputRef.current?.focus(), 350);
  };

  const handleSelectFood = (food: FoodItem) => {
    setSelectedFood(food);
    setIsCustom(false);
    setSearchQuery(food.name);
  };

  // Voice only fills in the form: the parsed meal opens as a new meal to review, edit and log
  const handleVoiceParsed = (meal: { name: string; ingredients: string[] }) => {
    voiceSheet.close();
    setSelectedFood(null);
    setIsCustom(true);
    setCustomName(meal.name);
    setCustomIngredients(meal.ingredients);
  };

  const handleSwitchToCustom = () => {
    setSelectedFood(null);
    setIsCustom(true);
    setCustomName(searchQuery);
  };

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (saving) return;
    setSaving(true);
    setSubmitError(null);
    try {
      // A new meal named like a saved one (e.g. from Say it or Scan) logs that saved meal: food names are
      // unique per user, so creating it again would fail
      const existing = isCustom ? foods.find((f) => sameName(f.name, customName)) : undefined;
      const food = isCustom ? existing : selectedFood;
      const foodId = food?.id ?? (isCustom ? await addFood(customName.trim(), customIngredients) : null);
      if (!foodId) {
        setSubmitError("Couldn’t save that meal. Please try again.");
        return;
      }

      const created = await foodLogService.createFoodLog({
        food_id: foodId,
        quantity: `${servings} serving(s)`,
        timestamp: timestamp.toISOString(),
        notes: notes.trim() || undefined,
        username,
      });
      useUIStore.getState().notifyLogCreated();

      onSubmit({
        type: "food",
        foodId,
        name: food?.name ?? customName.trim(),
        ingredients: food?.ingredients ?? customIngredients,
        servings: parseFloat(servings) || 1,
        timestamp,
        logId: created.id,
      });
    } catch (error) {
      console.error("Failed to create food log entry:", error);
      setSubmitError("Couldn’t log that meal. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const isValid = isCustom ? customName.trim().length > 0 : selectedFood !== null;

  return (
    <View className="pb-10">
      <Pressable
        onPress={() => {
          if (!selectedFood && !isCustom) {
            onBack();
          } else {
            setIsCustom(false);
            setSearchQuery("");
            setSelectedFood(null);
          }
        }}
        accessibilityRole="button"
        className="mb-4 flex-row items-center gap-1.5 self-start"
        hitSlop={8}
      >
        <ArrowLeft size={18} color={TEXT_PRIMARY} strokeWidth={1.75} />
        <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">Back</Text>
      </Pressable>

      <Text accessibilityRole="header" className="font-prata text-[32px] leading-[40px] text-remetra-text-primary">
        What did you eat?
      </Text>
      <Text className="mt-1 font-figtree text-[14px] leading-5 text-remetra-text-secondary">
        Search, pick one of your meals, or say it.
      </Text>

      {/* Search / Select */}
      {!selectedFood && !isCustom && (
        <>
          <View className="mt-4 flex-row items-center gap-2.5 rounded-2xl border border-remetra-line-subtle bg-white px-4">
            <Search size={18} color={TEXT_TERTIARY} strokeWidth={1.5} />
            <TextInput
              ref={searchInputRef}
              className="flex-1 py-3 font-figtree text-[16px] text-remetra-text-primary"
              placeholder="Search foods or dishes"
              placeholderTextColor={TEXT_TERTIARY}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>

          <View className="mt-4 flex-row gap-3">
            <ActionTile Icon={Mic} label="Say it" onPress={voiceSheet.open} />
            <ActionTile
              Icon={ScanBarcode}
              label="Scan"
              onPress={() => {
                onCloseModal();
                setTimeout(() => navigation.navigate('BarcodeScanner', { returnTo: 'log' }), 300);
              }}
            />
          </View>

          <Pressable
            onPress={handleSwitchToCustom}
            accessibilityRole="button"
            className="mt-4 items-center rounded-full border border-remetra-chip-line bg-white py-3"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">+ New Food</Text>
          </Pressable>

          <View className="mt-4 gap-2.5">
            {filtered.map((food) => (
              <Pressable
                key={food.id}
                onPress={() => handleSelectFood(food)}
                accessibilityRole="button"
                className="rounded-2xl border border-remetra-line-subtle bg-white px-4 py-3.5"
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              >
                <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">{food.name}</Text>
                <Text className="mt-0.5 font-figtree text-[13px] leading-[18px] text-remetra-text-secondary">
                  {food.ingredients.join(", ")}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      {/* Selected food summary */}
      {selectedFood && !isCustom && (
        <View className="mt-4 rounded-2xl bg-remetra-line-subtle px-4 py-4">
          <Text className="font-prata text-[22px] leading-[28px] text-remetra-text-primary">{selectedFood.name}</Text>
          <Text className="mt-1 font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            {selectedFood.ingredients.join(", ")}
          </Text>
        </View>
      )}

      {/* Custom food entry */}
      {isCustom && (
        <View>
          <SectionTitle className="mt-6">Name</SectionTitle>
          <TextInput
            className={INPUT}
            placeholder="Food name"
            placeholderTextColor={TEXT_TERTIARY}
            value={customName}
            onChangeText={setCustomName}
          />
          <View className="mt-6 flex-row items-end justify-between">
            <SectionTitle>What’s in it</SectionTitle>
            <Text className="font-figtree text-[12px] text-remetra-text-tertiary">Enter to add</Text>
          </View>
          <View className="mt-3">
            <Chips
              items={customIngredients}
              itemName="Ingredients"
              placeholder="Add Ingredients..."
              chipClassName="border border-remetra-text-tertiary/40 bg-remetra-line-subtle py-2 pl-3.5 pr-3"
              chipTextClassName="font-figtree-semibold text-[14px] text-remetra-text-primary"
              removeIconColor={TEXT_PRIMARY}
              inputClassName="flex-1 rounded-2xl border border-remetra-line-subtle bg-white px-4 py-3 font-figtree text-[16px] text-remetra-text-primary"
              onAdd={(ing) => setCustomIngredients((prev) => [...prev, ing])}
              onRemove={(i) => setCustomIngredients((prev) => prev.filter((_, idx) => idx !== i))}
            />
          </View>
        </View>
      )}

      {/* Servings + Timestamp */}
      {(selectedFood || isCustom) && (
        <>
          <SectionTitle className="mt-6">Servings</SectionTitle>
          <TextInput
            className={INPUT}
            value={servings}
            onChangeText={setServings}
            placeholder="1"
            placeholderTextColor={TEXT_TERTIARY}
            accessibilityLabel="Servings"
          />

          <View className="mt-6">
            <TimeRow value={timestamp} onChange={setTimestamp} />
          </View>

          <SectionTitle className="mt-6">Notes</SectionTitle>
          <TextInput
            className={`${INPUT} min-h-[88px]`}
            style={{ textAlignVertical: "top" }}
            placeholder="Anything else about this meal (optional)"
            placeholderTextColor={TEXT_TERTIARY}
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          {submitError && (
            <Text accessibilityRole="alert" className="mt-4 text-center font-figtree text-[14px] text-remetra-ember">
              {submitError}
            </Text>
          )}

          <Pressable
            onPress={handleSubmit}
            disabled={!isValid || saving}
            accessibilityRole="button"
            accessibilityState={{ disabled: !isValid || saving }}
            className="mt-6 items-center rounded-full bg-remetra-emergency py-4"
            style={{ opacity: isValid && !saving ? 1 : 0.4 }}
          >
            <Text className="font-figtree-semibold text-[17px] text-white">{saving ? "Logging…" : "Log Food"}</Text>
          </Pressable>
        </>
      )}

      {voiceSheet.mounted && (
        <VoiceLogSheet
          key={voiceSheet.key}
          visible={voiceSheet.visible}
          onClose={voiceSheet.close}
          onTypeInstead={handleTypeInstead}
          onParsed={handleVoiceParsed}
          onDismissed={voiceSheet.dismissed}
        />
      )}
    </View>
  );
};

// Same look as the saved-meal sheet (LogSavedMeal), so every way of logging a meal matches
const TEXT_PRIMARY = "#3b2a24"; // remetra-text-primary
const TEXT_TERTIARY = "#7a7068"; // remetra-text-tertiary
const INPUT =
  "mt-3 rounded-2xl border border-remetra-line-subtle bg-white px-4 py-3 font-figtree text-[16px] text-remetra-text-primary";

function SectionTitle({ children, className = "" }: { children: string; className?: string }) {
  return (
    <Text accessibilityRole="header" className={`font-prata text-[22px] leading-[28px] text-remetra-text-primary ${className}`}>
      {children}
    </Text>
  );
}

function ActionTile({ Icon, label, onPress }: { Icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="flex-1 items-center gap-1.5 rounded-2xl bg-remetra-line-subtle py-4"
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <Icon size={20} color={TEXT_PRIMARY} strokeWidth={1.5} />
      <Text className="font-figtree-semibold text-[14px] text-remetra-text-primary">{label}</Text>
    </Pressable>
  );
}
