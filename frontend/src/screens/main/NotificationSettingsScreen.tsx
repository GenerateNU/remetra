/** Figma "Profile / Notifications": which reminders Remetra sends, and when the evening one comes. */
import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Bell, Clock, Leaf, Sun, type LucideIcon } from 'lucide-react-native';
import { BackButton, Card, ListRow, PillButton, Sky } from '../../components/profile/ProfileKit';
import { CheckInTestPanel } from '../../components/profile/CheckInTestPanel';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { NotificationKey, useNotificationPrefsStore } from '../../store/notificationPrefsStore';
import { useAppNavigation } from '../../navigation/hooks';

const ROWS: { key: NotificationKey; Icon: LucideIcon; title: string; detail: string }[] = [
  { key: 'quickCheckIns', Icon: Sun, title: 'Quick check-ins', detail: 'A one-tap “how are you feeling” on your lock screen' },
  { key: 'eveningLog', Icon: Bell, title: 'Evening log reminder', detail: 'A nudge to finish today’s log' },
  { key: 'weeklyUpdate', Icon: Leaf, title: 'Weekly update', detail: 'When your Sunday insights are ready' },
  { key: 'messages', Icon: Bell, title: 'Messages from Remetra', detail: 'When Remetra has something worth sharing' },
];

export function formatReminderTime(hour: number, minute: number): string {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function NotificationSettingsScreen() {
  const fontsReady = useAskFonts();
  const insets = useSafeAreaInsets();
  const navigation = useAppNavigation();
  const enabled = useNotificationPrefsStore((s) => s.enabled);
  const setEnabled = useNotificationPrefsStore((s) => s.setEnabled);
  const reminder = useNotificationPrefsStore((s) => s.eveningReminder);
  const setEveningReminder = useNotificationPrefsStore((s) => s.setEveningReminder);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState(new Date());

  if (!fontsReady) return <View className="flex-1 bg-white" />;

  const openPicker = () => {
    const d = new Date();
    d.setHours(reminder.hour, reminder.minute, 0, 0);
    setDraft(d);
    setPicking(true);
  };

  const save = (date: Date) => {
    setEveningReminder(date.getHours(), date.getMinutes());
    setPicking(false);
  };

  // Android shows its own dialog and reports the choice once; iOS uses a spinner in our sheet
  const onAndroidChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (event.type === 'set' && selected) save(selected);
    else setPicking(false);
  };

  return (
    <View className="flex-1 bg-white">
      <Sky />
      <ScrollView
        contentContainerClassName="gap-5 px-6 pb-16"
        contentContainerStyle={{ paddingTop: insets.top + 8 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="pb-5">
          <BackButton onPress={() => navigation.goBack()} />
        </View>
        <Text accessibilityRole="header" className="font-prata text-[32px] leading-10 text-remetra-text-primary">
          Notifications
        </Text>
        <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">
          Choose what Remetra reminds you about. Gentle, never more than a few a day.
        </Text>

        <Card className="px-4">
          {ROWS.map((row, i) => (
            <ListRow
              key={row.key}
              Icon={row.Icon}
              title={row.title}
              detail={row.detail}
              right={{ kind: 'toggle', value: enabled[row.key], onChange: (v) => setEnabled(row.key, v) }}
              last={i === ROWS.length - 1}
            />
          ))}
        </Card>

        {enabled.eveningLog ? (
          <View className="w-full flex-row items-center gap-2.5 rounded-2xl bg-remetra-line-subtle px-4 py-3.5">
            <Clock size={18} color="#3B2A24" strokeWidth={1.5} />
            <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-primary">
              Evening reminder at {formatReminderTime(reminder.hour, reminder.minute)}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit evening reminder time" onPress={openPicker} hitSlop={8}>
              <Text className="font-figtree-semibold text-[14px] leading-5 tracking-[0.14px] text-remetra-text-primary">Edit</Text>
            </Pressable>
          </View>
        ) : null}

        {__DEV__ ? <CheckInTestPanel /> : null}
      </ScrollView>

      {picking && Platform.OS === 'android' ? (
        <DateTimePicker value={draft} mode="time" display="default" onChange={onAndroidChange} />
      ) : null}

      {Platform.OS !== 'android' ? (
        <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
          <View className="flex-1 justify-end">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => setPicking(false)}
              className="absolute inset-0 bg-black/40"
            />
            <View className="gap-2 rounded-t-[32px] bg-white px-6 pt-5" style={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}>
              <Text className="font-prata text-[20px] leading-7 text-remetra-text-primary">Evening reminder</Text>
              <DateTimePicker
                value={draft}
                mode="time"
                display="spinner"
                onChange={(_, selected) => selected && setDraft(selected)}
                textColor="#3B2A24"
              />
              <PillButton label="Save" onPress={() => save(draft)} />
              <PillButton label="Cancel" variant="text" onPress={() => setPicking(false)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
