import { useContext } from 'react';
import { Pressable, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { BookOpen, ChefHat, Plus, Sprout, Sun, User, type LucideIcon } from 'lucide-react-native';
import { TODAY_COLORS } from '../components/today/TodayParts';
import { useUIStore } from '../store/uiStore';

// Tab routes in bar order; the centre + goes after the first three
const TABS: Record<string, { label: string; Icon: LucideIcon }> = {
  Today: { label: 'Today', Icon: Sun },
  Cookbook: { label: 'Cookbook', Icon: ChefHat },
  History: { label: 'Log', Icon: BookOpen },
  Analysis: { label: 'Insights', Icon: Sprout },
  Profile: { label: 'Profile', Icon: User },
};

const SIDE = 16; // the bar floats 16pt in from each edge
const BAR_HEIGHT = 64;
const PLUS_SIZE = 60;
const PLUS_LIFT = 24; // how far the + rises above the top of the bar
/** Space above the pill this component takes up, for the raised +. Screens placing things just above the pill subtract it. */
export const TAB_BAR_TOP_SPACE = PLUS_LIFT + 4;

/**
 * Figma's bar shape: a pill with a rounded notch dipping 44pt into its top edge around the +.
 * The notch is fixed size and centred; the straight edges stretch with the screen width.
 */
function barPath(w: number): string {
  const c = w / 2;
  const r = BAR_HEIGHT / 2;
  return [
    `M${r} 0`,
    `H${c - 54}`,
    `C${c - 44} 0 ${c - 41} 4 ${c - 37.15} 14`,
    `C${c - 35.32} 22.5 ${c - 30.64} 30.11 ${c - 23.88} 35.57`,
    `C${c - 17.12} 41.03 ${c - 8.69} 44.01 ${c} 44.01`,
    `C${c + 8.69} 44.01 ${c + 17.12} 41.03 ${c + 23.88} 35.57`,
    `C${c + 30.64} 30.11 ${c + 35.32} 22.5 ${c + 37.15} 14`,
    `C${c + 41} 4 ${c + 44} 0 ${c + 54} 0`,
    `H${w - r}`,
    `A${r} ${r} 0 0 1 ${w - r} ${BAR_HEIGHT}`,
    `H${r}`,
    `A${r} ${r} 0 0 1 ${r} 0`,
    'Z',
  ].join(' ');
}

/**
 * Floating tab bar with a raised + that opens the log modal from any tab. It sits over the screens, so content
 * scrolls behind it; it reports its height so screens can pad for it (useTabBarClearance).
 */
export function TodayTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const openLogModal = useUIStore((s) => s.openLogModal);
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const barWidth = width - SIDE * 2;

  const tab = (index: number) => {
    const route = state.routes[index];
    const config = TABS[route.name];
    if (!config) return null;
    const focused = state.index === index;
    const { Icon, label } = config;

    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
    };

    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: focused }}
        onPress={onPress}
        className="h-16 flex-1 items-center justify-center gap-1"
      >
        <Icon size={24} color={focused ? TODAY_COLORS.ink : TODAY_COLORS.textTertiary} strokeWidth={1.5} />
        <View className={`h-1 w-1 rounded-full ${focused ? 'bg-remetra-ink' : 'bg-transparent'}`} />
      </Pressable>
    );
  };

  const half = Math.ceil(state.routes.length / 2);

  return (
    <View
      pointerEvents="box-none"
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: SIDE,
        paddingTop: TAB_BAR_TOP_SPACE,
        paddingBottom: Math.max(insets.bottom - 8, 8),
      }}
    >
      <View
        style={{
          height: BAR_HEIGHT,
          shadowColor: TODAY_COLORS.shadow,
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.12,
          shadowRadius: 20,
        }}
      >
        <Svg width={barWidth} height={BAR_HEIGHT} style={{ position: 'absolute' }}>
          <Path d={barPath(barWidth)} fill="white" />
        </Svg>
        <View className="h-16 flex-row items-center justify-between px-3">
          {/* Each side takes half of what the + leaves, so the + stays under the notch (drawn at the bar's centre) even when the sides hold different numbers of tabs */}
          <View className="h-16 flex-1 flex-row">{state.routes.slice(0, half).map((_, i) => tab(i))}</View>
          {/* Centre gap; the + sits in the notch above it */}
          <View className="h-16 w-[72px]">
            <TouchableOpacity
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Add a log"
              onPress={() => openLogModal('select_type')}
              style={{
                position: 'absolute',
                top: -PLUS_LIFT,
                left: (72 - PLUS_SIZE) / 2,
                width: PLUS_SIZE,
                height: PLUS_SIZE,
                borderRadius: PLUS_SIZE / 2,
                backgroundColor: TODAY_COLORS.ink,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: TODAY_COLORS.shadow,
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 4,
                elevation: 4,
              }}
            >
              <Plus size={26} color="white" strokeWidth={1.5} />
            </TouchableOpacity>
          </View>
          <View className="h-16 flex-1 flex-row">{state.routes.slice(half).map((_, i) => tab(half + i))}</View>
        </View>
      </View>
    </View>
  );
}
