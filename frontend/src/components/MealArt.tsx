import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

// The sky follows the meal, as in the Figma: Breakfast = morning, Lunch = afternoon, Dinner = evening
const SKIES: Record<string, { top: string; bottom: string; sun: string; sunX: number }> = {
  breakfast: { top: '#FBD3CF', bottom: '#FDEDE6', sun: '#F4A04F', sunX: 0.3 },
  lunch: { top: '#FDDDB5', bottom: '#FEF0DF', sun: '#F6A23E', sunX: 0.5 },
  dinner: { top: '#E6D3EE', bottom: '#F9DCE0', sun: '#EE6A4B', sunX: 0.68 },
};

/** Placeholder art for a recipe until there's food photography. */
export function MealArt({
  mealType,
  width,
  height,
  radius = 0,
}: {
  mealType: string;
  width: number;
  height: number;
  radius?: number;
}) {
  const sky = SKIES[mealType] ?? SKIES.dinner;
  const id = `sky-${mealType}`;
  const sunRadius = Math.min(width, height) * 0.17;

  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="1" stopColor={sky.bottom} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#${id})`} />
        <Circle cx={width * sky.sunX} cy={height * 0.62} r={sunRadius} fill={sky.sun} />
        <Path
          d={`M0 ${height * 0.72} Q ${width / 2} ${height * 0.55} ${width} ${height * 0.72} L ${width} ${height} L 0 ${height} Z`}
          fill="#FFFFFF"
          fillOpacity={0.6}
        />
      </Svg>
    </View>
  );
}

/** The warm "sky" behind the top of the Cookbook screen. */
export function CookbookSky() {
  return (
    <Svg height={380} width="100%" style={[StyleSheet.absoluteFill, { height: 380 }]} pointerEvents="none">
      <Defs>
        <LinearGradient id="cookbook-sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FCE6C4" />
          <Stop offset="0.55" stopColor="#FEF2E0" stopOpacity={0.8} />
          <Stop offset="1" stopColor="#FEF2E0" stopOpacity={0} />
        </LinearGradient>
        <RadialGradient id="cookbook-sun" cx="78%" cy="12%" r="55%">
          <Stop offset="0" stopColor="#FFD98A" stopOpacity={0.9} />
          <Stop offset="0.4" stopColor="#FFD98A" stopOpacity={0.35} />
          <Stop offset="1" stopColor="#FFD98A" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#cookbook-sky)" />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#cookbook-sun)" />
    </Svg>
  );
}