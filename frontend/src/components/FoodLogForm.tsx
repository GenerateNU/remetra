import { FoodLogEntry, FoodItem, FoodPrefill } from "../types/logs";
import { useBankStore } from "../store/bankStore";
import { Chips } from "./GenericChipComponent";
import { foodLogService } from "../api/food_log_service";
import { useAuthStore } from "../store/useAuthStore";
import { useNavigation } from '@react-navigation/native';
import { useUIStore } from "../store/uiStore";
import { useState, useEffect, useRef } from "react";
import { View, Text, TouchableOpacity, TextInput, type TextInputInstance } from "react-native";
import { ArrowLeft, Mic, ScanBarcode } from "lucide-react-native";
import { VoiceLogSheet } from "./voice/VoiceLogSheet";
import { useVoiceSheet } from "./voice/useVoiceSheet";
import { LogDateTimePicker } from "./LogDateTimePicker";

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
      <TouchableOpacity
        onPress={() => {
          if (!selectedFood && !isCustom) {
            onBack()
          } else {
            setIsCustom(false); setSearchQuery(""); setSelectedFood(null)
          }
        }}
        className="flex-row items-center gap-1.5 mb-4"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <ArrowLeft size={18} color="#B8624F" strokeWidth={2} />
        <Text className="text-base font-ptserif text-remetra-burgundy">Back</Text>
      </TouchableOpacity>
      <View className="mb-3">
        <Text className="text-2xl font-bold font-ptserif text-remetra-espresso">
          What did you eat?
        </Text>
        <Text className="text-sm font-ptserif text-remetra-warm-brown mt-1">
          Search, pick one of your meals, or say it.
        </Text>
      </View>

      {/* Search / Select */}
      {!selectedFood && !isCustom && (
        <>
          <TextInput
            ref={searchInputRef}
            className="border border-remetra-border rounded-xl p-3 mb-3 bg-remetra-surface"
            placeholder="Search foods or dishes"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />

          {/* Action tiles — matches Figma "Say it" / "Scan" cards */}
          <View className="flex-row gap-2 mb-4">
            <TouchableOpacity
              className="flex-1 items-center justify-center rounded-[18px] py-3 bg-remetra-line-subtle"
              onPress={voiceSheet.open}
              activeOpacity={0.6}
              accessibilityLabel="Say it"
            >
              <Mic size={22} color="#3b2a24" strokeWidth={1.5} />
              <Text className="text-sm font-figtree-semibold text-remetra-text-primary mt-1.5">Say it</Text>
            </TouchableOpacity>
            <TouchableOpacity
              className="flex-1 items-center justify-center rounded-[18px] py-3 bg-remetra-line-subtle"
              onPress={() => {
                onCloseModal();
                setTimeout(() => navigation.navigate('BarcodeScanner', { returnTo: 'log' }), 300);
              }}
              activeOpacity={0.6}
              accessibilityLabel="Scan"
            >
              <ScanBarcode size={22} color="#3b2a24" strokeWidth={1.5} />
              <Text className="text-sm font-figtree-semibold text-remetra-text-primary mt-1.5">Scan</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            className="rounded-lg p-3.5 bg-remetra-burgundy mb-2 opacity-80"
            onPress={handleSwitchToCustom}
            activeOpacity={0.6}
          >
            <Text className="font-medium text-base font-ptserif text-white">+ New Food</Text>
          </TouchableOpacity>

          <View className="gap-2 mb-3">
            {filtered.map((food) => (
              <TouchableOpacity
                key={food.id}
                className="border border-remetra-mauve/40 rounded-lg p-3.5 bg-remetra-surface/30"
                onPress={() => handleSelectFood(food)}
              >
                <Text className="text-base font-medium text-remetra-espresso">{food.name}</Text>
                <Text className="text-xs text-remetra-burgundy mt-0.5">
                  {food.ingredients.join(", ")}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      {/* Selected food summary */}
      {selectedFood && !isCustom && (
        <View className="bg-remetra-surface-accent border border-remetra-espresso/80 rounded-xl p-3.5 mb-2">
          <View className="flex-row justify-between items-center">
            <Text className="text-lg font-semibold text-remetra-espresso">{selectedFood.name}</Text>
          </View>
          <Text className="text-xs text-remetra-warm-brown mt-0.5">
            {selectedFood.ingredients.join(", ")}
          </Text>
        </View>
      )}

      {/* Custom food entry */}
      {isCustom && (
        <View>
          <TextInput
            className="text-sm border border-remetra-border rounded-lg p-3 mb-2 bg-remetra-surface text-remetra-espresso"
            placeholder="Food name"
            value={customName}
            onChangeText={setCustomName}
          />
          <View className="flex-row justify-between items-center">
            <Text className="text-sm font-ptserif text-remetra-warm-brown mt-2 mb-1">Ingredients</Text>
            <Text className="text-xs font-ptserif text-remetra-muted mt-2 mb-1">Enter to Add</Text>
          </View>
          <Chips
            items={customIngredients}
            itemName="Ingredients"
            placeholder="Add Ingredients..."
            chipClassName='bg-remetra-burgundy/80'
            chipTextClassName='text-white'
            removeIconColor='#ffffff'
            onAdd={(ing) => setCustomIngredients((prev) => [...prev, ing])}
            onRemove={(i) => setCustomIngredients((prev) => prev.filter((_, idx) => idx !== i))}
          />
        </View>
      )}

      {/* Servings + Timestamp */}
      {(selectedFood || isCustom) && (
        <>
          <Text className="text-sm font-ptserif text-remetra-warm-brown mt-4 mb-1.5">
            Servings
          </Text>
          <TextInput
            className="text-sm border border-remetra-border rounded-lg p-3 bg-remetra-surface text-remetra-espresso"
            value={servings}
            onChangeText={setServings}
            placeholder="e.g. '1 cup', '2 slices'"
          />

          <Text className="text-sm font-semibold font-ptserif text-remetra-espresso mt-4 mb-1.5">
            Time
          </Text>
          <LogDateTimePicker
            value={timestamp}
            onChange={setTimestamp}
            accentColor="#b8624fc0"
          />

          <Text className="text-sm font-semibold font-ptserif text-remetra-warm-brown mt-4 mb-1.5">
            Notes (optional)
          </Text>
          <TextInput
            className="text-sm border border-remetra-border rounded-lg p-3 mb-2 bg-remetra-surface text-remetra-espresso"
            placeholder="Any additional notes..."
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          <TouchableOpacity
            className="border bg-remetra-burgundy/80 border-remetra-burgundy rounded-full py-3.5 items-center mt-6"
            style={{ opacity: isValid && !saving ? 1 : 0.4 }}
            onPress={handleSubmit}
            disabled={!isValid || saving}
          >
            <Text className="text-lg font-ptserif text-white">{saving ? "Logging…" : "Log Food"}</Text>
          </TouchableOpacity>
          {submitError && (
            <Text className="text-sm font-figtree text-remetra-rose text-center mt-2">{submitError}</Text>
          )}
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
