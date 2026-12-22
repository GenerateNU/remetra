/**
 * The bottom sheet from Figma "Profile / Sign out": scrim, white sheet with 32px top corners, grabber, Prata title.
 * Shared by the AI consent sheets. Scrolls on short phones so the buttons are always reachable.
 */
import { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function ConsentSheetFrame({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          className="absolute inset-0 bg-black/40"
        />
        <View className="rounded-t-[32px] bg-white pt-3" style={{ maxHeight: height - insets.top - 24 }}>
          <View className="items-center px-6 pb-3.5">
            <View className="h-[5px] w-10 rounded-full bg-remetra-line-subtle" />
          </View>
          <ScrollView
            bounces={false}
            contentContainerClassName="gap-3.5 px-6"
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
          >
            {/* Prata's caps are taller than a 40px line, so give them room or iOS clips the top */}
            <Text accessibilityRole="header" className="font-prata text-[32px] leading-[48px] text-remetra-text-primary">
              {title}
            </Text>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function SheetBody({ children }: { children: ReactNode }) {
  return <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{children}</Text>;
}

export function SheetError({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <Text accessibilityRole="alert" className="font-figtree text-[14px] leading-5 text-remetra-emergency">
      {children}
    </Text>
  );
}
