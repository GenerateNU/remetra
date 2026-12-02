import { Pressable, Text } from 'react-native';

const BUTTON_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 8,
  elevation: 2,
};

const SMALL_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 4,
  elevation: 2,
};

type PillButtonVariant = 'primary' | 'secondary' | 'text';
type PillButtonSize = 'large' | 'small';

export function PillButton({
  label,
  onPress,
  variant = 'primary',
  size = 'large',
  disabled = false,
  className = '',
}: {
  label: string;
  onPress: () => void;
  variant?: PillButtonVariant;
  size?: PillButtonSize;
  disabled?: boolean;
  className?: string;
}) {
  const container =
    size === 'small'
      ? variant === 'primary'
        ? 'h-9 border-[0.5px] border-white/30 bg-[#2a1f1a] px-4'
        : variant === 'secondary'
          ? 'h-9 border-[0.5px] border-white bg-[rgba(246,242,238,0.55)] px-4'
          : 'h-9 px-2'
      : variant === 'primary'
        ? 'border border-remetra-ember bg-remetra-primary px-6 py-4'
        : variant === 'secondary'
          ? 'border-2 border-remetra-chip-strong bg-white px-6 py-4'
          : 'px-2 py-4';

  const labelColor =
    variant === 'primary'
      ? 'text-white'
      : size === 'small'
        ? 'text-remetra-text-primary'
        : 'text-remetra-primary';

  const labelSize =
    size === 'small'
      ? 'text-[14px] leading-5 tracking-[0.14px]'
      : 'text-[16px] leading-5 tracking-[0.16px]';

  const showsShadow = variant === 'primary' || (size === 'small' && variant === 'secondary');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`items-center justify-center rounded-full ${container} ${className}`}
      style={({ pressed }) => ({
        ...(showsShadow ? (size === 'small' ? SMALL_SHADOW : BUTTON_SHADOW) : null),
        opacity: disabled ? 0.6 : pressed ? (variant === 'text' ? 0.6 : 0.88) : 1,
      })}
    >
      <Text numberOfLines={1} className={`font-figtree-semibold ${labelSize} ${labelColor}`}>
        {label}
      </Text>
    </Pressable>
  );
}
