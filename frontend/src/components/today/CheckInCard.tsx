import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { formatClockTime } from '../../utils/time';
import { CARD_SHADOW, SMALL_SHADOW, SmallButton, TODAY_COLORS } from './TodayParts';

export type CheckInChoice = 'good' | 'okay' | 'not_great';

/** A check-in as Today so far lists it. */
export interface CheckIn {
  choice: CheckInChoice;
  at: Date;
}

/** The entry title for each pick, e.g. "Felt okay". */
export const CHECK_IN_TITLES: Record<CheckInChoice, string> = {
  good: 'Felt good',
  okay: 'Felt okay',
  not_great: 'Not feeling great',
};

interface Option {
  choice: CheckInChoice;
  label: string;
  feeling: string; // finishes "You're ..."
}

const OPTIONS: Option[] = [
  { choice: 'good', label: 'I feel good', feeling: 'feeling good' },
  { choice: 'okay', label: 'Okay', feeling: 'feeling okay' },
  { choice: 'not_great', label: 'Not great', feeling: 'not feeling great' },
];

// Each Mood sun from Figma: a 76pt-wide drawing placed over a 68x46 slot, with the horizon at y 45 of the slot.
// The sun's height carries the mood: high for good, half set for okay, mostly set for not great.
const SUNS: Record<
  CheckInChoice,
  { height: number; top: number; cy: number; stops: [string, number][]; glow: [string, number, number][]; glowOpacity: number }
> = {
  good: {
    height: 58,
    top: -12,
    cy: 28,
    stops: [[TODAY_COLORS.sunGoodTop, 0], [TODAY_COLORS.sunGoodMid, 0.5], [TODAY_COLORS.sunGoodBottom, 1]],
    glow: [[TODAY_COLORS.sunGoodMid, 0, 0.55], [TODAY_COLORS.sunGoodTop, 0.55, 0.3], [TODAY_COLORS.sunGoodTop, 1, 0]],
    glowOpacity: 1,
  },
  okay: {
    height: 65,
    top: 0,
    cy: 37,
    stops: [[TODAY_COLORS.sunOkayTop, 0], [TODAY_COLORS.sunOkayBottom, 1]],
    glow: [[TODAY_COLORS.sunGoodMid, 0, 0.55], [TODAY_COLORS.sunGoodTop, 0.55, 0.3], [TODAY_COLORS.sunGoodTop, 1, 0]],
    glowOpacity: 0.75,
  },
  not_great: {
    height: 75,
    top: 0,
    cy: 47,
    stops: [[TODAY_COLORS.sunLowTop, 0], [TODAY_COLORS.sunLowBottom, 1]],
    glow: [[TODAY_COLORS.sunGlowLow, 0, 1], [TODAY_COLORS.sunGlowLowSoft, 0.6, 1], ['#ffffff', 1, 0]],
    glowOpacity: 0.6,
  },
};

function MoodSun({ choice }: { choice: CheckInChoice }) {
  const sun = SUNS[choice];
  const id = `sun-${choice}`;
  const horizonY = 45 - sun.top; // in the drawing's own coordinates
  return (
    <View style={{ width: 68, height: 46 }}>
      <Svg width={76} height={sun.height} style={{ position: 'absolute', left: -4, top: sun.top }}>
        <Defs>
          <RadialGradient id={`${id}-glow`} cx={38} cy={sun.cy} rx={38} ry={28} gradientUnits="userSpaceOnUse">
            {sun.glow.map(([color, offset, opacity]) => (
              <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
            ))}
          </RadialGradient>
          <SvgLinearGradient id={`${id}-fill`} x1={38} y1={sun.cy - 13} x2={38} y2={sun.cy + 13} gradientUnits="userSpaceOnUse">
            {sun.stops.map(([color, offset]) => (
              <Stop key={offset} offset={offset} stopColor={color} />
            ))}
          </SvgLinearGradient>
          {/* Only what's above the horizon shows */}
          <ClipPath id={`${id}-sky`}>
            <Rect x={4} y={horizonY - 45} width={68} height={46} />
          </ClipPath>
        </Defs>
        <Ellipse cx={38} cy={sun.cy} rx={38} ry={28} fill={`url(#${id}-glow)`} opacity={sun.glowOpacity} />
        <G clipPath={`url(#${id}-sky)`}>
          <Circle cx={38} cy={sun.cy} r={13} fill={`url(#${id}-fill)`} />
          <Rect x={4} y={horizonY} width={68} height={1} fill={TODAY_COLORS.oatLine} />
        </G>
      </Svg>
    </View>
  );
}

interface Props {
  /** Called after each pick, with when it was made. Today lists it and opens the symptom log on "Not great". */
  onChoose?: (checkIn: CheckIn) => void;
  /** For tests: a fixed clock. */
  now?: () => Date;
}

/** Quick check-in. UI state only for now: nothing is saved. */
export function CheckInCard({ onChoose, now = () => new Date() }: Props) {
  const [checkIn, setCheckIn] = useState<{ option: Option; at: Date } | null>(null);

  const choose = (option: Option) => {
    const at = now();
    setCheckIn({ option, at });
    onChoose?.({ choice: option.choice, at });
  };

  if (checkIn) {
    return (
      <View
        className="flex-row items-center gap-1 rounded-card border-[0.5px] border-remetra-line-subtle bg-white p-4"
        style={CARD_SHADOW}
      >
        <View className="flex-1 gap-0.5">
          <Text className="font-figtree-semibold text-[14px] leading-[20px] text-remetra-text-primary">
            You&apos;re {checkIn.option.feeling}
          </Text>
          <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">
            Checked in at {formatClockTime(checkIn.at)}
          </Text>
        </View>
        <SmallButton type="text" label="Change" accessibilityLabel="Change check-in" onPress={() => setCheckIn(null)} />
      </View>
    );
  }

  return (
    <View
      className="gap-4 rounded-card border-[0.5px] border-remetra-line-subtle bg-white px-5 py-6"
      style={{ ...CARD_SHADOW, shadowRadius: 24 }}
    >
      {/* Wash and glow, clipped to the card here so the card itself can keep its shadow */}
      <View className="absolute inset-0 overflow-hidden rounded-card" pointerEvents="none">
        <LinearGradient
          colors={[`${TODAY_COLORS.checkinWash}bf`, `${TODAY_COLORS.checkinWashSoft}59`, `${TODAY_COLORS.checkinWashSoft}00`]}
          locations={[0, 0.6, 1]}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 172 }}
        />
        <Svg width="100%" height={172} style={{ position: 'absolute', top: 0 }}>
          <Defs>
            <RadialGradient id="checkin-glow" cx="80%" cy="5%" r="45%">
              <Stop offset={0} stopColor={TODAY_COLORS.checkinGlow} stopOpacity={0.35} />
              <Stop offset={1} stopColor={TODAY_COLORS.checkinGlow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#checkin-glow)" />
        </Svg>
      </View>

      <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.96px] text-remetra-text-primary">
        QUICK CHECK-IN
      </Text>
      <Text className="font-prata text-[20px] leading-[28px] text-remetra-text-primary">How are you feeling right now?</Text>
      <Text className="font-figtree text-[14px] leading-[20px] text-remetra-text-secondary">
        One tap is enough. Add details only if you want to.
      </Text>
      <View className="flex-row justify-between py-1">
        {OPTIONS.map((option) => (
          <TouchableOpacity
            key={option.choice}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            onPress={() => choose(option)}
            className="max-w-[104px] flex-1 items-center justify-center gap-3 rounded-card border-[0.5px] border-remetra-oat-line bg-white px-4 py-5"
            style={SMALL_SHADOW}
          >
            <MoodSun choice={option.choice} />
            <Text numberOfLines={1} className="font-figtree text-[14px] leading-[20px] text-remetra-text-primary">
              {option.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
