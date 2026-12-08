import { Text, View } from 'react-native';
import { Droplet } from 'lucide-react-native';
import { ButtonRow, ErrorNote, SavedBanner } from './CardParts';
import { InsightBody, InsightTitle } from '../../weekly/InsightParts';
import { SmallButton } from '../../today/TodayParts';
import { colors } from '../../../theme/palette';
import { formatClockTime } from '../../../utils/time';
import type { ChatCard } from '../../../types/chat';

const MAX_INTENSITY = 10;

function IntensityBars({ value }: { value: number }) {
  return (
    <View className="flex-row gap-0.5">
      {Array.from({ length: MAX_INTENSITY }, (_, index) => (
        <View
          key={index}
          className={`h-2.5 w-1.5 rounded-sm ${index < value ? 'bg-remetra-plum' : 'bg-remetra-plum-wash'}`}
        />
      ))}
    </View>
  );
}

/**
 * Ask symptom entry. Figma has no frame for it, so it follows the Ask "Insight card" (node 7305:846) for layout and
 * the Today "Log entry row" for colour: symptoms are plum with a drop. Stays a draft until the user saves or edits it.
 */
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
    <View className="w-full gap-[12px] rounded-[24px] border-[0.5px] border-remetra-chip-line bg-white p-[20px]">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-[8px] rounded-full bg-remetra-plum-wash px-[12px] py-[4px]">
          <Droplet size={14} color={colors['remetra-plum']} strokeWidth={1.5} />
          <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.12px] text-remetra-plum">
            Symptom entry
          </Text>
        </View>
        {!saved && (
          <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">Not saved yet</Text>
        )}
      </View>

      <View className="gap-[4px]">
        <InsightTitle>{card.feeling}</InsightTitle>
        <InsightBody>{`${card.where} · started ${formatClockTime(card.startedAt)}`}</InsightBody>
      </View>

      <View
        accessible
        accessibilityLabel={`How strong: ${card.intensity} of ${MAX_INTENSITY}`}
        className="flex-row items-center justify-between"
      >
        <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">How strong</Text>
        <View className="flex-row items-center gap-[8px]">
          <IntensityBars value={card.intensity} />
          <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-plum">
            {`${card.intensity} of ${MAX_INTENSITY}`}
          </Text>
        </View>
      </View>

      {saved && <SavedBanner text="Saved to today’s log" />}
      {card.status === 'error' && <ErrorNote>Couldn’t save that entry. Please try again.</ErrorNote>}
      {!saved && (
        <ButtonRow>
          {/* Figma Button, Small: the size for actions inside cards. */}
          <SmallButton
            type="primary"
            label={saving ? 'Saving…' : 'Save to log'}
            onPress={onSave}
            disabled={saving}
            className="flex-1"
          />
          <SmallButton type="ghost" label="Edit" onPress={onEdit} disabled={saving} className="flex-1" />
        </ButtonRow>
      )}
    </View>
  );
}
