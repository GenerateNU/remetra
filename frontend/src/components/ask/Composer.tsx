import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Send } from 'lucide-react-native';

const COMPOSER_SHADOW = {
  shadowColor: '#63311F',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 4,
};

// Long messages wrap onto new lines and the box grows with them, up to five lines; past that it scrolls.
const MAX_INPUT_HEIGHT = 24 * 5 + 12;

export function Composer({
  placeholder,
  disabled,
  onSend,
}: {
  placeholder: string;
  disabled: boolean;
  onSend: (text: string) => void;
}) {
  const [value, setValue] = useState('');
  const canSend = value.trim().length > 0 && !disabled;

  const submit = () => {
    if (!canSend) return;
    onSend(value);
    setValue('');
  };

  return (
    <View
      className="flex-row items-end gap-2 rounded-[26px] border border-remetra-chip-line bg-white py-2 pl-[18px] pr-2"
      style={COMPOSER_SHADOW}
    >
      <TextInput
        accessibilityLabel="Message Remetra"
        value={value}
        onChangeText={setValue}
        onSubmitEditing={submit}
        placeholder={placeholder}
        placeholderTextColor="#7a7068"
        returnKeyType="send"
        submitBehavior="submit"
        multiline
        maxLength={1000}
        className="flex-1 font-figtree text-[16px] leading-6 text-remetra-text-primary"
        style={{ minHeight: 36, maxHeight: MAX_INPUT_HEIGHT, paddingTop: 6, paddingBottom: 6, textAlignVertical: 'top' }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send"
        accessibilityState={{ disabled: !canSend }}
        disabled={!canSend}
        onPress={submit}
        className={`h-9 w-9 items-center justify-center rounded-full ${canSend ? 'bg-remetra-primary' : 'bg-remetra-line-subtle'}`}
        style={({ pressed }) => ({ opacity: pressed && canSend ? 0.88 : 1 })}
      >
        <Send size={18} color={canSend ? '#ffffff' : '#7a7068'} />
      </Pressable>
    </View>
  );
}
