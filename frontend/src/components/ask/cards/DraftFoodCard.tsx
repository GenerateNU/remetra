import { Text, View } from 'react-native';
import { Utensils } from 'lucide-react-native';
import { ButtonRow, ErrorNote, SavedBanner } from './CardParts';
import { InsightBody, InsightTitle } from '../../weekly/InsightParts';
import { SmallButton } from '../../today/TodayParts';
import { colors } from '../../../theme/palette';
import { formatClockTime } from '../../../utils/time';
import type { ChatCard } from '../../../types/chat';

/**
 * Ask food entry. Matches SymptomEntryCard so both log cards look the same, with the Today "Log entry row" colour for
 * food: oat with a fork and knife. Stays a draft until the user saves or edits it, then shows the saved banner.
 */
export function DraftFoodCard({
  card,
  onSave,
  onEdit,
}: {
  card: Extract<ChatCard, { type: 'draft_food' }>;
  onSave: () => void;
  onEdit: () => void;
}) {
  const saving = card.status === 'saving';
  const saved = card.status === 'saved';
  const ingredients = card.ingredients?.join(', ');
  return (
    <View className="w-full gap-[12px] rounded-[24px] border-[0.5px] border-remetra-chip-line bg-white p-[20px]">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-[8px] rounded-full bg-remetra-oat px-[12px] py-[4px]">
          <Utensils size={14} color={colors['remetra-text-primary']} strokeWidth={1.5} />
          <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.12px] text-remetra-text-primary">
            Food entry
          </Text>
        </View>
        {!saved && (
          <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">Not saved yet</Text>
        )}
      </View>

      <View className="gap-[4px]">
        <InsightTitle>{card.food}</InsightTitle>
        <InsightBody>{`${card.meal} · ${formatClockTime(card.loggedAt)}`}</InsightBody>
        {ingredients ? <InsightBody>{ingredients}</InsightBody> : null}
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
