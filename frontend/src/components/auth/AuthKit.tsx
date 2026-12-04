/**
 * Shared pieces for the login and sign-up screens, from the Figma "Account: every state" frames.
 */
import { ReactNode, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Eye, EyeOff, Info } from 'lucide-react-native';
import { KeyboardAwareScrollView } from '../KeyboardAvoider';
import { useAskFonts } from '../ask/useAskFonts';

const TEXT_PRIMARY = '#3b2a24';
const TEXT_TERTIARY = '#7a7068';

const SOFT_SHADOW = {
  shadowColor: '#3b2924',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 8,
  elevation: 2,
};

// ---- Sky ----

/** The three skies used across the account screens: top colour, glow colour and where the glow sits. */
const SKIES = {
  rose: { top: 'rgb(228,216,242)', mid: 'rgb(246,220,226)', glow: 'rgb(245,140,134)', glowX: 334.05 },
  amber: { top: 'rgb(252,230,196)', mid: 'rgb(254,242,224)', glow: 'rgb(255,217,138)', glowX: 306.54 },
  peach: { top: 'rgb(246,221,234)', mid: 'rgb(252,231,225)', glow: 'rgb(255,184,148)', glowX: 78.6 },
} as const;

export type SkyTone = keyof typeof SKIES;

export function AuthSky({ tone }: { tone: SkyTone }) {
  const sky = SKIES[tone];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 380 }}>
      <Svg width="100%" height="100%" viewBox="0 0 393 380" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="authSkyFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="0.55" stopColor={sky.mid} stopOpacity={0.8} />
            <Stop offset="1" stopColor={sky.mid} stopOpacity={0} />
          </LinearGradient>
          <RadialGradient id="authSkyGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={sky.glow} stopOpacity={0.9} />
            <Stop offset="0.4" stopColor={sky.glow} stopOpacity={0.35} />
            <Stop offset="1" stopColor={sky.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="393" height="380" fill="url(#authSkyFade)" />
        <Ellipse cx={sky.glowX} cy="45.6" rx="216.15" ry="209" fill="url(#authSkyGlow)" />
      </Svg>
    </View>
  );
}

// ---- Screen layout ----

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      hitSlop={8}
      className="h-[37px] w-[37px] items-center justify-center rounded-full border-[0.5px] border-white/75 bg-white/70 active:opacity-70"
      style={[{ alignSelf: 'flex-start' }, SOFT_SHADOW]}
    >
      <ChevronLeft size={20} color={TEXT_PRIMARY} strokeWidth={1.5} />
    </Pressable>
  );
}

/**
 * A full account screen: sky, back button, heading, the form, and the buttons pinned to the bottom.
 * `centered` is for the "You're verified" / "Password updated" screens, which have no back button.
 */
export function AuthScreen({
  tone,
  title,
  subtitle,
  onBack,
  children,
  actions,
  centered = false,
}: {
  tone: SkyTone;
  title: string;
  subtitle?: ReactNode;
  onBack?: () => void;
  children?: ReactNode;
  actions: ReactNode;
  centered?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const fontsReady = useAskFonts();
  if (!fontsReady) return <View className="flex-1 bg-white" />;

  return (
    <View className="flex-1 bg-white">
      <StatusBar style="dark" />
      <AuthSky tone={tone} />
      <KeyboardAwareScrollView>
        <View
          className="flex-1 px-6"
          style={{ paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 24 }}
        >
          {onBack ? <BackButton onPress={onBack} /> : <View className="h-[37px]" />}

          <View className={centered ? 'flex-1 justify-center gap-6' : 'mt-[23px] gap-6'}>
            <View className="gap-2">
              <Text
                accessibilityRole="header"
                className={`font-prata text-[32px] leading-10 text-remetra-text-primary ${centered ? 'text-center' : ''}`}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text
                  className={`font-figtree text-[14px] leading-5 text-remetra-text-secondary ${centered ? 'text-center' : ''}`}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {children}
          </View>

          <View className={centered ? 'gap-3' : 'mt-auto gap-3 pt-8'}>{actions}</View>
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

// ---- Buttons ----

export function PrimaryButton({
  label,
  onPress,
  loading = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className="h-[52px] w-full items-center justify-center rounded-full border-[0.5px] border-white/30 bg-remetra-emergency px-6 active:opacity-90"
      style={[{ opacity: disabled ? 0.5 : 1 }, SOFT_SHADOW]}
    >
      {loading ? (
        <ActivityIndicator color="#ffffff" />
      ) : (
        <Text className="font-figtree-semibold text-[16px] leading-5 tracking-[0.16px] text-white">{label}</Text>
      )}
    </Pressable>
  );
}

/** Text-only button. `small` is the 36px size used inline (e.g. "Resend code", "Forgot password?"). */
export function TextButton({
  label,
  onPress,
  small = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  small?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      hitSlop={small ? 4 : 0}
      className={`items-center justify-center rounded-full active:opacity-60 ${small ? 'h-9 px-4' : 'h-[52px] w-full px-2'}`}
      style={{ opacity: disabled ? 0.5 : 1, alignSelf: small ? undefined : 'stretch' }}
    >
      <Text
        className={`font-figtree-semibold text-remetra-text-primary ${small ? 'text-[14px] leading-5 tracking-[0.14px]' : 'text-[16px] leading-5 tracking-[0.16px]'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** "New to Remetra? Sign up" style line: plain lead-in, tappable last words. */
export function LinkLine({ lead, link, onPress }: { lead: string; link: string; onPress: () => void }) {
  return (
    <View className="flex-row items-center justify-center gap-1">
      <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{lead}</Text>
      <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} className="active:opacity-60">
        <Text className="font-figtree-semibold text-[14px] leading-5 tracking-[0.14px] text-remetra-text-primary">
          {link}
        </Text>
      </Pressable>
    </View>
  );
}

// ---- Fields ----

type FieldProps = Omit<TextInputProps, 'secureTextEntry' | 'className' | 'style'> & {
  label: string;
  error?: string;
  hint?: string;
  secure?: boolean;
};

export function TextField({ label, error, hint, secure = false, ...input }: FieldProps) {
  const [visible, setVisible] = useState(false);
  const EyeIcon = visible ? Eye : EyeOff;
  const message = error || hint;

  return (
    <View className="w-full gap-2">
      <Text className="font-figtree-semibold text-[14px] leading-5 tracking-[0.14px] text-remetra-text-primary">
        {label}
      </Text>
      <View
        className={`h-14 flex-row items-center gap-2 rounded-2xl border-[0.5px] bg-white px-4 ${error ? 'border-remetra-error' : 'border-remetra-chip-line'}`}
      >
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={TEXT_TERTIARY}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={secure && !visible}
          className="h-full flex-1 font-figtree text-[16px] text-remetra-text-primary"
          {...input}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            onPress={() => setVisible((v) => !v)}
            hitSlop={8}
          >
            <EyeIcon size={20} color={TEXT_TERTIARY} strokeWidth={1.5} />
          </Pressable>
        ) : null}
      </View>
      {message ? (
        <Text
          className={`font-figtree text-[12px] leading-4 ${error ? 'text-remetra-error-text' : 'text-remetra-text-tertiary'}`}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}

export const CODE_LENGTH = 6;

/**
 * Six-digit code entry. One hidden input takes the typing (and iOS code autofill); the boxes just
 * show it. The box after the last digit shows a caret. `error` turns every box red.
 */
export function CodeInput({
  value,
  onChange,
  error = false,
  autoFocus = true,
}: {
  value: string;
  onChange: (code: string) => void;
  error?: boolean;
  autoFocus?: boolean;
}) {
  const input = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(autoFocus);

  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} className="flex-row gap-2" style={{ alignSelf: 'flex-start' }}>
      {Array.from({ length: CODE_LENGTH }, (_, i) => {
        const digit = value[i] ?? '';
        const showCaret = focused && !error && i === value.length;
        return (
          <View
            key={i}
            className={`h-[58px] w-[50px] items-center justify-center rounded-[14px] border-[0.5px] bg-white ${error ? 'border-remetra-error-soft' : showCaret ? 'border-remetra-text-tertiary' : 'border-remetra-chip-line'}`}
          >
            {digit ? (
              <Text className="font-prata text-[20px] leading-7 text-remetra-text-primary">{digit}</Text>
            ) : showCaret ? (
              <View className="h-6 w-[1.5px] bg-remetra-text-primary" />
            ) : null}
          </View>
        );
      })}
      <TextInput
        ref={input}
        accessibilityLabel="Verification code"
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, CODE_LENGTH))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH}
        caretHidden
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.01, color: 'transparent' }}
      />
    </Pressable>
  );
}

export function FieldMessage({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <Text className={`font-figtree text-[12px] leading-4 ${error ? 'text-remetra-error-text' : 'text-remetra-text-tertiary'}`}>
      {children}
    </Text>
  );
}

export function InfoNote({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row items-center gap-[10px] rounded-2xl bg-remetra-line-subtle px-[14px] py-3">
      <Info size={18} color="#6e5a50" strokeWidth={1.5} />
      <Text className="flex-1 font-figtree text-[12px] leading-4 text-remetra-text-secondary">{children}</Text>
    </View>
  );
}

// ---- Validation shared by the forms ----

export const MIN_PASSWORD_LENGTH = 8;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;

export function usernameError(username: string): string | undefined {
  const value = username.trim();
  if (!value) return 'Enter a username.';
  if (value.length < 3) return 'Use at least 3 characters.';
  if (!USERNAME_PATTERN.test(value)) return 'Use only letters, numbers and underscores.';
  return undefined;
}

export function passwordError(password: string): string | undefined {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  return undefined;
}

export { useResendTimer, RESEND_SECONDS } from './useResendTimer';
