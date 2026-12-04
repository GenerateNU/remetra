/**
 * Figma "Logging / Symptom, edit": change what a logged symptom felt like, where, how strong and when.
 *
 * The backend can't move a log to a different symptom (PUT /symptom-logs/{id} only takes intensity,
 * time, duration and notes). So when the feeling or place changes, Save logs it again under the new
 * symptom, keeping duration and notes, and then deletes the old log.
 */
import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { symptomLogService } from '../api/symptom_log_service';
import { useAuthStore } from '../store/useAuthStore';
import { useBankStore } from '../store/bankStore';
import { useUIStore } from '../store/uiStore';
import { SymptomTimelineEntry } from '../types/timeline';
import {
  chipFor,
  labelsFromName,
  LOCATION_CHIPS,
  SENSATION_CHIPS,
  SymptomChip,
  symptomName,
} from '../types/symptomChips';
import { BottomSheet, FieldLabel, SheetButton, SheetHeading, SolidChip, TimeRow } from './sheet/SheetKit';
import { IntensitySlider } from './sheet/IntensitySlider';

export type SymptomEditResult =
  | { kind: 'updated'; patch: Pick<SymptomTimelineEntry, 'intensity' | 'timestamp'> }
  | { kind: 'replaced' }
  | { kind: 'deleted' };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The design's chips, plus the saved one if it isn't among them */
function withSaved(chips: SymptomChip[], saved: SymptomChip): SymptomChip[] {
  return chips.includes(saved) ? chips : [saved, ...chips];
}

export function EditSymptomSheet({
  entry,
  visible,
  onClose,
  onDone,
}: {
  entry: SymptomTimelineEntry;
  visible: boolean;
  onClose: () => void;
  onDone: (result: SymptomEditResult) => void;
}) {
  const names = labelsFromName(entry.name);
  const [savedSensation] = useState(() => chipFor(SENSATION_CHIPS, entry.sensation, names.sensation));
  const [savedLocation] = useState(() => chipFor(LOCATION_CHIPS, entry.location, names.location));
  const [sensation, setSensation] = useState(savedSensation);
  const [location, setLocation] = useState(savedLocation);
  const [intensity, setIntensity] = useState(entry.intensity);
  const [timestamp, setTimestamp] = useState(entry.timestamp);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState('');

  const symptomChanged = sensation !== savedSensation || location !== savedLocation;

  const save = async () => {
    setBusy('save');
    setError('');
    try {
      if (!symptomChanged) {
        await symptomLogService.updateSymptomLog(entry.id, { intensity, timestamp: timestamp.toISOString() });
        onDone({ kind: 'updated', patch: { intensity, timestamp } });
        return;
      }

      const name = symptomName(sensation, location);
      const bank = useBankStore.getState();
      const existing = bank.symptoms.find(
        (s) => same(s.name, name) && same(s.sensation, sensation.value) && same(s.location, location.value)
      );
      const symptomId = existing?.id ?? (await bank.addSymptom(name, location.value, sensation.value));
      if (!symptomId) throw new Error('symptom');

      // New log first, so a failure part-way never loses the original
      await symptomLogService.createSymptomLog({
        symptom_id: symptomId,
        intensity,
        timestamp: timestamp.toISOString(),
        duration: entry.duration ?? undefined,
        notes: entry.notes ?? undefined,
        username: useAuthStore.getState().user.name ?? '',
      });
      await symptomLogService.deleteSymptomLog(entry.id);
      useUIStore.getState().notifyLogCreated();
      onDone({ kind: 'replaced' });
    } catch {
      setError('Couldn’t save your changes. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = () => {
    Alert.alert('Delete this symptom?', 'This removes it from your log.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          setError('');
          try {
            await symptomLogService.deleteSymptomLog(entry.id);
            useUIStore.getState().notifyLogCreated();
            onDone({ kind: 'deleted' });
          } catch {
            setError('Couldn’t delete this symptom. Please try again.');
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <ScrollView contentContainerClassName="gap-3.5" showsVerticalScrollIndicator={false}>
        <SheetHeading title="Edit symptom" subtitle="Change anything that isn’t right." size="small" />

        <View className="gap-3">
          <FieldLabel>What does it feel like?</FieldLabel>
          <View className="flex-row flex-wrap gap-2">
            {withSaved(SENSATION_CHIPS, savedSensation).map((chip) => (
              <SolidChip
                key={chip.label}
                label={chip.label}
                selected={chip === sensation}
                onPress={() => setSensation(chip)}
              />
            ))}
          </View>
        </View>

        <View className="gap-3">
          <FieldLabel>Where?</FieldLabel>
          <View className="flex-row flex-wrap gap-2">
            {withSaved(LOCATION_CHIPS, savedLocation).map((chip) => (
              <SolidChip
                key={chip.label}
                label={chip.label}
                selected={chip === location}
                onPress={() => setLocation(chip)}
              />
            ))}
          </View>
        </View>

        <IntensitySlider value={intensity} onChange={setIntensity} />

        <TimeRow prefix="Started around" value={timestamp} onChange={setTimestamp} />

        {error ? <Text className="font-figtree text-[14px] leading-5 text-remetra-rose">{error}</Text> : null}

        <View className="gap-3">
          <SheetButton label="Save changes" onPress={save} loading={busy === 'save'} disabled={busy !== null} />
          <SheetButton label="Delete symptom" variant="text" onPress={confirmDelete} loading={busy === 'delete'} disabled={busy !== null} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
