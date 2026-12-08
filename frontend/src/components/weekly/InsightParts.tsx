import type { FC, ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { SvgProps } from 'react-native-svg';

// Pieces of the Figma "Insights" screen (Remetra Design, node 7192:356).

/** Figma "Overline": the small uppercase heading above each section. */
export function Overline({ children }: { children: string }) {
  return (
    <Text className="font-figtree-semibold text-[12px] uppercase leading-[16px] tracking-[0.96px] text-remetra-text-tertiary">
      {children}
    </Text>
  );
}

/** A section: overline heading, then its card. */
export function InsightSection({ title, children, testID }: { title: string; children: ReactNode; testID?: string }) {
  return (
    <View testID={testID} className="w-full gap-[12px]">
      <Overline>{title}</Overline>
      {children}
    </View>
  );
}

/** Figma "Tag": white pill with a sparkle, at the top of an insight card. */
export function InsightTag({ label, color, Icon }: { label: string; color: string; Icon: FC<SvgProps> }) {
  return (
    <View className="flex-row items-center gap-[8px] self-start rounded-full bg-white px-[12px] py-[4px]">
      <Icon width={14} height={14} />
      <Text style={{ color }} className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.12px]">
        {label}
      </Text>
    </View>
  );
}

/** Figma "Title/Small" and "Body/Regular" inside an insight card. */
export function InsightTitle({ children }: { children: string }) {
  return <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">{children}</Text>;
}

export function InsightBody({ children }: { children: string }) {
  return <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">{children}</Text>;
}

/** A plain white card with a Prata title and a short body: empty, early and "nothing yet" messages. */
export function MessageCard({
  title,
  body,
  testID,
  className = '',
}: {
  title: string;
  body: string;
  testID: string;
  className?: string;
}) {
  return (
    <View
      testID={testID}
      className={`w-full gap-[12px] rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white p-[20px] ${className}`}
    >
      <InsightTitle>{title}</InsightTitle>
      <InsightBody>{body}</InsightBody>
    </View>
  );
}
