/** Figma "Profile / Sign out": confirmation sheet before logging out. */
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PillButton } from './ProfileKit';

export function SignOutSheet({
  visible,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onCancel}
          className="absolute inset-0 bg-black/40"
        />
        <View
          className="gap-3.5 rounded-t-[32px] bg-white px-6 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
        >
          <View className="items-center">
            <View className="h-[5px] w-10 rounded-full bg-remetra-line-subtle" />
          </View>
          {/* Prata's caps and "?" are taller than a 40px line, so give them room or iOS clips the top */}
          <Text accessibilityRole="header" className="font-prata text-[32px] leading-[48px] text-remetra-text-primary">
            Sign out?
          </Text>
          <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
            Your logs and garden are saved to your account. Sign back in any time to pick up where you left off.
          </Text>
          <PillButton label="Sign out" onPress={onConfirm} />
          <PillButton label="Cancel" variant="text" onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}
