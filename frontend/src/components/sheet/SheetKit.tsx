/**
 * Building blocks for the bottom-sheet logging flows (Figma "Logging / …" frames):
 * the sheet itself, heading, pill buttons, solid chips, the time row and the mic badges.
 */
import { ReactNode, useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Prata_400Regular } from '@expo-google-fonts/prata';
import { Figtree_400Regular, Figtree_600SemiBold } from '@expo-google-fonts/figtree';
import { Check, Clock, Mic, MicOff, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LogDateTimePicker } from '../LogDateTimePicker';

const TEXT_PRIMARY = '#3b2a24';

// When to give up waiting for the Modal's onDismiss. iOS reports it when the slide-out ends, so
// that's only a safety net there; elsewhere it's a little longer than the slide-out itself.
const DISMISS_FALLBACK_MS = Platform.OS === 'ios' ? 1500 : 450;

const BUTTON_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 4,
  elevation: 2,
};

export function BottomSheet({
  visible,
  onClose,
  children,
  fullHeight = false,
  onDismissed,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Voice sheets fill the screen below the status bar; others size to their content */
  fullHeight?: boolean;
  /**
   * Called once the sheet has finished closing after `visible` turns false. Unmount the sheet
   * here rather than straight away: removing a Modal that iOS is still showing (especially one
   * stacked on another Modal) can leave an invisible layer that blocks every touch (#220).
   */
  onDismissed?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const dismissed = useRef(onDismissed);
  // Starts true so a sheet that mounts hidden doesn't report a close it never had
  const reported = useRef(true);
  useEffect(() => {
    dismissed.current = onDismissed;
  }, [onDismissed]);

  // Once per close, whichever comes first: iOS's onDismiss or the fallback timer
  const reportDismissed = useCallback(() => {
    if (reported.current) return;
    reported.current = true;
    dismissed.current?.();
  }, []);

  // Start the fallback when the sheet starts closing
  useEffect(() => {
    if (visible) {
      reported.current = false;
      return;
    }
    const timer = setTimeout(reportDismissed, DISMISS_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [visible, reportDismissed]);

  // Cached by expo-font, so this is free once any screen has loaded them
  const [fontsLoaded, fontError] = useFonts({ Prata_400Regular, Figtree_400Regular, Figtree_600SemiBold });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onDismiss={reportDismissed}
    >
      <View className="flex-1 justify-end bg-black/30">
        <Pressable className="flex-1" accessibilityLabel="Close" onPress={onClose} />
        <View
          className="rounded-t-[32px] bg-white px-6 pt-3"
          style={[
            { paddingBottom: Math.max(insets.bottom, 24) },
            fullHeight
              ? { position: 'absolute', left: 0, right: 0, bottom: 0, top: insets.top + 8 }
              : { maxHeight: '94%' },
          ]}
        >
          <View className="mb-3 items-center">
            <View className="h-[5px] w-10 rounded-full bg-remetra-line-subtle" />
          </View>
          {fontsLoaded || fontError ? children : null}
        </View>
      </View>
    </Modal>
  );
}

export function SheetHeading({ title, subtitle, size = 'large' }: { title: string; subtitle?: string; size?: 'large' | 'small' }) {
  return (
    <View className={size === 'large' ? 'gap-1.5' : 'gap-2'}>
      <Text
        className={`font-prata text-remetra-text-primary ${
          size === 'large' ? 'text-[32px] leading-[40px]' : 'text-[20px] leading-[28px]'
        }`}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{subtitle}</Text>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">{children}</Text>;
}

export function FieldLabel({ children }: { children: string }) {
  return (
    <Text className="font-figtree-semibold text-[14px] leading-5 tracking-[0.14px] text-remetra-text-primary">
      {children}
    </Text>
  );
}

export function SheetButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'text';
  disabled?: boolean;
  loading?: boolean;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={`h-[52px] w-full flex-row items-center justify-center rounded-full ${
        primary ? 'border-[0.5px] border-white/30 bg-remetra-ink-soft px-6' : 'px-2'
      }`}
      style={({ pressed }) => ({
        ...(primary ? BUTTON_SHADOW : null),
        opacity: disabled ? 0.5 : pressed ? (primary ? 0.88 : 0.6) : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color={primary ? '#ffffff' : TEXT_PRIMARY} />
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

/** Figma Chip, Solid surface: hairline outline, dark outline with a check when selected */
export function SolidChip({
  label,
  selected,
  removable = false,
  onPress,
}: {
  label: string;
  selected: boolean;
  removable?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={removable && selected ? `Remove ${label}` : label}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 rounded-full border-[0.5px] px-4 py-2 ${
        selected ? 'border-remetra-text-primary bg-remetra-line-subtle' : 'border-remetra-chip-line bg-white'
      }`}
    >
      {selected ? <Check size={16} color={TEXT_PRIMARY} strokeWidth={1.75} /> : null}
      <Text
        className={`text-[14px] leading-5 text-remetra-text-primary ${
          selected ? 'font-figtree-semibold tracking-[0.14px]' : 'font-figtree'
        }`}
      >
        {label}
      </Text>
      {selected && removable ? <X size={14} color={TEXT_PRIMARY} strokeWidth={1.75} /> : null}
    </Pressable>
  );
}

export function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** "Eaten around 12:45 PM" with an Edit action that opens the time picker */
export function TimeRow({ prefix, value, onChange }: { prefix: string; value: Date; onChange: (date: Date) => void }) {
  return (
    <LogDateTimePicker
      value={value}
      onChange={onChange}
      accentColor={TEXT_PRIMARY}
      renderTrigger={(open) => (
        <View className="flex-row items-center gap-2.5 rounded-2xl bg-remetra-line-subtle px-4 py-3.5">
          <Clock size={18} color={TEXT_PRIMARY} strokeWidth={1.5} />
          <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-primary">
            {prefix} {formatClock(value)}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit time" onPress={open} hitSlop={8}>
            <Text className="font-figtree-semibold text-[14px] leading-5 tracking-[0.14px] text-remetra-text-primary">
              Edit
            </Text>
          </Pressable>
        </View>
      )}
    />
  );
}

/** The quoted transcript in a muted card, with a mic icon */
export function HeardCard({ text }: { text: string }) {
  return (
    <View className="flex-row items-start gap-2.5 rounded-2xl bg-remetra-line-subtle px-4 py-3.5">
      <Mic size={18} color={TEXT_PRIMARY} strokeWidth={1.5} />
      <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-primary">“{text}”</Text>
    </View>
  );
}

/** 184px mic with two honey halos (listening and permission screens) */
export function MicHalo() {
  return (
    <View className="h-[184px] w-[184px] items-center justify-center rounded-full bg-remetra-honey/10">
      <View className="h-[144px] w-[144px] items-center justify-center rounded-full bg-remetra-honey/[0.18]">
        <View className="h-24 w-24 items-center justify-center rounded-full bg-remetra-mic">
          <Mic size={30} color="#ffffff" strokeWidth={1.8} />
        </View>
      </View>
    </View>
  );
}

/** 80px muted disc with a mic (didn't catch that) or crossed-out mic (mic off) */
export function MicBadge({ off = false }: { off?: boolean }) {
  return (
    <View className="h-20 w-20 items-center justify-center rounded-full bg-remetra-line-subtle">
      {off ? (
        <MicOff size={28} color={TEXT_PRIMARY} strokeWidth={1.5} />
      ) : (
        <Mic size={28} color={TEXT_PRIMARY} strokeWidth={1.5} />
      )}
    </View>
  );
}
