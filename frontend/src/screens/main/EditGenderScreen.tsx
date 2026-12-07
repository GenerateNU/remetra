import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { BackgroundGradient } from '../../components/BackgroundGradient';
import { authService } from '../../api/auth_service';
import { useAuthStore } from '../../store/useAuthStore';

export const GENDER_OPTIONS = ['Woman', 'Man', 'Non-binary', 'Prefer not to say'] as const;

export function EditGenderScreen() {
  const navigation = useNavigation();
  const { user, setUserFromMe } = useAuthStore();

  const [selected, setSelected] = useState<string | null>(user.gender);
  const [saving, setSaving] = useState(false);

  // The API takes any string, so a saved value outside the list keeps its own row instead of vanishing
  const options: string[] =
    user.gender && !(GENDER_OPTIONS as readonly string[]).includes(user.gender)
      ? [user.gender, ...GENDER_OPTIONS]
      : [...GENDER_OPTIONS];

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const me = await authService.updateProfile({ gender: selected });
      setUserFromMe(me);
      navigation.goBack();
    } catch {
      Alert.alert('Error', 'Failed to update gender. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="flex-1">
      <BackgroundGradient />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24 }}>
        <View className="bg-white/70 rounded-xl p-4 gap-4">
          <Text className="text-xs font-semibold text-remetra-espresso/80 tracking-[1px]">GENDER</Text>
          <View className="gap-2">
            {options.map((option) => {
              const isSelected = option === selected;
              return (
                <TouchableOpacity
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelected(option)}
                  className={`rounded-xl py-3 px-4 border ${
                    isSelected ? 'bg-remetra-burgundy border-remetra-burgundy' : 'bg-white border-neutral-200'
                  }`}
                >
                  <Text className={isSelected ? 'text-white font-semibold' : 'text-neutral-600'}>{option}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            onPress={handleSave}
            disabled={saving || !selected}
            className={`rounded-xl py-3 items-center ${selected ? 'bg-remetra-burgundy' : 'bg-neutral-300'}`}
          >
            <Text className="text-white font-bold">{saving ? 'Saving...' : 'Save'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
