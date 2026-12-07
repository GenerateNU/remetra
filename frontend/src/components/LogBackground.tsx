import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

const WASH_HEIGHT = 400;
const LILAC = '#dcd9f2'; // remetra-wash-lilac
const PEACH = '#F8B4A8'; // remetra-peach

export function LogWash() {
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="washBase" x1="0" y1="0" x2="1" y2="0.3">
            <Stop offset="0" stopColor={LILAC} />
            <Stop offset="1" stopColor={PEACH} stopOpacity="0.5" />
          </LinearGradient>

          <RadialGradient id="washGlow" cx="0.85" cy="0.1" rx="0.45" ry="0.35" fx="0.85" fy="0.1">
            <Stop offset="0" stopColor={PEACH} stopOpacity="0.95" />
            <Stop offset="1" stopColor={PEACH} stopOpacity="0" />
          </RadialGradient>

          <LinearGradient id="washFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.25" stopColor="#ffffff" stopOpacity="0" />
            <Stop offset="0.85" stopColor="#ffffff" stopOpacity="1" />
          </LinearGradient>
        </Defs>

        <Rect width="100%" height="100%" fill="#ffffff" />
        <Rect width="100%" height="100%" fill="url(#washBase)" />
        <Rect width="100%" height="100%" fill="url(#washGlow)" />
        <Rect width="100%" height="100%" fill="url(#washFade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, height: WASH_HEIGHT },
});