import { ReactNode, useEffect, useState } from 'react';
import { Animated, Text, View } from 'react-native';
import { Avatar } from './Avatar';

const BUBBLE_TEXT = 'font-figtree text-[14px] leading-5 text-remetra-text-primary';

export function UserBubble({ text }: { text: string }) {
  return (
    <View className="w-full flex-row justify-end">
      <View className="w-[260px] rounded-[24px] rounded-br-[8px] bg-remetra-line-subtle px-4 py-3">
        <Text className={BUBBLE_TEXT}>{text}</Text>
      </View>
    </View>
  );
}

function AssistantRow({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row items-end gap-3">
      <Avatar size={28} />
      <View className="w-[260px] rounded-[24px] rounded-bl-[8px] bg-white px-4 py-3">
        {children}
      </View>
    </View>
  );
}

export function AssistantBubble({ text }: { text: string }) {
  return (
    <AssistantRow>
      <Text className={BUBBLE_TEXT}>{text}</Text>
    </AssistantRow>
  );
}

function TypingDot({ delay }: { delay: number }) {
  const [opacity] = useState(() => new Animated.Value(0.3));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(opacity, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.3, duration: 300, useNativeDriver: true }),
        Animated.delay(600 - delay),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [delay, opacity]);

  return <Animated.View style={{ opacity }} className="h-1.5 w-1.5 rounded-full bg-remetra-text-tertiary" />;
}

export function TypingBubble() {
  return (
    <View
      accessibilityLabel="Remetra is typing"
      className="h-[35px] w-[63px] flex-row items-center justify-center gap-1 rounded-full bg-remetra-line-subtle"
    >
      <TypingDot delay={0} />
      <TypingDot delay={200} />
      <TypingDot delay={400} />
    </View>
  );
}

/** Cards and follow-up chips span the thread, under the bubbles. */
export function Attachment({ children }: { children: ReactNode }) {
  return <View className="w-full">{children}</View>;
}
