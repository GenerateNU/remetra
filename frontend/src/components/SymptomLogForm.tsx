import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { Check, ChevronDown, ChevronUp, Mic, ScanBarcode, type LucideIcon } from 'lucide-react-native';

import type { SymptomLogEntry } from '../types/logs';
import type { SymptomTimelineEntry } from '../types/timeline';
import { useBankStore } from '../store/bankStore';
import { useAuthStore } from '../store/useAuthStore';
import { useUIStore } from '../store/uiStore';
import { symptomLogService } from '../api/symptom_log_service';
import { sensationOptions, locationOptions } from '../types/symptomOptions';
import { TimeRow } from './LogTimeRow';

// Shown before "More". These must stay values from symptomOptions: the backend routes symptoms
// (GI / skin / head, red-flag and allergy checks) by exact match on them.
const COMMON_SENSATIONS = ['Cramping', 'Bloating', 'Pain', 'Aching', 'Fatigue', 'Itching', 'Burning'];
const COMMON_LOCATIONS = ['Abdomen', 'Head', 'Skin', 'Joints (Multiple)', 'Whole Body'];

const norm = (s: string) => s.trim().toLowerCase();

export interface SymptomPrefill {
  feeling: string;
  location: string;
  intensity: number;
  timestamp: Date;
}

interface SymptomLogFormProps {
  onSubmit: (entry: SymptomLogEntry) => void;
  onCancel: () => void;
  initialTimestamp?: Date;
  /** Opens the form already filled in, the way a chat symptom draft does. */
  prefill?: SymptomPrefill;
  /** An existing log to edit. Its feeling and place are locked: the backend can't change a log's symptom. */
  editing?: SymptomTimelineEntry | null;
}

export const SymptomLogForm: React.FC<SymptomLogFormProps> = ({
  onSubmit,
  onCancel,
  initialTimestamp,
  prefill,
  editing,
}) => {
  const username = useAuthStore((s) => s.user.name) ?? '';
  const { symptoms, addSymptom } = useBankStore();

  const [sensation, setSensation] = useState<string | null>(editing?.sensation ?? prefill?.feeling ?? null);
  const [location, setLocation] = useState<string | null>(editing?.location ?? prefill?.location ?? null);
  const [intensity, setIntensity] = useState(editing?.intensity ?? prefill?.intensity ?? 5);
  const [timestamp, setTimestamp] = useState(
    () => editing?.timestamp ?? prefill?.timestamp ?? initialTimestamp ?? new Date()
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The form can stay mounted between opens (e.g. when the modal opens straight to symptom)
  const [prevInitialTimestamp, setPrevInitialTimestamp] = useState(initialTimestamp);
  if (initialTimestamp !== prevInitialTimestamp) {
    setPrevInitialTimestamp(initialTimestamp);
    if (initialTimestamp && !editing && !prefill) setTimestamp(initialTimestamp);
  }

  // Safety message from the backend for red-flag / allergy-like symptoms; blocks until the user taps OK
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [pendingEntry, setPendingEntry] = useState<SymptomLogEntry | null>(null);

  const canSave = sensation !== null && location !== null && !saving;

  const handleSubmit = async () => {
    if (!sensation || !location) return;
    setSaving(true);
    setError(null);

    // Reuse a symptom already logged with the same sensation + location instead of creating a duplicate.
    const existing = symptoms.find((s) => norm(s.sensation) === norm(sensation) && norm(s.location) === norm(location));
    const derivedName = `${sensation} — ${location}`;
    const symptomId = existing?.id ?? (await addSymptom(derivedName, location, sensation));
    if (!symptomId) {
      setError("Couldn't save this symptom. Try again.");
      setSaving(false);
      return;
    }

    let safety: string | null = null;
    let logId: string;
    try {
      const created = await symptomLogService.createSymptomLog({
        symptom_id: symptomId,
        intensity,
        timestamp: timestamp.toISOString(),
        username,
      });
      safety = created.safety_message;
      logId = created.id;
      useUIStore.getState().notifyLogCreated();
    } catch (err) {
      console.error('Failed to create symptom log entry:', err);
      setError("Couldn't log this. Try again.");
      setSaving(false);
      return;
    }

    const entry: SymptomLogEntry = {
      type: 'symptom',
      symptomId,
      name: existing?.name ?? derivedName,
      location,
      sensation,
      intensity,
      timestamp,
      durationMinutes: null,
      logId,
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

  const handleSaveChanges = async () => {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      // Only intensity and time change here; the backend leaves duration and notes as they were.
      await symptomLogService.updateSymptomLog(editing.id, { intensity, timestamp: timestamp.toISOString() });
      useUIStore.getState().notifyLogCreated();
      onCancel();
    } catch (err) {
      console.error('Failed to update symptom log:', err);
      setError("Couldn't save your changes. Try again.");
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editing) return;
    Alert.alert('Delete this symptom?', "This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          setError(null);
          try {
            await symptomLogService.deleteSymptomLog(editing.id);
            useUIStore.getState().notifyLogCreated();
            onCancel();
          } catch (err) {
            console.error('Failed to delete symptom log:', err);
            setError("Couldn't delete this symptom. Try again.");
            setSaving(false);
          }
        },
      },
    ]);
  };

  return (
    <View className="pb-2 pt-3">
      <Text accessibilityRole="header" className="font-prata text-[28px] leading-[36px] text-remetra-text-primary">
        {editing ? 'Edit symptom' : 'Add a symptom'}
      </Text>
      {!editing && (
        <>
          <Text className="mt-1 font-figtree text-[14px] text-remetra-text-secondary">
            Log anything you noticed, even if it was mild.
          </Text>
          <View className="mt-4 flex-row gap-3">
            {/* Not wired up yet: no voice on the frontend, and nothing to scan for a symptom. */}
            <ActionTile Icon={Mic} label="Say it" />
            <ActionTile Icon={ScanBarcode} label="Scan" />
          </View>
        </>
      )}

      <FieldLabel className="mt-6">What does it feel like?</FieldLabel>
      <ChipGroup
        options={sensationOptions}
        common={COMMON_SENSATIONS}
        value={sensation}
        onChange={setSensation}
        locked={Boolean(editing)}
      />

      <FieldLabel className="mt-5">Where?</FieldLabel>
      <ChipGroup
        options={locationOptions}
        common={COMMON_LOCATIONS}
        value={location}
        onChange={setLocation}
        locked={Boolean(editing)}
      />
      {editing && (
        <Text className="mt-2 font-figtree text-[13px] text-remetra-text-tertiary">
          To change what or where, delete this and log a new symptom.
        </Text>
      )}

      <View className="mt-6 flex-row items-center justify-between">
        <FieldLabel>How strong was it?</FieldLabel>
        <View className="min-w-[32px] items-center rounded-full bg-remetra-line-subtle px-2.5 py-1">
          <Text className="font-figtree-semibold text-[14px] text-remetra-text-primary">{intensity}</Text>
        </View>
      </View>
      <Slider
        accessibilityLabel="How strong was it"
        minimumValue={1}
        maximumValue={10}
        step={1}
        value={intensity}
        onValueChange={(value) => setIntensity(Math.round(value))}
        minimumTrackTintColor="#2a1f1a" // remetra-emergency (the near-black used for buttons)
        maximumTrackTintColor="#f4f0ec" // remetra-line-subtle
        // iOS draws a white thumb with a shadow; Android's flat thumb would vanish on white.
        thumbTintColor={Platform.OS === 'ios' ? '#ffffff' : '#2a1f1a'}
        style={{ marginTop: 6, height: 40 }}
      />
      <View className="flex-row justify-between">
        <Text className="font-figtree text-[13px] text-remetra-text-tertiary">Mild</Text>
        <Text className="font-figtree text-[13px] text-remetra-text-tertiary">Strong</Text>
      </View>

      <View className="mt-5">
        <TimeRow value={timestamp} onChange={setTimestamp} lead="Started around" />
      </View>

      {error && <Text className="mt-4 text-center font-figtree text-[14px] text-remetra-ember">{error}</Text>}

      <Pressable
        onPress={editing ? handleSaveChanges : handleSubmit}
        disabled={!canSave}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
        className="mt-6 items-center rounded-full bg-remetra-emergency py-4"
        style={{ opacity: canSave ? 1 : 0.4 }}
      >
        <Text className="font-figtree-semibold text-[17px] text-white">
          {saving ? 'Saving…' : editing ? 'Save changes' : 'Save symptom'}
        </Text>
      </Pressable>
      {editing ? (
        <Pressable onPress={handleDelete} disabled={saving} accessibilityRole="button" className="mt-2 items-center py-3">
          <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">Delete symptom</Text>
        </Pressable>
      ) : (
        <Pressable onPress={onCancel} accessibilityRole="button" className="mt-2 items-center py-3">
          <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">Cancel</Text>
        </Pressable>
      )}

      <Modal visible={safetyMessage !== null} transparent animationType="fade">
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full rounded-3xl bg-white p-6">
            <Text className="font-figtree text-[16px] leading-6 text-remetra-text-primary">{safetyMessage}</Text>
            <Pressable
              onPress={handleSafetyAcknowledged}
              accessibilityRole="button"
              className="mt-5 items-center rounded-full bg-remetra-emergency py-3.5"
            >
              <Text className="font-figtree-semibold text-[16px] text-white">OK</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

function FieldLabel({ children, className = '' }: { children: string; className?: string }) {
  return (
    <Text className={`font-figtree-semibold text-[15px] text-remetra-text-primary ${className}`}>{children}</Text>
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

/**
 * Single-select chips: common options first; More/Less toggles the full list. Tap the selected chip to clear it.
 * Locked: shows only the chosen chip, not tappable (edit mode).
 */
function ChipGroup({
  options,
  common,
  value,
  onChange,
  locked = false,
}: {
  options: string[];
  common: string[];
  value: string | null;
  onChange: (value: string | null) => void;
  locked?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  if (locked) {
    return (
      <View className="mt-3 flex-row flex-wrap gap-2.5">
        {value ? <Chip label={value} selected onPress={() => {}} disabled /> : null}
      </View>
    );
  }

  const preview = common.filter((option) => options.includes(option));
  // Keep the selected option visible when collapsed, even if it isn't a common one.
  const shown = expanded ? options : value && !preview.includes(value) ? [...preview, value] : preview;

  return (
    <View className="mt-3 flex-row flex-wrap items-center gap-2.5" accessibilityRole="radiogroup">
      {shown.map((option) => (
        <Chip
          key={option}
          label={option}
          selected={option === value}
          onPress={() => onChange(option === value ? null : option)}
        />
      ))}
      <MoreToggle expanded={expanded} onPress={() => setExpanded((v) => !v)} />
    </View>
  );
}

function MoreToggle({ expanded, onPress }: { expanded: boolean; onPress: () => void }) {
  const Icon = expanded ? ChevronUp : ChevronDown;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={expanded ? 'Less' : 'More'}
      accessibilityState={{ expanded }}
      hitSlop={8}
      className="flex-row items-center gap-1 px-2 py-2"
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Text className="font-figtree-semibold text-[14px] text-remetra-text-secondary">{expanded ? 'Less' : 'More'}</Text>
      <Icon size={16} color="#6e5a50" /* remetra-text-secondary */ strokeWidth={1.75} />
    </Pressable>
  );
}

function Chip({
  label,
  selected,
  onPress,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      className={`flex-row items-center gap-2 rounded-full border px-4 py-2 ${
        selected ? 'border-remetra-text-tertiary/40 bg-remetra-line-subtle' : 'border-remetra-chip-line bg-white'
      }`}
      style={({ pressed }) => ({ opacity: disabled ? 0.7 : pressed ? 0.7 : 1 })}
    >
      {selected && <Check size={14} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.75} />}
      <Text className="font-figtree text-[14px] text-remetra-text-primary">{label}</Text>
    </Pressable>
  );
}