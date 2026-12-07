/** Shared pieces for the Figma Profile screens: sky, top bars, cards, list rows, toggle and buttons. */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Bell, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';

const TEXT_PRIMARY = '#3B2A24';
const TEXT_TERTIARY = '#7A7068';

export const CARD_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 3,
};

const SOFT_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 8,
  elevation: 2,
};

/** Figma "Sky": warm gradient with a sun glow, behind the top 380px of the screen. */
export function Sky() {
  return (
    <View pointerEvents="none" className="absolute left-0 right-0 top-0 h-[380px]">
      <Svg width="100%" height="100%" viewBox="0 0 393 380" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FCE6C4" />
            <Stop offset="0.55" stopColor="#FEF2E0" stopOpacity={0.8} />
            <Stop offset="1" stopColor="#FEF2E0" stopOpacity={0} />
          </LinearGradient>
          <RadialGradient id="sun" cx="306.5" cy="45.6" rx="216" ry="209" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#FFD98A" stopOpacity={0.9} />
            <Stop offset="0.4" stopColor="#FFD98A" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#FFD98A" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="393" height="380" fill="url(#sky)" />
        <Rect x="0" y="0" width="393" height="380" fill="url(#sun)" />
      </Svg>
    </View>
  );
}

function GlassCircle({ children, onPress, label, size }: { children: ReactNode; onPress: () => void; label: string; size: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      className="items-center justify-center rounded-full border-[0.5px] border-white/75 bg-white active:opacity-70"
      // A plain style object (not a function) so NativeWind keeps the fixed size; alignSelf stops a
      // parent column from stretching the circle across the screen
      style={[{ width: size, height: size, alignSelf: 'flex-start' }, SOFT_SHADOW]}
    >
      {children}
    </Pressable>
  );
}

/** Figma "Top bar / Large": eyebrow date, Prata title and the bell button. */
export function LargeTopBar({ eyebrow, title, onBell }: { eyebrow: string; title: string; onBell: () => void }) {
  return (
    <View className="flex-row items-center gap-3 px-2 py-3">
      <View className="flex-1 gap-0.5">
        {eyebrow ? (
          <Text className="font-figtree-semibold text-[12px] uppercase leading-4 tracking-[0.96px] text-remetra-text-tertiary">
            {eyebrow}
          </Text>
        ) : null}
        <Text accessibilityRole="header" className="font-prata text-[32px] leading-10 text-remetra-text-primary">
          {title}
        </Text>
      </View>
      <GlassCircle label="Notifications" onPress={onBell} size={46}>
        <Bell size={22} color={TEXT_PRIMARY} strokeWidth={1.5} />
      </GlassCircle>
    </View>
  );
}

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <GlassCircle label="Back" onPress={onPress} size={37}>
      <ChevronLeft size={20} color={TEXT_PRIMARY} strokeWidth={1.75} />
    </GlassCircle>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <View className={`w-full rounded-[24px] border-[0.5px] border-remetra-line-subtle bg-white ${className}`} style={CARD_SHADOW}>
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-prata text-[20px] leading-7 text-remetra-text-primary">
      {children}
    </Text>
  );
}

/** Figma "Toggle": 44×26, near-black when on. */
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      hitSlop={8}
      className={`h-[26px] w-11 justify-center rounded-full px-[3px] ${value ? 'bg-remetra-emergency' : 'bg-remetra-chip-line'}`}
    >
      <View
        className="h-5 w-5 rounded-full bg-white"
        style={[{ transform: [{ translateX: value ? 18 : 0 }] }, SOFT_SHADOW]}
      />
    </Pressable>
  );
}

type RowRight =
  | { kind: 'none' }
  | { kind: 'chevron' }
  | { kind: 'value'; text: string }
  | { kind: 'toggle'; value: boolean; onChange: (next: boolean) => void };

/** Figma "List row": icon tile, title, optional detail, and a chevron, value or toggle on the right. */
export function ListRow({
  Icon,
  title,
  detail,
  right = { kind: 'chevron' },
  onPress,
  last = false,
}: {
  Icon: LucideIcon;
  title: string;
  detail?: string;
  right?: RowRight;
  onPress?: () => void;
  last?: boolean;
}) {
  const body = (
    <>
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-remetra-line-subtle">
        <Icon size={18} color={TEXT_PRIMARY} strokeWidth={1.5} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">{title}</Text>
        {detail ? (
          <Text numberOfLines={1} className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">
            {detail}
          </Text>
        ) : null}
      </View>
      {right.kind === 'chevron' ? <ChevronRight size={18} color={TEXT_TERTIARY} strokeWidth={1.5} /> : null}
      {right.kind === 'value' ? (
        <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{right.text}</Text>
      ) : null}
      {right.kind === 'toggle' ? <Toggle value={right.value} onChange={right.onChange} label={title} /> : null}
    </>
  );
  const rowClass = `w-full flex-row items-center gap-3 py-3.5 ${last ? '' : 'border-b-[0.5px] border-remetra-line-subtle'}`;

  if (!onPress) return <View className={rowClass}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      onPress={onPress}
      className={rowClass}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  );
}

/** Figma "Button", Large: Primary (dark pill) or Text. */
export function PillButton({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'text';
  loading?: boolean;
  disabled?: boolean;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={`h-[52px] w-full flex-row items-center justify-center rounded-full ${
        primary ? 'border-[0.5px] border-white/30 bg-remetra-emergency px-6' : 'px-2'
      }`}
      style={({ pressed }) => [{ opacity: pressed || disabled ? 0.7 : 1 }, primary ? SOFT_SHADOW : null]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? 'white' : TEXT_PRIMARY} />
      ) : (
        <Text
          className={`font-figtree-semibold text-[16px] leading-5 tracking-[0.16px] ${
            primary ? 'text-white' : 'text-remetra-text-primary'
          }`}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}
