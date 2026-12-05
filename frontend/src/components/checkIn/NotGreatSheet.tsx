/**
 * Figma "Not great": opened when someone answers the lock-screen check-in with "Not great".
 * They can say what it feels like, where, how strong, and when it started, or skip the details.
 * The "not great" check-in itself is already saved by the time this shows.
 */
import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/expo';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Check, Clock } from 'lucide-react-native';
import { PillButton } from '../profile/ProfileKit';
import { useNotGreatSheetStore } from '../../store/notGreatSheetStore';
import { NOT_GREAT_FEELINGS, NOT_GREAT_PLACES, logNotGreat, suggestedStart } from '../../utils/logNotGreat';
import { IntensitySlider } from './IntensitySlider';

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      className={`flex-row items-center gap-2 rounded-full border-[0.5px] px-4 py-2 ${
        selected ? 'border-remetra-chip-line bg-remetra-line-subtle' : 'border-remetra-line-subtle bg-white'
      }`}
    >
      {selected ? <Check size={16} color="#3B2A24" /> : null}
      <Text
        className={`text-[14px] leading-5 text-remetra-text-primary ${selected ? 'font-figtree-semibold' : 'font-figtree'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">{children}</Text>;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

interface NotGreatFormProps {
  answeredAt: Date;
  onDone: () => void;
}

export function NotGreatForm({ answeredAt, onDone }: NotGreatFormProps) {
  const insets = useSafeAreaInsets();
  const [feelings, setFeelings] = useState<string[]>([]);
  const [place, setPlace] = useState<string | null>(null);
  const [intensity, setIntensity] = useState(4);
  const [startedAt, setStartedAt] = useState(() => suggestedStart(answeredAt));
  const [editingTime, setEditingTime] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleFeeling = (feeling: string) =>
    setFeelings((list) => (list.includes(feeling) ? list.filter((f) => f !== feeling) : [...list, feeling]));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await logNotGreat({ feelings, place, intensity, startedAt });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that. Try again.");
      setSaving(false);
    }
  };

  return (
    <View className="max-h-[94%] rounded-t-[32px] bg-white" style={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}>
      <View className="items-center pb-5 pt-3">
        <View className="h-[5px] w-10 rounded-full bg-remetra-line-subtle" />
      </View>
      <ScrollView contentContainerClassName="gap-5 px-6" showsVerticalScrollIndicator={false}>
        <View className="gap-2">
          <Text accessibilityRole="header" className="font-prata text-[24px] leading-[34px] text-remetra-text-primary">
            Sorry it’s a rough one. What’s going on?
          </Text>
          <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            Add as much or as little as you like.
          </Text>
        </View>

        <View className="gap-3">
          <SectionLabel>What does it feel like?</SectionLabel>
          <View className="flex-row flex-wrap gap-2">
            {NOT_GREAT_FEELINGS.map((feeling) => (
              <Chip
                key={feeling}
                label={feeling}
                selected={feelings.includes(feeling)}
                onPress={() => toggleFeeling(feeling)}
              />
            ))}
          </View>
        </View>

        <View className="gap-3">
          <SectionLabel>Where?</SectionLabel>
          <View className="flex-row flex-wrap gap-2">
            {NOT_GREAT_PLACES.map((option) => (
              <Chip
                key={option}
                label={option}
                selected={place === option}
                onPress={() => setPlace(place === option ? null : option)}
              />
            ))}
          </View>
        </View>

        <IntensitySlider value={intensity} onChange={setIntensity} />

        <View className="gap-2">
          <View className="flex-row items-center gap-2.5 rounded-2xl bg-remetra-line-subtle px-4 py-3.5">
            <Clock size={18} color="#3B2A24" strokeWidth={1.5} />
            <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-primary">
              Started around {formatTime(startedAt)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit when it started"
              onPress={() => setEditingTime((open) => !open)}
              hitSlop={8}
            >
              <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">
                {editingTime && Platform.OS !== 'android' ? 'Done' : 'Edit'}
              </Text>
            </Pressable>
          </View>
          {editingTime ? (
            <DateTimePicker
              value={startedAt}
              mode="time"
              display={Platform.OS === 'android' ? 'default' : 'spinner'}
              maximumDate={new Date()}
              textColor="#3B2A24"
              onChange={(event, selected) => {
                if (Platform.OS === 'android') setEditingTime(false);
                if (event.type !== 'dismissed' && selected) setStartedAt(selected);
              }}
            />
          ) : null}
        </View>

        {error ? <Text className="font-figtree text-[14px] leading-5 text-remetra-rose">{error}</Text> : null}

        <View className="gap-3">
          <PillButton label="Save" onPress={save} loading={saving} disabled={feelings.length === 0} />
          <PillButton label="Just log “not great” for now" variant="text" onPress={onDone} />
        </View>
      </ScrollView>
    </View>
  );
}

/** Mount once at the app root, inside ClerkProvider. Shows when the store has a request. */
export function NotGreatSheet() {
  const { isSignedIn } = useAuth();
  const request = useNotGreatSheetStore((s) => s.request);
  const close = useNotGreatSheetStore((s) => s.close);

  // Waits until sign-in if the app opened to the login screen; the request stays in the store
  if (!isSignedIn) return null;

  return (
    <Modal visible={request !== null} transparent animationType="slide" onRequestClose={close}>
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={close}
          className="absolute inset-0 bg-black/40"
        />
        {request ? <NotGreatForm key={request.answeredAt.getTime()} answeredAt={request.answeredAt} onDone={close} /> : null}
      </View>
    </Modal>
  );
}
