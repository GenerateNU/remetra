import { Text, View } from 'react-native';
import { ButtonRow, CardShell, ErrorNote, Eyebrow, FieldRow, FieldValue, SavedBanner } from './CardParts';
import { PillButton } from '../PillButton';
import { formatClockTime } from '../../../utils/time';
import type { ChatCard } from '../../../types/chat';

const MAX_INTENSITY = 10;

function IntensityBars({ value }: { value: number }) {
  return (
    <View className="flex-row gap-0.5">
      {Array.from({ length: MAX_INTENSITY }, (_, index) => (
        <View
          key={index}
          className={`h-2.5 w-1.5 rounded-sm ${index < value ? 'bg-remetra-primary' : 'bg-remetra-intensity-off'}`}
        />
      ))}
    </View>
  );
}

/** Figma "Ask / Symptom entry". Stays a draft until the user saves or edits it. */
export function SymptomEntryCard({
  card,
  onSave,
  onEdit,
}: {
  card: Extract<ChatCard, { type: 'symptom_entry' }>;
  onSave: () => void;
  onEdit: () => void;
}) {
  const saving = card.status === 'saving';
  const saved = card.status === 'saved';
  return (
    <CardShell strongBorder>
      <View className="flex-row items-center justify-between">
        <Eyebrow>Symptom entry</Eyebrow>
        {!saved && (
          <View className="rounded-full bg-remetra-line-subtle px-2.5 py-1">
            <Text className="font-figtree-semibold text-[12px] text-remetra-text-secondary">Not saved yet</Text>
          </View>
        )}
      </View>
      <FieldRow first label="Feeling">
        <FieldValue>{card.feeling}</FieldValue>
      </FieldRow>
      <FieldRow first={false} label="Where">
        <FieldValue>{card.where}</FieldValue>
      </FieldRow>
      <View
        accessible
        accessibilityLabel={`How strong: ${card.intensity} of ${MAX_INTENSITY}`}
        className="flex-row items-center border-t border-remetra-line-subtle pt-[7px]"
      >
        <Text className="font-figtree text-[13px] text-remetra-text-tertiary">How strong</Text>
        <IntensityBars value={card.intensity} />
        <FieldValue>{`${card.intensity} of ${MAX_INTENSITY}`}</FieldValue>
      </View>
      <FieldRow first={false} label="Started">
        <FieldValue>{formatClockTime(card.startedAt)}</FieldValue>
      </FieldRow>
      {saved && <SavedBanner text="Saved to today’s log" />}
      {card.status === 'error' && <ErrorNote>Couldn’t save that entry. Please try again.</ErrorNote>}
      {!saved && (
        <ButtonRow>
          <PillButton label={saving ? 'Saving…' : 'Save to log'} onPress={onSave} disabled={saving} fill />
          <PillButton label="Edit" onPress={onEdit} variant="ghost" disabled={saving} fill />
        </ButtonRow>
      )}
    </CardShell>
  );
}
