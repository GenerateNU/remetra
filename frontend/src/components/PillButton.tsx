import { Pressable, Text } from 'react-native';

const BUTTON_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 8,
  elevation: 2,
};

type PillButtonVariant = 'primary' | 'secondary' | 'text';

const CONTAINER_CLASSES: Record<PillButtonVariant, string> = {
  primary: 'border border-remetra-ember bg-remetra-primary px-6',
  secondary: 'border-2 border-remetra-chip-strong bg-white px-6',
  text: 'px-2',
};

export function PillButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  className = '',
}: {
  label: string;
  onPress: () => void;
  variant?: PillButtonVariant;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`items-center justify-center rounded-full py-4 ${CONTAINER_CLASSES[variant]} ${className}`}
      style={({ pressed }) => ({
        ...(variant === 'primary' ? BUTTON_SHADOW : null),
        opacity: disabled ? 0.6 : pressed ? (variant === 'text' ? 0.6 : 0.88) : 1,
      })}
    >
      <Text
        numberOfLines={1}
        className={`font-figtree-semibold text-[16px] leading-5 tracking-[0.16px] ${
          variant === 'primary' ? 'text-white' : 'text-remetra-primary'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
