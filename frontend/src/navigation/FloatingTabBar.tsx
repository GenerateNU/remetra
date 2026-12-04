import { Pressable, StyleSheet, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { PLUS_XML, TAB_COOKBOOK_XML, TAB_INSIGHTS_XML, TAB_PROFILE_XML, TAB_TODAY_XML } from '../assets/navbar/icons';
import { useUIStore } from '../store/uiStore';

// Figma "Tab bar" (Remetra Design, component 7321:71): a floating rounded bar with four tabs and a raised
// centre Log button. The active tab is the dark icon with a small dot.

const BAR_HEIGHT = 64;
const SIDE_GUTTER = 16;
const LOG_BUTTON_SIZE = 60;
const LOG_BUTTON_OVERHANG = 24; // how far the Log button rises above the bar
const ICON_ACTIVE = '#3B2A24'; // text/primary
const ICON_INACTIVE = '#7A7068'; // text/tertiary
const DOT_COLOR = '#2A1F1A'; // fill/accent
const GAP_ABOVE_BAR = 16; // breathing room between the last bit of content and the bar

/** Tab icons by route name. Each Figma icon is a 60x64 frame with the glyph already positioned. */
const TAB_ICONS: Record<string, { xml: string; label: string }> = {
  History: { xml: TAB_TODAY_XML, label: 'Today' },
  Cookbook: { xml: TAB_COOKBOOK_XML, label: 'Cookbook' },
  Analysis: { xml: TAB_INSIGHTS_XML, label: 'Insights' },
  Profile: { xml: TAB_PROFILE_XML, label: 'Profile' },
};

/** Figma puts the bar 30pt above the bottom on a phone with a home indicator (34pt inset). */
function barBottomOffset(safeAreaBottom: number): number {
  return safeAreaBottom > 0 ? safeAreaBottom - 4 : SIDE_GUTTER;
}

/**
 * Bottom padding a tab screen's scroll content needs so nothing ends up behind the floating bar.
 * Use it as the content's paddingBottom on every screen inside MainTabs.
 */
export function useTabBarInset(): number {
  const { bottom } = useSafeAreaInsets();
  return barBottomOffset(bottom) + BAR_HEIGHT + GAP_ABOVE_BAR;
}

/**
 * Figma "Bar shape" for any bar width: a 64pt pill with a cradle cut into the top for the Log button.
 * The cradle curve is the Figma path's, measured from the centre so it stays round on every screen size.
 */
export function barShapePath(width: number): string {
  const c = width / 2;
  const x = (dx: number) => (c + dx).toFixed(3);
  return [
    `M32 0 H${x(-54)}`,
    `C${x(-44)} 0 ${x(-41)} 4 ${x(-37.15)} 14`,
    `C${x(-35.322)} 22.4957 ${x(-30.638)} 30.1082 ${x(-23.878)} 35.5687`,
    `C${x(-17.118)} 41.0292 ${x(-8.69)} 44.0077 ${x(0)} 44.0077`,
    `C${x(8.69)} 44.0077 ${x(17.118)} 41.0292 ${x(23.878)} 35.5687`,
    `C${x(30.638)} 30.1082 ${x(35.322)} 22.4957 ${x(37.15)} 14`,
    `C${x(41)} 4 ${x(44)} 0 ${x(54)} 0`,
    `H${width - 32} A32 32 0 0 1 ${width - 32} 64 H32 A32 32 0 0 1 32 0 Z`,
  ].join(' ');
}

export function FloatingTabBar({ state, navigation }: BottomTabBarProps) {
  const { width: screenWidth } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const openLogModal = useUIStore((s) => s.openLogModal);
  const barWidth = screenWidth - SIDE_GUTTER * 2;

  const tabs = state.routes.map((route, index) => {
    const focused = state.index === index;
    const { xml, label } = TAB_ICONS[route.name] ?? TAB_ICONS.Profile;
    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
    };
    return (
      <Pressable
        key={route.key}
        testID={`tab-${route.name}`}
        onPress={onPress}
        onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: focused }}
        style={styles.tab}
      >
        <SvgXml xml={xml} width={60} height={64} color={focused ? ICON_ACTIVE : ICON_INACTIVE} />
        {focused && <View testID={`tab-${route.name}-dot`} style={styles.dot} />}
      </Pressable>
    );
  });

  // Two tabs either side of the Log button
  const half = Math.ceil(tabs.length / 2);

  return (
    <View pointerEvents="box-none" style={[styles.container, { bottom: barBottomOffset(bottom), width: barWidth }]}>
      <View style={styles.shadow} pointerEvents="none">
        <Svg width={barWidth} height={BAR_HEIGHT}>
          <Path d={barShapePath(barWidth)} fill="white" stroke="white" strokeOpacity={0.75} strokeWidth={0.5} />
        </Svg>
      </View>
      <View style={styles.row}>
        {tabs.slice(0, half)}
        <View style={styles.logSpace} />
        {tabs.slice(half)}
      </View>
      {/* TouchableOpacity, not Pressable: NativeWind's Pressable wrapper drops function styles, which left this unstyled */}
      <TouchableOpacity
        testID="tab-log-button"
        onPress={() => openLogModal('select_type')}
        accessibilityRole="button"
        accessibilityLabel="Log"
        activeOpacity={0.85}
        style={[styles.logButton, { left: (barWidth - LOG_BUTTON_SIZE) / 2 }]}
      >
        <SvgXml xml={PLUS_XML} width={26} height={26} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: SIDE_GUTTER,
    height: BAR_HEIGHT,
  },
  // Figma drop shadow 0 16 40 rgba(99,49,31,0.12); iOS draws it from the bar shape's outline
  shadow: {
    ...StyleSheet.absoluteFill,
    shadowColor: '#63311f',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 16 },
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  tab: { width: 60, height: BAR_HEIGHT },
  logSpace: { width: 72, height: BAR_HEIGHT },
  // Figma "Active dot": r 2.5 at (30, 46.5) in the 60x64 tab
  dot: {
    position: 'absolute',
    left: 27.5,
    top: 44,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: DOT_COLOR,
  },
  // Figma "Log button": 60pt dark circle with a hairline highlight, raised 24pt above the bar
  logButton: {
    position: 'absolute',
    top: -LOG_BUTTON_OVERHANG,
    width: LOG_BUTTON_SIZE,
    height: LOG_BUTTON_SIZE,
    borderRadius: LOG_BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DOT_COLOR,
    borderWidth: 0.5,
    borderColor: 'rgba(255,255,255,0.18)',
    shadowColor: '#63311f',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
});
