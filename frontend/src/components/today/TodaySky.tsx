import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { TODAY_COLORS } from './TodayParts';

const HEIGHT = 380;

/** Colours and glow position for a sky. The default is Today's warm daytime sky. */
export interface SkyColors {
  top: string;
  mid: string;
  glow: string;
  /** Horizontal centre of the glow, as a percentage of the width */
  glowX?: string;
}

const DAYTIME: SkyColors = { top: TODAY_COLORS.skyTop, mid: TODAY_COLORS.skyMid, glow: TODAY_COLORS.skyGlow, glowX: '78%' };

/** History's sky: lavender fading to blush, with a coral glow further to the right. */
export const HISTORY_SKY: SkyColors = {
  top: TODAY_COLORS.historySkyTop,
  mid: TODAY_COLORS.historySkyMid,
  glow: TODAY_COLORS.historySkyGlow,
  glowX: '85%',
};

/** Figma's Sky behind a tab header: a wash fading to clear, with a sun glow at the top right. */
export function TodaySky({ colors = DAYTIME, id = 'today-sky-glow' }: { colors?: SkyColors; id?: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: HEIGHT }}>
      <LinearGradient
        colors={[colors.top, `${colors.mid}cc`, `${colors.mid}00`]}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Svg width="100%" height={HEIGHT} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={id} cx={colors.glowX ?? '78%'} cy="12%" r="55%">
            <Stop offset={0} stopColor={colors.glow} stopOpacity={0.9} />
            <Stop offset={0.4} stopColor={colors.glow} stopOpacity={0.35} />
            <Stop offset={1} stopColor={colors.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
