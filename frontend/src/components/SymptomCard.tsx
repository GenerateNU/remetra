import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SymptomTimelineEntry } from '../types/timeline';
import { EditSymptomSheet, SymptomEditResult } from './EditSymptomSheet';
import { formatTime, intensityBgCls, intensityHex } from './TimelineCardHelpers';

export function SymptomCard({
  entry,
  onUpdate,
  onChanged,
}: {
  entry: SymptomTimelineEntry;
  onUpdate: (updated: Partial<SymptomTimelineEntry>) => void;
  /** The log was replaced or deleted, so the day needs refetching */
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const intensity = entry.intensity;

  const handleDone = (result: SymptomEditResult) => {
    setEditing(false);
    if (result.kind === 'updated') onUpdate(result.patch);
    else onChanged();
  };

  const intHex = intensityHex(intensity);
  const intBgCls = intensityBgCls(intensity);

  return (
    <View
      className="rounded-xl mb-2.5 overflow-hidden"
      style={{ backgroundColor: '#FBF0F2', borderLeftWidth: 4, borderLeftColor: intHex }}
    >
      <TouchableOpacity
        onPress={() => setEditing(true)}
        accessibilityRole="button"
        accessibilityHint="Opens the edit symptom sheet"
        activeOpacity={0.7}
        className="p-3.5"
      >
        <View className="flex-row justify-between items-start">
          <View className="flex-1">
            <View className="flex-row items-center gap-1.5 mb-1">
              <Text style={{ fontSize: 16, fontWeight: '600', color: '#7B3B4E' }}>{entry.name}</Text>
            </View>
            <View className="flex-row items-center gap-2 mb-0.5">
              <View className={`${intBgCls} rounded-[10px] px-2 py-0.5`}>
                <Text className="text-white text-xs font-semibold">
                  Intensity {entry.intensity}/10
                </Text>
              </View>
              {entry.duration ? (
                <Text style={{ fontSize: 12, color: '#9E7080' }}>{entry.duration} min</Text>
              ) : null}
            </View>
            {entry.location ? (
              <Text style={{ fontSize: 12, color: '#9E7080' }}>Location: {entry.location}</Text>
            ) : null}
            {entry.notes ? (
              <Text style={{ fontSize: 12, color: '#9E7080', marginTop: 4, fontStyle: 'italic' }} numberOfLines={1}>
                {entry.notes}
              </Text>
            ) : null}
          </View>
          <View className="items-end gap-1 ml-2">
            <Text style={{ fontSize: 12, color: '#9E7080' }}>{formatTime(entry.timestamp)}</Text>
            <Text style={{ fontSize: 11, color: '#9E7080' }}>Edit</Text>
          </View>
        </View>
      </TouchableOpacity>

      {editing ? (
        <EditSymptomSheet entry={entry} visible onClose={() => setEditing(false)} onDone={handleDone} />
      ) : null}
    </View>
  );
}
