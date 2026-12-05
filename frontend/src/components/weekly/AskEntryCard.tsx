import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChartColumn } from 'lucide-react-native';
import SparkleEntry from '../../assets/insights/sparkle-entry.svg';
import CaretRightEntry from '../../assets/insights/caret-right-entry.svg';

/** Figma "Ask entry" layout: round icon, title and subtitle, caret. Shared by the entry rows on Insights. */
function EntryCard({
  icon,
  title,
  subtitle,
  onPress,
  testID,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onPress?: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      className="w-full flex-row items-center gap-[12px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[16px]"
    >
      <View className="rounded-full bg-remetra-line-subtle p-[12px]">{icon}</View>
      <View className="flex-1 gap-[2px]">
        <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">{title}</Text>
        <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">{subtitle}</Text>
      </View>
      <CaretRightEntry width={16} height={16} />
    </Pressable>
  );
}

/**
 * Figma "Ask entry": opens Ask Remetra. The chat screen lives on the chatbot PR (#174), so until it merges the
 * card renders without a press action.
 * TODO: pass onPress={() => navigation.navigate('AskRemetra', { entry: 'insights' })} once #174 is merged.
 */
export function AskEntryCard({ onPress }: { onPress?: () => void }) {
  return (
    <EntryCard
      testID="ask-entry-card"
      icon={<SparkleEntry width={20} height={20} />}
      title="Ask about your results"
      subtitle="Get answers from your own logs and labs"
      onPress={onPress}
    />
  );
}

/** Opens Figma spec "05 Symptoms over time". No Figma icon for it yet, so a matching line icon stands in. */
export function SymptomsOverTimeEntry({ onPress }: { onPress: () => void }) {
  return (
    <EntryCard
      testID="symptoms-over-time-entry"
      icon={<ChartColumn size={20} color="#3b2a24" strokeWidth={1.5} />}
      title="Symptoms over time"
      subtitle="Each week’s symptoms, with counts and average severity"
      onPress={onPress}
    />
  );
}
