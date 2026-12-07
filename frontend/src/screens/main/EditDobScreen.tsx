import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { BackgroundGradient } from '../../components/BackgroundGradient';
import { authService } from '../../api/auth_service';
import { useAuthStore } from '../../store/useAuthStore';

const DEFAULT_DOB = new Date(2000, 0, 1);
const EARLIEST_DOB = new Date(1900, 0, 1);

/** "1994-03-21" → a local Date, or null if it doesn't parse. */
export function parseDob(iso: string | null): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/** A local Date → "1994-03-21", the format the API stores. */
export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function EditDobScreen() {
  const navigation = useNavigation();
  const { user, setUserFromMe } = useAuthStore();

  const [dob, setDob] = useState<Date>(parseDob(user.dob) ?? DEFAULT_DOB);
  const [showAndroidPicker, setShowAndroidPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  // Android shows its own dialog and reports the choice once; iOS keeps a spinner on screen
  const onChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') setShowAndroidPicker(false);
    if (event.type === 'set' && selected) setDob(selected);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const me = await authService.updateProfile({ dob: toIsoDate(dob) });
      setUserFromMe(me);
      navigation.goBack();
    } catch {
      Alert.alert('Error', 'Failed to update date of birth. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const picker = (
    <DateTimePicker
      testID="dob-picker"
      value={dob}
      mode="date"
      display={Platform.OS === 'android' ? 'default' : 'spinner'}
      maximumDate={new Date()}
      minimumDate={EARLIEST_DOB}
      onChange={onChange}
      themeVariant="light"
      textColor="#3B2A24"
    />
  );

  return (
    <View className="flex-1">
      <BackgroundGradient />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24 }}>
        <View className="bg-white/70 rounded-xl p-4 gap-4">
          <Text className="text-xs font-semibold text-remetra-espresso/80 tracking-[1px]">
            DATE OF BIRTH
          </Text>

          {Platform.OS === 'android' ? (
            <>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Choose date of birth"
                onPress={() => setShowAndroidPicker(true)}
                className="bg-white border border-neutral-200 rounded-xl py-3 px-4"
              >
                <Text className="text-neutral-600">
                  {dob.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </Text>
              </TouchableOpacity>
              {showAndroidPicker ? picker : null}
            </>
          ) : (
            picker
          )}

          <TouchableOpacity
            onPress={handleSave}
            disabled={saving}
            className="bg-remetra-burgundy rounded-xl py-3 items-center"
          >
            <Text className="text-white font-bold">{saving ? 'Saving...' : 'Save'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
