import { View } from 'react-native';
import { AssistantBubble } from './ChatBubble';
import { SuggestionChips } from './SuggestionChips';

export const ASK_STARTERS = [
  'Explain my latest insight',
  'What can I eat tonight?',
  'Summarize my week',
  'Help me plan meals',
];

/** Figma "Ask / Start": a greeting bubble and glass suggestion chips. */
export function AskStart({
  name,
  onSend,
  disabled,
}: {
  name: string | null;
  onSend: (message: string) => void;
  disabled: boolean;
}) {
  const who = name ? `Hi ${name}` : 'Hi';
  return (
    <View className="w-full gap-3">
      <AssistantBubble
        text={`${who}, what would help today? I answer using your own logs, insights and recipes.`}
      />
      <SuggestionChips items={ASK_STARTERS} onSelect={onSend} disabled={disabled} surface="glass" />
    </View>
  );
}
