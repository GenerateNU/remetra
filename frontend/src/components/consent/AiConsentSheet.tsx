/**
 * Asks to turn on the AI features. Leads with what the user gets, then says plainly what goes to Google Gemini
 * and what never does, before anything is sent. Style follows Figma "Profile / Sign out".
 */
import { Text, View } from 'react-native';
import { Mic, Sparkles, Utensils, type LucideIcon } from 'lucide-react-native';
import { PillButton } from '../profile/ProfileKit';
import { ConsentSheetFrame, SheetBody, SheetError } from './ConsentSheetFrame';

const TEXT_PRIMARY = '#3b2a24';

/** What the AI features do for the user. */
export const AI_BENEFITS: { Icon: LucideIcon; title: string; detail: string }[] = [
  { Icon: Sparkles, title: 'Ask Remetra', detail: 'Get answers about your own meals and symptoms' },
  { Icon: Mic, title: 'Say it', detail: 'Log a meal just by saying what you ate' },
  { Icon: Utensils, title: 'Tonight’s dinner', detail: 'A dinner idea every night that fits what you avoid' },
];

/** What goes to Gemini. Keep in step with the backend and the privacy policy. */
export const AI_DATA_DISCLOSURE =
  'These features use Google Gemini, an AI service. Remetra sends it only what each one needs: your question and ' +
  'your food and symptom logs from the last 30 days, including notes, for Ask Remetra; your voice recording for ' +
  'Say it; and the foods you avoid for dinner ideas. Your name, email, date of birth, conditions and medications ' +
  'are never sent.';

function Benefit({ Icon, title, detail }: (typeof AI_BENEFITS)[number]) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-remetra-line-subtle">
        <Icon size={18} color={TEXT_PRIMARY} strokeWidth={1.5} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">{title}</Text>
        <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">{detail}</Text>
      </View>
    </View>
  );
}

export function AiConsentSheet({
  visible,
  saving,
  error,
  onAgree,
  onNotNow,
}: {
  visible: boolean;
  saving: boolean;
  error: string | null;
  onAgree: () => void;
  onNotNow: () => void;
}) {
  return (
    <ConsentSheetFrame visible={visible} title="Get more from Remetra" onClose={onNotNow}>
      <SheetBody>Turn on AI features and Remetra can do more with what you log.</SheetBody>
      <View className="gap-3 py-1">
        {AI_BENEFITS.map((benefit) => (
          <Benefit key={benefit.title} {...benefit} />
        ))}
      </View>
      <SheetBody>{AI_DATA_DISCLOSURE}</SheetBody>
      <SheetBody>You can turn this off anytime in Profile.</SheetBody>
      <SheetError>{error}</SheetError>
      <PillButton label="Turn on AI features" onPress={onAgree} loading={saving} />
      <PillButton label="Not now" variant="text" onPress={onNotNow} disabled={saving} />
    </ConsentSheetFrame>
  );
}
