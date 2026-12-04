import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  FeGaussianBlur,
  Filter,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

type MealType = 'breakfast' | 'lunch' | 'dinner';

// Colors and sun positions from Figma's "Meal thumbnail" exports (76 × 76 frame).
// The sky follows the meal: Breakfast = morning, Lunch = afternoon, Dinner = evening.
const PALETTES: Record<
  MealType,
  { sky: [string, string]; glow: string; sun: [string, string]; sunAt: { x: number; y: number } }
> = {
  breakfast: {
    sky: ['#F6DDEA', '#FCE7E1'],
    glow: '#FFB894',
    sun: ['#FFC56B', '#F27A4E'],
    sunAt: { x: 21.28 / 76, y: 47.12 / 76 },
  },
  lunch: {
    sky: ['#FDE3CC', '#FCE9DD'],
    glow: '#FFC58F',
    sun: ['#FFC86B', '#F5864E'],
    sunAt: { x: 47.12 / 76, y: 30.4 / 76 },
  },
  dinner: {
    sky: ['#E4D8F2', '#F6DCE2'],
    glow: '#F58C86',
    sun: ['#F7955A', '#D9496A'],
    sunAt: { x: 56.24 / 76, y: 45.6 / 76 },
  },
};

// Figma's "Meal hero" (393 × 320) only exists for dinner; this is where its sun sits.
const HERO_DINNER_SUN = { x: 322.26 / 393, y: 209.104 / 320 };
// Where the top of the glass arch (the horizon) sits in each frame.
const THUMB_HORIZON = 50.16 / 76;
const HERO_HORIZON = 204.8 / 320;

type GradientStop = { offset: number; color: string; opacity: number };

function circlePath(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
}

function layoutFor(layout: 'thumbnail' | 'hero', mealType: MealType, width: number, height: number) {
  const palette = PALETTES[mealType];

  if (layout === 'thumbnail') {
    const scale = width / 76;
    const archR = 110 * scale;
    return {
      palette,
      skyStops: [
        { offset: 0, color: palette.sky[0], opacity: 1 },
        { offset: 1, color: palette.sky[1], opacity: 0.8 },
      ] as GradientStop[],
      sun: { cx: palette.sunAt.x * width, cy: palette.sunAt.y * height, r: 13 * scale },
      glow: { rx: 53.2 * scale, ry: 53.2 * scale, stops: [[0, 0.9], [1, 0]] as [number, number][] },
      sunBlur: 0.8 * scale,
      arch: { cx: width / 2, cy: THUMB_HORIZON * height + archR, r: archR },
      archStops: [
        { offset: 0, color: '#FFFFFF', opacity: 0.4 },
        { offset: 1, color: '#FFFFFF', opacity: 0.4 },
      ] as GradientStop[],
      backdropBlur: 4 * scale,
      highlightDy: 1 * scale,
      whiteBase: false,
    };
  }

  const scale = width / 393;
  const archR = 560 * scale;
  // Dinner uses Figma's hero exactly; breakfast and lunch keep their thumbnail sun position,
  // shifted to the hero's horizon (Figma has no hero for those meals).
  const sunAt =
    mealType === 'dinner'
      ? HERO_DINNER_SUN
      : { x: palette.sunAt.x, y: palette.sunAt.y * (HERO_HORIZON / THUMB_HORIZON) };
  return {
    palette,
    skyStops: [
      { offset: 0, color: palette.sky[0], opacity: 1 },
      { offset: 0.55, color: palette.sky[1], opacity: 0.8 },
      { offset: 0.88, color: palette.sky[1], opacity: 0.8 },
      { offset: 1, color: palette.sky[1], opacity: 0 },
    ] as GradientStop[],
    sun: { cx: sunAt.x * width, cy: sunAt.y * height, r: 39 * scale },
    glow: {
      rx: 235.8 * scale,
      ry: 341.333 * (height / 320),
      stops: [[0, 0.9], [0.4, 0.35], [1, 0]] as [number, number][],
    },
    sunBlur: 2.35 * scale,
    arch: { cx: width / 2, cy: HERO_HORIZON * height + archR, r: archR },
    archStops: [
      { offset: 0, color: '#FFFFFF', opacity: 0.4 },
      { offset: 0.08, color: '#FFFFFF', opacity: 1 },
      { offset: 1, color: '#FFFFFF', opacity: 1 },
    ] as GradientStop[],
    backdropBlur: 14 * scale,
    highlightDy: 1.5 * scale,
    whiteBase: true,
  };
}

/**
 * Placeholder art for a recipe until there's food photography, matching Figma's
 * "Meal thumbnail" (layout="thumbnail") and "Meal hero" (layout="hero").
 */
export function MealArt({
  mealType,
  width,
  height,
  radius = 0,
  layout = 'thumbnail',
}: {
  mealType: string;
  width: number;
  height: number;
  radius?: number;
  layout?: 'thumbnail' | 'hero';
}) {
  const meal: MealType = mealType in PALETTES ? (mealType as MealType) : 'dinner';
  const { palette, skyStops, sun, glow, sunBlur, arch, archStops, backdropBlur, highlightDy, whiteBase } =
    layoutFor(layout, meal, width, height);

  const id = (name: string) => `${layout}-${meal}-${name}`;
  const blurPad = (blur: number) => sun.r + blur * 3;
  const archPath = circlePath(arch.cx, arch.cy, arch.r);

  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={id('sky')} x1={0} y1={0} x2={0} y2={height} gradientUnits="userSpaceOnUse">
            {skyStops.map((stop) => (
              <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
            ))}
          </LinearGradient>
          <RadialGradient
            id={id('glow')}
            cx={sun.cx}
            cy={sun.cy}
            fx={sun.cx}
            fy={sun.cy}
            rx={glow.rx}
            ry={glow.ry}
            gradientUnits="userSpaceOnUse"
          >
            {glow.stops.map(([offset, opacity]) => (
              <Stop key={offset} offset={offset} stopColor={palette.glow} stopOpacity={opacity} />
            ))}
          </RadialGradient>
          <LinearGradient
            id={id('sun')}
            x1={sun.cx}
            y1={sun.cy - sun.r}
            x2={sun.cx}
            y2={sun.cy + sun.r}
            gradientUnits="userSpaceOnUse"
          >
            <Stop offset={0} stopColor={palette.sun[0]} />
            <Stop offset={1} stopColor={palette.sun[1]} />
          </LinearGradient>
          <LinearGradient
            id={id('arch')}
            x1={arch.cx}
            y1={arch.cy - arch.r}
            x2={arch.cx}
            y2={arch.cy + arch.r}
            gradientUnits="userSpaceOnUse"
          >
            {archStops.map((stop) => (
              <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
            ))}
          </LinearGradient>

          {/* Figma's layer blur on the sun */}
          <Filter
            id={id('sun-blur')}
            x={sun.cx - blurPad(sunBlur)}
            y={sun.cy - blurPad(sunBlur)}
            width={blurPad(sunBlur) * 2}
            height={blurPad(sunBlur) * 2}
            filterUnits="userSpaceOnUse"
          >
            <FeGaussianBlur stdDeviation={sunBlur} />
          </Filter>
          {/* Figma's background blur on the glass arch, applied to the sun behind it */}
          <Filter
            id={id('glass-blur')}
            x={sun.cx - blurPad(backdropBlur)}
            y={sun.cy - blurPad(backdropBlur)}
            width={blurPad(backdropBlur) * 2}
            height={blurPad(backdropBlur) * 2}
            filterUnits="userSpaceOnUse"
          >
            <FeGaussianBlur stdDeviation={backdropBlur} />
          </Filter>

          <ClipPath id={id('above-arch')}>
            <Path d={`M0 0 H${width} V${height} H0 Z ${archPath}`} clipRule="evenodd" />
          </ClipPath>
          <ClipPath id={id('inside-arch')}>
            <Path d={archPath} />
          </ClipPath>
        </Defs>

        {whiteBase ? <Rect x={0} y={0} width={width} height={height} fill="#FFFFFF" /> : null}
        <Rect x={0} y={0} width={width} height={height} fill={`url(#${id('sky')})`} />
        <Rect x={0} y={0} width={width} height={height} fill={`url(#${id('glow')})`} />

        {/* The sun above the horizon */}
        <G clipPath={`url(#${id('above-arch')})`}>
          <Circle cx={sun.cx} cy={sun.cy} r={sun.r} fill={`url(#${id('sun')})`} filter={`url(#${id('sun-blur')})`} />
        </G>
        {/* The part of the sun behind the glass, blurred like Figma's background blur */}
        <G clipPath={`url(#${id('inside-arch')})`}>
          <Circle cx={sun.cx} cy={sun.cy} r={sun.r} fill={`url(#${id('sun')})`} filter={`url(#${id('glass-blur')})`} />
        </G>

        {/* The glass arch */}
        <Path d={archPath} fill={`url(#${id('arch')})`} />
        {/* Figma's inner shadow: a white 85% highlight along the arch's top edge */}
        <G clipPath={`url(#${id('inside-arch')})`}>
          <Path
            d={`${archPath} ${circlePath(arch.cx, arch.cy + highlightDy, arch.r)}`}
            fillRule="evenodd"
            fill="#FFFFFF"
            fillOpacity={0.85}
          />
        </G>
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