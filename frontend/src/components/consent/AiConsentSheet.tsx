/**
 * Consent for the AI features, as a bottom sheet in the style of Figma "Profile / Sign out" (grabber, Prata title,
 * body copy, primary and text pill buttons). It says what goes to Google Gemini and what doesn't, before anything does.
 */
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PillButton } from '../profile/ProfileKit';

/** What each AI feature sends to Gemini. Keep in step with the backend and the privacy policy. */
export const AI_DATA_SENT = [
  'Ask Remetra: your question, and your food and symptom logs from the last 30 days, including notes',
  'Say it: your voice recording',
  'Tonight’s dinner: the foods you avoid',
];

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
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onNotNow}>
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onNotNow}
          className="absolute inset-0 bg-black/40"
        />
        <View
          className="gap-3.5 rounded-t-[32px] bg-white px-6 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
        >
          <View className="items-center">
            <View className="h-[5px] w-10 rounded-full bg-remetra-line-subtle" />
          </View>
          {/* Prata's caps are taller than a 40px line, so give them room or iOS clips the top */}
          <Text accessibilityRole="header" className="font-prata text-[32px] leading-[48px] text-remetra-text-primary">
            Turn on AI features?
          </Text>
          <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            Ask Remetra, Say it and tonight’s dinner ideas use Google Gemini, an AI service. To work, Remetra
            sends Gemini only what each feature needs:
          </Text>
          <View className="gap-1.5">
            {AI_DATA_SENT.map((line) => (
              <View key={line} className="flex-row gap-2">
                <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">•</Text>
                <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-secondary">{line}</Text>
              </View>
            ))}
          </View>
          <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            Your name, email, date of birth, conditions and medications are never sent. Without AI, you can still
            log meals and symptoms and see your weekly insights.
          </Text>
          {error ? (
            <Text accessibilityRole="alert" className="font-figtree text-[14px] leading-5 text-remetra-emergency">
              {error}
            </Text>
          ) : null}
          <PillButton label="Agree and continue" onPress={onAgree} loading={saving} />
          <PillButton label="Not now" variant="text" onPress={onNotNow} disabled={saving} />
        </View>
      </View>
    </Modal>
  );
}
