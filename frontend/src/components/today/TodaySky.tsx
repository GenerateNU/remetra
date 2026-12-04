import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { TODAY_COLORS } from './TodayParts';

const HEIGHT = 380;

/** Figma's daytime Sky behind the Today header: a warm wash fading to white, with a sun glow at the top right. */
export function TodaySky() {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: HEIGHT }}>
      <LinearGradient
        colors={[TODAY_COLORS.skyTop, `${TODAY_COLORS.skyMid}cc`, `${TODAY_COLORS.skyMid}00`]}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Svg width="100%" height={HEIGHT} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="today-sky-glow" cx="78%" cy="12%" r="55%">
            <Stop offset={0} stopColor={TODAY_COLORS.skyGlow} stopOpacity={0.9} />
            <Stop offset={0.4} stopColor={TODAY_COLORS.skyGlow} stopOpacity={0.35} />
            <Stop offset={1} stopColor={TODAY_COLORS.skyGlow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#today-sky-glow)" />
      </Svg>
    </View>
  );
}
