import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { BackgroundGradient } from '../../components/BackgroundGradient';
import { authService } from '../../api/auth_service';
import { useAuthStore } from '../../store/useAuthStore';
import { TIMEZONE_CHOICES, deviceTimeZone } from '../../utils/timezone';

export function EditTimezoneScreen() {
  const navigation = useNavigation();
  const { user, setUserFromMe } = useAuthStore();

  const device = deviceTimeZone();
  const [selected, setSelected] = useState<string>(user.timezone ?? device);
  const [saving, setSaving] = useState(false);

  // Rows outside the list: a saved zone keeps its own row, and the device zone is always
  // offered (so a user who moved can correct a saved zone), saved first.
  const inList = (zone: string) => TIMEZONE_CHOICES.some((c) => c.zone === zone);
  const extras: { zone: string; label: string }[] = [];
  if (user.timezone && !inList(user.timezone)) {
    extras.push({ zone: user.timezone, label: user.timezone });
  }
  if (!inList(device) && device !== user.timezone) {
    extras.push({ zone: device, label: `This device: ${device}` });
  }
  const options: { zone: string; label: string; showZone?: boolean }[] = [
    ...extras,
    ...TIMEZONE_CHOICES.map((c) => ({ ...c, showZone: true })),
  ];

  const handleSave = async () => {
    setSaving(true);
    try {
      const me = await authService.updateProfile({ timezone: selected });
      setUserFromMe(me);
      navigation.goBack();
    } catch {
      Alert.alert('Error', 'Failed to update timezone. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="flex-1">
      <BackgroundGradient />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24 }}>
        <View className="bg-white/70 rounded-xl p-4 gap-4">
          <Text className="text-xs font-semibold text-remetra-espresso/80 tracking-[1px]">
            TIMEZONE
          </Text>
          <View className="gap-2">
            {options.map(({ zone, label, showZone }) => {
              const isSelected = zone === selected;
              return (
                <TouchableOpacity
                  key={zone}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelected(zone)}
                  className={`rounded-xl py-3 px-4 border ${
                    isSelected
                      ? 'bg-remetra-burgundy border-remetra-burgundy'
                      : 'bg-white border-neutral-200'
                  }`}
                >
                  <Text className={isSelected ? 'text-white font-semibold' : 'text-neutral-600'}>
                    {label}
                  </Text>
                  {showZone && (
                    <Text className={isSelected ? 'text-white/80 text-xs' : 'text-neutral-400 text-xs'}>
                      {zone}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            onPress={handleSave}
            disabled={saving}
            className="bg-remetra-burgundy rounded-xl py-3 items-center"
          >
            <Text className="text-white font-bold">
              {saving ? 'Saving...' : 'Save'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
