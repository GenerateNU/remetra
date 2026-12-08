import type { ReactNode } from 'react';
import { Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { Info } from 'lucide-react-native';
import { colors } from '../../theme/palette';

// Token values for icons, SVG and shadows, which can't take class names. Read from the same palette Tailwind uses.
export const TODAY_COLORS = {
  ink: colors['remetra-ink'],
  textPrimary: colors['remetra-text-primary'],
  textSecondary: colors['remetra-text-secondary'],
  textTertiary: colors['remetra-text-tertiary'],
  oatLine: colors['remetra-oat-line'],
  plum: colors['remetra-plum'],
  shadow: colors['remetra-shadow'],
  highlightIcon: colors['remetra-highlight-icon'],
  skyTop: colors['remetra-sky-top'],
  skyMid: colors['remetra-sky-mid'],
  skyGlow: colors['remetra-sky-glow'],
  historySkyTop: colors['remetra-history-sky-top'],
  historySkyMid: colors['remetra-history-sky-mid'],
  historySkyGlow: colors['remetra-history-sky-glow'],
  checkinWash: colors['remetra-checkin-wash'],
  checkinWashSoft: colors['remetra-checkin-wash-soft'],
  checkinGlow: colors['remetra-checkin-glow'],
  sunGoodTop: colors['remetra-sun-good-top'],
  sunGoodMid: colors['remetra-sun-good-mid'],
  sunGoodBottom: colors['remetra-sun-good-bottom'],
  sunOkayTop: colors['remetra-sun-okay-top'],
  sunOkayBottom: colors['remetra-sun-okay-bottom'],
  sunLowTop: colors['remetra-sun-low-top'],
  sunLowBottom: colors['remetra-sun-low-bottom'],
  sunGlowLow: colors['remetra-sun-glow-low'],
  sunGlowLowSoft: colors['remetra-sun-glow-low-soft'],
} as const;

/** Figma's card shadow (0 8 24, 8%). */
export const CARD_SHADOW: ViewStyle = {
  shadowColor: TODAY_COLORS.shadow,
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 3,
};

/** Figma's small shadow on buttons and check-in options (0 2 4, 6%). */
export const SMALL_SHADOW: ViewStyle = {
  shadowColor: TODAY_COLORS.shadow,
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 2,
  elevation: 1,
};

/** White rounded card the Today sections sit in. */
export function TodayCard({ children, shadow = false, className = '' }: { children: ReactNode; shadow?: boolean; className?: string }) {
  return (
    <View
      className={`gap-3 rounded-card border-[0.5px] border-remetra-line-subtle bg-white p-4 ${className}`}
      style={shadow ? CARD_SHADOW : undefined}
    >
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">{children}</Text>;
}

/** Muted note with an info icon, used for the empty states. */
export function InfoNote({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row items-center gap-2.5 rounded-note bg-remetra-oat px-3.5 py-3">
      <Info size={18} color={TODAY_COLORS.textSecondary} strokeWidth={1.5} />
      <Text className="flex-1 font-figtree text-[12px] leading-[16px] text-remetra-text-secondary">{children}</Text>
    </View>
  );
}

type ButtonType = 'primary' | 'secondary' | 'ghost' | 'text';

const BUTTON_FILL: Record<ButtonType, string> = {
  primary: 'bg-remetra-ink border-[0.5px] border-white/30',
  secondary: 'bg-remetra-button-secondary border-[0.5px] border-white/95',
  ghost: 'bg-remetra-button-ghost border-[0.5px] border-remetra-line-subtle',
  text: '',
};

const LARGE_FILL: Record<Exclude<ButtonType, 'text'> | 'accent', string> = {
  primary: 'bg-remetra-ink-soft border-[0.5px] border-white/30', // button/primary/background
  accent: 'bg-remetra-ink border-[0.5px] border-white/30', // fill/accent, e.g. a sheet's Done
  secondary: 'bg-remetra-button-secondary border-[0.5px] border-white/95',
  ghost: 'bg-remetra-button-ghost border-[0.5px] border-remetra-line-subtle',
};

/** Figma's Large button: a 52pt pill for screen and sheet actions. */
export function LargeButton({
  label,
  onPress,
  type = 'primary',
  className = '',
}: {
  label: string;
  onPress: () => void;
  type?: keyof typeof LARGE_FILL;
  className?: string;
}) {
  const dark = type === 'primary' || type === 'accent';
  return (
    <TouchableOpacity
      activeOpacity={0.7}
      accessibilityRole="button"
      onPress={onPress}
      className={`h-[52px] items-center justify-center rounded-full px-6 ${LARGE_FILL[type]} ${className}`}
      style={SMALL_SHADOW}
    >
      <Text
        numberOfLines={1}
        className={`font-figtree-semibold text-[16px] leading-[20px] tracking-[0.16px] ${
          dark ? 'text-white' : 'text-remetra-text-primary'
        }`}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/** Figma's Small button: a 36pt pill. */
export function SmallButton({
  label,
  onPress,
  type = 'secondary',
  accessibilityLabel,
  className = '',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  type?: ButtonType;
  accessibilityLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-9 items-center justify-center rounded-full px-4 ${BUTTON_FILL[type]} ${className}`}
      style={[type === 'text' ? undefined : SMALL_SHADOW, disabled ? { opacity: 0.5 } : undefined]}
    >
      <Text
        className={`font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] ${
          type === 'primary' ? 'text-white' : 'text-remetra-text-primary'
        }`}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}
