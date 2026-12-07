import { useEffect, useState } from 'react';
import { Animated, Pressable, Text } from 'react-native';
import { Check } from 'lucide-react-native';
import { TODAY_COLORS } from './TodayParts';

// Long enough to reach Undo
const VISIBLE_MS = 4000;

interface Props {
  message: string;
  /** Distance from the bottom of the screen. */
  bottom: number;
  /** Shows an Undo button. The toast closes as soon as it's pressed. */
  onUndo?: () => void;
  onDismiss: () => void;
}

/** Figma's Toast: a dark ink pill at the bottom left, with a check, a message and an optional Undo. */
export function TodayToast({ message, bottom, onUndo, onDismiss }: Props) {
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.delay(VISIBLE_MS),
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => finished && onDismiss());
    return () => animation.stop();
  }, [message, onDismiss, opacity]);

  const undo = () => {
    onDismiss();
    onUndo?.();
  };

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      className="absolute left-4 h-11 flex-row items-center gap-3 rounded-note bg-remetra-ink px-4"
      style={{
        bottom,
        opacity,
        shadowColor: TODAY_COLORS.shadow,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.12,
        shadowRadius: 12,
        elevation: 6,
      }}
    >
      <Check size={18} color="white" strokeWidth={1.5} />
      <Text className="font-figtree text-[14px] leading-[20px] text-white">{message}</Text>
      {onUndo && (
        <Pressable accessibilityRole="button" accessibilityLabel="Undo" onPress={undo} hitSlop={8}>
          <Text className="font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] text-white">Undo</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}
