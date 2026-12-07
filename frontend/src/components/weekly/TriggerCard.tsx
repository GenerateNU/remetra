import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { LabelMember, WeeklyLabelItem } from '../../api/weekly_results_service';
import SparkleTrigger from '../../assets/insights/sparkle-trigger.svg';
import CaretRightLink from '../../assets/insights/caret-right-link.svg';
import { InsightBody, InsightTag, InsightTitle } from './InsightParts';

const TRIGGER_TEXT = '#78350f'; // remetra-trigger-text

/**
 * Figma spec "02 Likely trigger expanded" (Remetra Design, node 7143:1021). General information per taxonomy
 * category, worded as "can", never as a diagnosis.
 */
export const WHY_BY_CATEGORY: Record<string, string> = {
  fodmap:
    'These carbohydrates are hard for some people to absorb. When they reach the large intestine, gut bacteria ferment them, which can cause gas, bloating, pain or changes in bowel habits.',
  protein_allergen:
    'Some people react to specific food proteins, through an allergy, an intolerance or a condition like celiac disease. Reactions can affect the gut, skin or other parts of the body.',
  food_chemical:
    'Some natural and added food chemicals can irritate the gut or act on the body directly. How sensitive people are to them varies a lot.',
  meal_property:
    'Some meals affect digestion because of how they’re made, like spice, fat, fiber, fizz or acidity, rather than because of one ingredient. These can irritate the gut or change how fast it moves.',
};

export const HOW_WE_NOTICED =
  'Remetra compares how you felt in the two days after meals with this food against your other days. You had symptoms after it more often than at other times, including after a check meal.';

export const WHAT_TO_DO_NEXT =
  'Bring this to your clinician or dietitian before cutting anything out. They can help you test it safely. Keep logging as usual; your results update every Sunday.';

export const FINE_PRINT = 'General information to help you understand the pattern. It isn’t medical advice.';

/** One "why" paragraph per category in the item, in member order (a group can span categories). */
export function whyParagraphs(members: LabelMember[]): string[] {
  const categories = [...new Set(members.map((m) => m.category))];
  return categories.map((c) => WHY_BY_CATEGORY[c]).filter((text): text is string => Boolean(text));
}

function SectionHeading({ children }: { children: string }) {
  return <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-trigger-text">{children}</Text>;
}

/** Figma "See insights"-style text link with a caret, used for "Why might this happen?" and "Show less". */
function CardLink({ label, onPress, expanded }: { label: string; onPress: () => void; expanded: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      className="flex-row items-center gap-[2px] self-start py-[4px]"
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Text className="font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] text-remetra-text-primary">
        {label}
      </Text>
      <View style={{ transform: [{ rotate: expanded ? '-90deg' : '90deg' }] }}>
        <CaretRightLink width={14} height={14} />
      </View>
    </Pressable>
  );
}

/** Figma "Insight card", likely trigger. Amber, never red; framed as a pattern, not a diagnosis. */
export function TriggerCard({ item }: { item: WeeklyLabelItem }) {
  const [expanded, setExpanded] = useState(false);
  const members = item.members ?? [];
  const why = whyParagraphs(members);

  return (
    <View
      testID={`trigger-card-${item.id}`}
      className="w-full gap-[12px] rounded-[24px] border-[0.5px] border-remetra-trigger-line bg-remetra-trigger-bg p-[20px]"
    >
      <InsightTag label="Likely trigger" color={TRIGGER_TEXT} Icon={SparkleTrigger} />
      <InsightTitle>{item.display_name}</InsightTitle>
      <InsightBody>
        You had symptoms after this more often than at other times, including a check meal. Consider discussing it
        with your clinician or dietitian.
      </InsightBody>

      {expanded && (
        <View testID={`trigger-details-${item.id}`} className="gap-[16px] border-t-[0.5px] border-remetra-trigger-line pt-[16px]">
          {members.length > 0 && (
            <View className="gap-[8px]">
              <SectionHeading>What’s in this group</SectionHeading>
              {members.map((member) => (
                <View key={member.slug} className="gap-[2px]">
                  <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">
                    {member.display_name}
                  </Text>
                  {member.definition ? <InsightBody>{member.definition}</InsightBody> : null}
                </View>
              ))}
            </View>
          )}
          {why.length > 0 && (
            <View className="gap-[8px]">
              <SectionHeading>Why it can cause symptoms</SectionHeading>
              {why.map((text) => (
                <InsightBody key={text}>{text}</InsightBody>
              ))}
            </View>
          )}
          <View className="gap-[8px]">
            <SectionHeading>How we noticed it</SectionHeading>
            <InsightBody>{HOW_WE_NOTICED}</InsightBody>
          </View>
          <View className="gap-[8px]">
            <SectionHeading>What to do next</SectionHeading>
            <InsightBody>{WHAT_TO_DO_NEXT}</InsightBody>
          </View>
          <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">{FINE_PRINT}</Text>
        </View>
      )}

      <CardLink
        label={expanded ? 'Show less' : 'Why might this happen?'}
        expanded={expanded}
        onPress={() => setExpanded((open) => !open)}
      />
    </View>
  );
}
