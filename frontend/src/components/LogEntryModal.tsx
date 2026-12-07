import { Modal, ScrollView, View, Pressable, Text, Animated, Easing } from "react-native";
import { useEffect, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Utensils, TriangleAlert, Sun, ChevronRight, type LucideIcon } from "lucide-react-native";

import { FoodItem, FoodPrefill, LogEntry, ModalStep } from "../types/logs";
import { FoodLogForm } from "./FoodLogForm";
import { KeyboardAvoider } from "./KeyboardAvoider";
import { SymptomLogForm, SymptomPrefill } from "./SymptomLogForm";
import { useAppNavigation } from "../navigation/hooks";
import type { SymptomTimelineEntry } from "../types/timeline";

interface LogEntryModalProps {
  visible: boolean;
  onClose: () => void;
  onLogEntry: (entry: LogEntry) => void;
  initialStep?: ModalStep;
  initialTimestamp?: Date;
  foodPrefill?: FoodPrefill;
  symptomPrefill?: SymptomPrefill;
  initialFood?: FoodItem;
  editingSymptom?: SymptomTimelineEntry | null;
}

function symptomPrefillKey(prefill?: SymptomPrefill): string {
  if (!prefill) return "new";
  return `${prefill.feeling}|${prefill.location}|${prefill.intensity}|${prefill.timestamp.toISOString()}`;
}

function SheetRow({
  Icon,
  title,
  subtitle,
  onPress,
  last,
}: {
  Icon: LucideIcon;
  title: string;
  subtitle: string;
  onPress?: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      className={`flex-row items-center gap-4 py-5 ${last ? "" : "border-b border-remetra-line-subtle"}`}
      style={({ pressed }) => ({ opacity: pressed && onPress ? 0.6 : 1 })}
    >
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-remetra-line-subtle">
        <Icon size={18} color="#3b2a24" strokeWidth={1.5} />
      </View>
      <View className="flex-1">
        <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">{title}</Text>
        <Text className="mt-0.5 font-figtree text-[13px] text-remetra-text-secondary">{subtitle}</Text>
      </View>
      <ChevronRight size={20} color="#6e5a50" strokeWidth={1.5} />
    </Pressable>
  );
}

const LogEntryModal: React.FC<LogEntryModalProps> = ({
  visible,
  onClose,
  onLogEntry,
  initialStep,
  initialTimestamp,
  foodPrefill,
  symptomPrefill,
  initialFood,
  editingSymptom,
}) => {
  const navigation = useAppNavigation();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<ModalStep>(initialStep ?? "select_type");
  const [openSnapshot, setOpenSnapshot] = useState({ visible, initialStep });

  if (visible !== openSnapshot.visible || initialStep !== openSnapshot.initialStep) {
    setOpenSnapshot({ visible, initialStep });
    if (visible) setStep(initialStep ?? "select_type");
  }

  // Slide the panel up; the Modal's fade handles the dim backdrop.
  const [slide] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (visible) {
      slide.setValue(0);
      Animated.timing(slide, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slide]);
  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [400, 0] });

  const handleClose = () => {
    onClose();
    setTimeout(() => setStep(initialStep ?? "select_type"), 300);
  };

  const handleSubmit = (entry: LogEntry) => {
    onLogEntry(entry);
    handleClose();
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleClose}>
      <KeyboardAvoider>
        <View className="flex-1 justify-end">
          {/* Backdrop sits behind the panel, so it never competes with the ScrollView for touches. */}
          <Pressable
            className="absolute inset-0 bg-black/40"
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <Animated.View
            className="max-h-[85%] w-full rounded-t-3xl bg-white"
            style={{ transform: [{ translateY }], paddingBottom: insets.bottom + 12 }}
          >
            <View className="mb-2 mt-2.5 h-1 w-10 self-center rounded-full bg-remetra-line-subtle" />

            <ScrollView className="px-6" keyboardShouldPersistTaps="handled">
              {step === "select_type" && (
                <View className="pb-2 pt-4">
                  <Text className="mb-4 font-prata text-[36px] leading-[42px] text-remetra-text-primary">
                    What would you like to log?
                  </Text>

                  <SheetRow
                    Icon={Utensils}
                    title="A meal or snack"
                    subtitle="Search, say it, scan or pick a saved meal"
                    onPress={() => {
                      handleClose();
                      setTimeout(() => navigation.navigate("AddFood", { initialTimestamp: initialTimestamp?.toISOString() }), 300);
                    }}
                  />
                  <SheetRow
                    Icon={TriangleAlert}
                    title="A symptom"
                    subtitle="Where it is, what it feels like, how strong"
                    onPress={() => setStep("symptom")}
                  />
                  <SheetRow Icon={Sun} title="How I'm feeling" subtitle="A quick check-in" last />

                  <Pressable onPress={handleClose} accessibilityRole="button" className="mt-4 items-center py-3">
                    <Text className="font-figtree-semibold text-[17px] text-remetra-text-primary">Cancel</Text>
                  </Pressable>
                </View>
              )}

              {step === "food" && (
                <FoodLogForm
                  prefill={foodPrefill}
                  initialFood={initialFood}
                  onSubmit={handleSubmit}
                  onBack={() => setStep("select_type")}
                  onCloseModal={handleClose}
                  initialTimestamp={initialTimestamp}
                />
              )}

              {step === "symptom" && (
                <SymptomLogForm
                  key={editingSymptom?.id ?? symptomPrefillKey(symptomPrefill)}
                  prefill={symptomPrefill}
                  onSubmit={handleSubmit}
                  onCancel={handleClose}
                  initialTimestamp={initialTimestamp}
                  editing={editingSymptom}
                />
              )}

            </ScrollView>
          </Animated.View>
        </View>
      </KeyboardAvoider>
    </Modal>
  );
};

export default LogEntryModal;