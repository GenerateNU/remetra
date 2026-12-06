import { SymptomLogEntry, SymptomItem } from "../types/logs";
import { useBankStore } from "../store/bankStore";
import { symptomLogService } from "../api/symptom_log_service";
import { useAuthStore } from "../store/useAuthStore";
import { useState } from "react";
import { View, Text, TouchableOpacity, TextInput, Modal } from "react-native";
import { ArrowLeft } from "lucide-react-native";
import { LogDateTimePicker } from "./LogDateTimePicker";
import { sensationOptions, locationOptions } from "../types/symptomOptions";
import { useUIStore } from "../store/uiStore";
import { ComboBox } from "./ComboBox";

export interface SymptomPrefill {
  feeling: string;
  location: string;
  intensity: number;
  timestamp: Date;
}

interface SymptomLogFormProps {
  onSubmit: (entry: SymptomLogEntry) => void;
  onBack: () => void;
  initialTimestamp?: Date;
  prefill?: SymptomPrefill;
}

export const SymptomLogForm: React.FC<SymptomLogFormProps> = ({ onSubmit, onBack, initialTimestamp, prefill }) => {
  const username = useAuthStore((s) => s.user.name) ?? "";
  const { symptoms, addSymptom } = useBankStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSymptom, setSelectedSymptom] = useState<SymptomItem | null>(null);
  const [isCustom, setIsCustom] = useState(Boolean(prefill));

  const [customLocation, setCustomLocation] = useState(prefill?.location ?? "");
  const [customSensation, setCustomSensation] = useState(prefill?.feeling ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [intensity, setIntensity] = useState(prefill?.intensity ?? 5);
  const [timestamp, setTimestamp] = useState(() => prefill?.timestamp ?? initialTimestamp ?? new Date());

  const prefillKey = prefill
    ? `${prefill.feeling}|${prefill.location}|${prefill.intensity}|${prefill.timestamp.toISOString()}`
    : "";
  const [seenPrefill, setSeenPrefill] = useState(prefillKey);
  if (prefill && prefillKey !== seenPrefill) {
    setSeenPrefill(prefillKey);
    setIsCustom(true);
    setCustomSensation(prefill.feeling);
    setCustomLocation(prefill.location);
    setIntensity(prefill.intensity);
    setTimestamp(prefill.timestamp);
  }

  // The form can stay mounted between opens (e.g. when the modal opens straight to symptom)
  const [prevInitialTimestamp, setPrevInitialTimestamp] = useState(initialTimestamp);
  if (initialTimestamp !== prevInitialTimestamp) {
    setPrevInitialTimestamp(initialTimestamp);
    if (initialTimestamp) setTimestamp(initialTimestamp);
  }
  const [showDuration, setShowDuration] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState("");
  const [notes, setNotes] = useState("");

  // Safety message from the backend for red-flag / allergy-like symptoms; blocks until the user taps OK
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [pendingEntry, setPendingEntry] = useState<SymptomLogEntry | null>(null);

  const filtered = symptoms.filter((sy) =>
    sy.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSelectSymptom = (symptom: SymptomItem) => {
    setSelectedSymptom(symptom);
    setSearchQuery(symptom.name);
  };

  const clearError = () => setErrors({});

  const handleSubmit = async () => {
    if (isCustom) {
      const newErrors: Record<string, string> = {};
      if (!customLocation.trim()) newErrors.location = "Location is required.";
      if (!customSensation.trim()) newErrors.sensation = "Sensation is required.";
      if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        return;
      }
    }

    setErrors({});

    const derivedName = `${customSensation} — ${customLocation}`;
    const symptomId = isCustom
      ? await addSymptom(derivedName, customLocation, customSensation)
      : selectedSymptom?.id ?? null;

    if (!symptomId) {
      console.error("Could not resolve symptom ID for log entry");
      return;
    }

    let safety: string | null = null;
    try {
      const created = await symptomLogService.createSymptomLog({
        symptom_id: symptomId,
        intensity,
        timestamp: timestamp.toISOString(),
        duration: showDuration ? parseFloat(durationMinutes) || undefined : undefined,
        notes: notes.trim() || undefined,
        username,
      });
      safety = created.safety_message;
      useUIStore.getState().notifyLogCreated()
    } catch (error) {
      console.error("Failed to create symptom log entry:", error);
      return;
    }

    const entry: SymptomLogEntry = {
      type: "symptom",
      symptomId: symptomId,
      name: isCustom ? derivedName : selectedSymptom?.name ?? "",
      location: isCustom ? customLocation : selectedSymptom?.location ?? "",
      sensation: isCustom ? customSensation : selectedSymptom?.sensation ?? "",
      intensity,
      timestamp,
      durationMinutes: showDuration ? parseFloat(durationMinutes) || null : null,
    };
    if (safety) {
      setPendingEntry(entry);
      setSafetyMessage(safety);
      return;
    }
    onSubmit(entry);
  };

  const handleSafetyAcknowledged = () => {
    setSafetyMessage(null);
    if (pendingEntry) onSubmit(pendingEntry);
    setPendingEntry(null);
  };

  const isValid = isCustom
    ? customLocation.trim().length > 0 && customSensation.trim().length > 0
    : selectedSymptom !== null;

  return (
    <View className="pb-10">
      <TouchableOpacity
        onPress={() => {
          if (!selectedSymptom && !isCustom) {
            onBack()
          } else {
            setIsCustom(false); setSearchQuery(""); setSelectedSymptom(null);
            setCustomSensation(""); setCustomLocation("");
          }
        }}
        className="flex-row items-center gap-1.5 mb-4"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <ArrowLeft size={18} color="#5C2E14" strokeWidth={2} />
        <Text className="text-base font-ptserif text-remetra-espresso">Back</Text>
      </TouchableOpacity>

      <Text className="text-2xl font-bold font-ptserif mb-3 text-remetra-espresso">
        Log Symptom
      </Text>

      {/* Search / Select */}
      {!selectedSymptom && !isCustom && (
        <>
          <TextInput
            className="border border-remetra-border rounded-lg p-3 mb-2 bg-remetra-surface"
            placeholder="Search symptoms..."
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          <TouchableOpacity
            className="rounded-lg p-3.5 bg-remetra-burgundy mb-2 opacity-80"
            onPress={() => setIsCustom(true)}
            activeOpacity={0.6}
          >
            <Text className="font-medium text-base font-ptserif text-white">+ New Symptom</Text>
          </TouchableOpacity>
          <View className="gap-2 mb-3">
            {filtered.map((sy) => (
              <TouchableOpacity
                key={sy.id}
                className="border border-remetra-mauve/40 rounded-lg p-3.5 bg-remetra-surface/30"
                onPress={() => handleSelectSymptom(sy)}
              >
                <Text className="text-base font-medium text-remetra-espresso">{sy.sensation}</Text>
                <Text className="text-xs text-remetra-burgundy/80 mt-0.5">Location: {sy.location}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      {/* Selected symptom summary */}
      {selectedSymptom && !isCustom && (
        <View className="bg-remetra-surface-accent border border-remetra-espresso/80 rounded-xl p-3.5 mb-2">
          <View className="flex-row justify-between items-start">
            <View>
              <Text className="text-lg font-semibold text-remetra-espresso">{selectedSymptom.sensation}</Text>
              <Text className="text-xs text-remetra-warm-brown mt-0.5">Location: {selectedSymptom.location}</Text>
            </View>
          </View>
        </View>
      )}

      {/* New symptom inline form */}
      {isCustom && (
        <View>
          <View className="mb-2">
            <ComboBox
              options={sensationOptions}
              value={customSensation}
              placeholder="Select a sensation..."
              onSelect={(val) => { setCustomSensation(val); if (errors.sensation) clearError(); }}
            />
          </View>
          {errors.sensation && (
            <Text className="text-red-400 text-xs mb-2">{errors.sensation}</Text>
          )}
          <ComboBox
            options={locationOptions}
            value={customLocation}
            placeholder="Select a location..."
            onSelect={(val) => { setCustomLocation(val); if (errors.location) clearError(); }}
          />
          {errors.location && (
            <Text className="text-red-400 text-xs mb-2">{errors.location}</Text>
          )}
        </View>
      )}

      {/* Intensity + Timestamp + Duration */}
      {(selectedSymptom || isCustom) && (
        <>
          <Text className="text-sm font-semibold font-ptserif text-remetra-warm-brown mt-4 mb-1.5">
            Intensity: {intensity}/10
          </Text>
          <View className="flex-row justify-between gap-1 mb-2">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((val) => (
              <TouchableOpacity
                key={val}
                className={`w-7 h-7 rounded-2xl items-center justify-center ${
                  val <= intensity ? 'bg-remetra-accent' : 'bg-neutral-200'
                }`}
                onPress={() => setIntensity(val)}
              >
                <Text className={`text-xs font-semibold ${val <= intensity ? 'text-white' : 'text-neutral-500'}`}>
                  {val}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text className="text-sm font-ptserif text-remetra-espresso mb-1.5">
            Time
          </Text>
          <LogDateTimePicker
            value={timestamp}
            onChange={setTimestamp}
            accentColor="#b8624fc0" /* remetra-accent */
          />

          {!showDuration ? (
            <TouchableOpacity onPress={() => setShowDuration(true)}>
              <Text className="text-sm font-medium font-ptserif text-remetra-burgundy mt-2">
                + Add duration
              </Text>
            </TouchableOpacity>
          ) : (
            <View>
              <Text className="text-sm font-semibold font-ptserif text-remetra-warm-brown mt-4 mb-1.5">
                Duration (minutes)
              </Text>
              <TextInput
                className="border border-remetra-border rounded-lg p-3 mb-2 bg-remetra-surface text-remetra-espresso"
                keyboardType="numeric"
                value={durationMinutes}
                onChangeText={setDurationMinutes}
                placeholder="e.g., 30"
              />
            </View>
          )}

          <Text className="text-sm font-semibold font-ptserif text-remetra-warm-brown mt-2 mb-1.5">
            Notes (optional)
          </Text>
          <TextInput
            className="border border-remetra-border rounded-lg p-3 mb-2 bg-remetra-surface text-remetra-espresso"
            placeholder="Any additional notes..."
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          <TouchableOpacity
            className="border bg-remetra-burgundy/80 border-remetra-burgundy rounded-full py-3.5 items-center mt-6"
            style={{ opacity: isValid ? 1 : 0.4 }}
            onPress={handleSubmit}
            disabled={!isValid}
          >
            <Text className="text-lg font-ptserif text-white">Log Symptom</Text>
          </TouchableOpacity>
        </>
      )}

      {/* Blocking: only OK dismisses it (Android back is ignored) */}
      <Modal visible={safetyMessage !== null} transparent animationType="fade" onRequestClose={() => {}}>
        <View className="flex-1 bg-black/40 justify-center items-center" accessibilityViewIsModal>
          <View className="bg-remetra-surface-accent rounded-[20px] p-8 w-4/5">
            <Text className="text-base font-ptserif text-remetra-espresso leading-6" accessibilityLiveRegion="assertive">
              {safetyMessage}
            </Text>
            <TouchableOpacity
              onPress={handleSafetyAcknowledged}
              className="bg-remetra-espresso rounded-full py-3.5 items-center mt-6"
              accessibilityRole="button"
            >
              <Text className="text-base font-ptserif text-white">OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};
