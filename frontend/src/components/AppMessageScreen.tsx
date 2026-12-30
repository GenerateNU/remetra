import { Text, TouchableOpacity, View } from 'react-native';
import { BackgroundGradient } from './BackgroundGradient';

type Props = {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

/**
 * A full-screen message shown when the app can't carry on (a crash, a bad build).
 * Plain components only: it must render even when the rest of the app can't.
 */
export function AppMessageScreen({ title, message, actionLabel, onAction }: Props) {
  return (
    <View className="flex-1">
      <BackgroundGradient />
      <View className="flex-1 justify-center items-center px-8">
        <Text className="text-4xl text-remetra-peach tracking-[7px] mb-6 font-ptserif">R E M E T R A</Text>
        <Text className="text-xl text-remetra-burgundy font-ptserif mb-3 text-center">{title}</Text>
        <Text className="text-base text-remetra-burgundy mb-8 text-center">{message}</Text>
        {actionLabel && onAction ? (
          <TouchableOpacity
            onPress={onAction}
            accessibilityRole="button"
            className="bg-remetra-burgundy rounded-xl py-3 px-10 items-center"
          >
            <Text className="text-white font-bold">{actionLabel}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}
