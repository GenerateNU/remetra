import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

/** Ask Remetra's avatar: a warm radial glow. */
export function Avatar({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28">
      <Defs>
        <RadialGradient id="askAvatar" cx="14" cy="14" r="14" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#F26A5B" />
          <Stop offset="0.35" stopColor="#F7A35C" />
          <Stop offset="0.68" stopColor="#FFE3A6" stopOpacity="0.85" />
          <Stop offset="1" stopColor="#FFE3A6" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx="14" cy="14" r="14" fill="url(#askAvatar)" />
    </Svg>
  );
}
