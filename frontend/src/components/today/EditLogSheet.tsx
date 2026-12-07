import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Lock } from 'lucide-react-native';

import { ApiError } from '../../api/client';
import { foodLogService } from '../../api/food_log_service';
import { symptomLogService } from '../../api/symptom_log_service';
import { useUIStore } from '../../store/uiStore';
import type { TimelineEntry } from '../../types/timeline';
import { mealOfDay } from '../../utils/todayHub';
import { formatClockTime } from '../../utils/time';
import { KeyboardAvoider } from '../KeyboardAvoider';
import { servingsError } from '../LogSavedMeal';
import { TimeRow } from '../LogTimeRow';

export const LOCKED_NOTE = 'This is already part of your results, so it can’t be changed or deleted.';
export const EARLY_TIME_ERROR = 'Pick a later time. Your results already cover up to that point.';

/**
 * True once the nightly model has read a log at this time. Changing it then wouldn't change the user's results,
 * so it's read-only. The backend enforces the same rule; lockedBefore is the day logs' locked_before.
 */
export function isLocked(timestamp: Date, lockedBefore: string | null | undefined): boolean {
  return Boolean(lockedBefore) && timestamp.getTime() <= new Date(lockedBefore!).getTime();
}

/** "2 serving(s)" → "2"; anything else is shown as is, so the servings check can flag it. */
export function servingsFrom(quantity: string | null): string {
  return quantity?.replace(/\s*serving\(s\)\s*$/i, '').trim() || '1';
}

interface Props {
  /** The log being looked at; null hides the sheet. */
  entry: TimelineEntry | null;
  lockedBefore: string | null | undefined;
  onClose: () => void;
}

/** Tap a log in Today so far: edit or delete it, or just see it once it's part of the user's results. */
export function EditLogSheet({ entry, lockedBefore, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const notifyLogCreated = useUIStore((s) => s.notifyLogCreated);

  const savedServings = entry?.type === 'food' ? servingsFrom(entry.quantity) : '1';
  const [servings, setServings] = useState(savedServings);
  const [intensity, setIntensity] = useState(entry?.type === 'symptom' ? entry.intensity : 5);
  const [timestamp, setTimestamp] = useState(entry?.timestamp ?? new Date());
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!entry) return null;

  const isFood = entry.type === 'food';
  const locked = isLocked(entry.timestamp, lockedBefore);
  // Only checked once changed: older logs can have a quantity like "1 cup", and that shouldn't block editing notes
  const servingsChanged = servings.trim() !== savedServings;
  const servingsProblem = isFood && servingsChanged ? servingsError(servings) : null;
  const timeProblem = isLocked(timestamp, lockedBefore) ? EARLY_TIME_ERROR : null;
  const canSave = !saving && !servingsProblem && !timeProblem;
  const subtitle = isFood ? mealOfDay(entry.timestamp) : [entry.location, entry.sensation].filter(Boolean).join(' · ');

  const fail = (fallback: string) => (err: unknown) => {
    console.error(fallback, err);
    if (err instanceof ApiError && err.status === 409) {
      // The log was locked since Today loaded (the nightly run read it). The backend says why in words the user
      // can act on, and refreshing Today picks up the new lock so the sheet shows it as read-only next time.
      setError(err.message || LOCKED_NOTE);
      notifyLogCreated();
    } else {
      // Anything else could be a raw server message, so keep it in the log and show something friendly
      setError(fallback);
    }
    setSaving(false);
  };

  const done = () => {
    notifyLogCreated();
    onClose();
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const changes = { timestamp: timestamp.toISOString(), notes: notes.trim() || null };
    try {
      if (isFood) {
        await foodLogService.updateFoodLog(
          entry.id,
          // Left as stored unless changed, so an older quantity like "1 cup" isn't rewritten
          servingsChanged ? { ...changes, quantity: `${Number(servings.trim())} serving(s)` } : changes
        );
      } else {
        await symptomLogService.updateSymptomLog(entry.id, { ...changes, intensity });
      }
      done();
    } catch (err) {
      fail("Couldn't save your changes. Try again.")(err);
    }
  };

  const remove = async () => {
    setSaving(true);
    setError(null);
    try {
      if (isFood) await foodLogService.deleteFoodLog(entry.id);
      else await symptomLogService.deleteSymptomLog(entry.id);
      done();
    } catch (err) {
      fail("Couldn't delete this log. Try again.")(err);
    }
  };

  const confirmDelete = () =>
    Alert.alert(
      isFood ? 'Delete this meal?' : 'Delete this symptom?',
      isFood ? "This removes this log. Your saved meal isn't changed." : 'This removes this log.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: remove },
      ]
    );

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoider>
        <View className="flex-1 justify-end">
          <Pressable
            className="absolute inset-0 bg-black/40"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <View className="max-h-[90%] w-full rounded-t-3xl bg-white" style={{ paddingBottom: insets.bottom + 12 }}>
            <View className="mb-2 mt-2.5 h-1 w-10 self-center rounded-full bg-remetra-line-subtle" />

            <ScrollView className="px-6" keyboardShouldPersistTaps="handled">
              <Text accessibilityRole="header" className="mt-3 font-prata text-[32px] leading-[40px] text-remetra-text-primary">
                {locked ? entry.name : `Edit ${entry.name}`}
              </Text>
              {!!subtitle && (
                <Text className="mt-1 font-figtree text-[14px] leading-5 text-remetra-text-secondary">{subtitle}</Text>
              )}

              {locked ? (
                <>
                  <View className="mt-5 flex-row items-start gap-3 rounded-2xl bg-remetra-line-subtle p-4">
                    <Lock size={18} color="#3b2a24" /* remetra-text-primary */ strokeWidth={1.5} />
                    <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-primary">{LOCKED_NOTE}</Text>
                  </View>
                  <View className="mt-4 gap-3">
                    {isFood ? (
                      <Detail label="Servings" value={servingsFrom(entry.quantity)} />
                    ) : (
                      <Detail label="Intensity" value={`${entry.intensity} of 10`} />
                    )}
                    <Detail label="Time" value={formatClockTime(entry.timestamp)} />
                    {!!entry.notes && <Detail label="Notes" value={entry.notes} />}
                  </View>
                  <Pressable
                    onPress={onClose}
                    accessibilityRole="button"
                    className="mb-2 mt-6 items-center rounded-full bg-remetra-emergency py-4"
                  >
                    <Text className="font-figtree-semibold text-[17px] text-white">Close</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  {isFood ? (
                    <>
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
                      {servingsProblem && <FieldError>{servingsProblem}</FieldError>}
                    </>
                  ) : (
                    <>
                      <View className="mt-6 flex-row items-center justify-between">
                        <SectionTitle>How strong was it?</SectionTitle>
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
                        minimumTrackTintColor="#2a1f1a" // remetra-emergency
                        maximumTrackTintColor="#f4f0ec" // remetra-line-subtle
                        thumbTintColor={Platform.OS === 'ios' ? '#ffffff' : '#2a1f1a'}
                        style={{ marginTop: 6, height: 40 }}
                      />
                    </>
                  )}

                  <View className="mt-6">
                    <TimeRow value={timestamp} onChange={setTimestamp} />
                  </View>
                  {timeProblem && <FieldError>{timeProblem}</FieldError>}

                  <SectionTitle className="mt-6">Notes</SectionTitle>
                  <TextInput
                    value={notes}
                    onChangeText={setNotes}
                    multiline
                    placeholder="Anything else (optional)"
                    placeholderTextColor="#7a7068" // remetra-text-tertiary
                    accessibilityLabel="Notes"
                    className="mt-3 min-h-[88px] rounded-2xl border border-remetra-line-subtle bg-white px-4 py-3 font-figtree text-[16px] text-remetra-text-primary"
                    style={{ textAlignVertical: 'top' }}
                  />

                  {error && <Text className="mt-4 text-center font-figtree text-[14px] text-remetra-ember">{error}</Text>}

                  <Pressable
                    onPress={save}
                    disabled={!canSave}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canSave }}
                    className="mt-6 items-center rounded-full bg-remetra-emergency py-4"
                    style={{ opacity: canSave ? 1 : 0.4 }}
                  >
                    <Text className="font-figtree-semibold text-[17px] text-white">{saving ? 'Saving…' : 'Save changes'}</Text>
                  </Pressable>
                  <Pressable
                    onPress={confirmDelete}
                    disabled={saving}
                    accessibilityRole="button"
                    className="mt-2 items-center py-3"
                  >
                    <Text className="font-figtree-semibold text-[16px] text-remetra-ember">Delete this log</Text>
                  </Pressable>
                  <Pressable onPress={onClose} accessibilityRole="button" className="mb-2 items-center py-3">
                    <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">Cancel</Text>
                  </Pressable>
                </>
              )}
            </ScrollView>
          </View>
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

function FieldError({ children }: { children: string }) {
  return (
    <Text accessibilityRole="alert" className="mt-2 font-figtree text-[14px] text-remetra-ember">
      {children}
    </Text>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-4">
      <Text className="font-figtree text-[15px] text-remetra-text-secondary">{label}</Text>
      <Text className="flex-1 text-right font-figtree-semibold text-[15px] text-remetra-text-primary">{value}</Text>
    </View>
  );
}
