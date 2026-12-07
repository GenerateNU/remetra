import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, type } from './cookbookTheme';
import { LogDateTimePicker } from './LogDateTimePicker';

export function MadeItSheet({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (timestamp: Date) => Promise<void>;
}) {
  const [timestamp, setTimestamp] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(timestamp);
    } catch {
      setError('Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <Text style={[type.titleMedium, { marginBottom: 16 }]}>When did you eat?</Text>

          <LogDateTimePicker value={timestamp} onChange={setTimestamp} />

          {error ? <Text style={[type.bodySmall, { color: colors.triggerText, marginTop: 8 }]}>{error}</Text> : null}

          <TouchableOpacity onPress={handleSave} disabled={saving} style={styles.primary}>
            <Text style={type.button}>{saving ? 'Saving…' : 'Save'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} style={styles.textButton}>
            <Text style={type.label}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 34,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 9999,
    backgroundColor: colors.borderDefault,
    marginBottom: 16,
  },
  primary: {
    height: 52,
    borderRadius: 9999,
    backgroundColor: colors.buttonPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  textButton: { height: 36, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});