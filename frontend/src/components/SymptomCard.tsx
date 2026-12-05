import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import LogEntryModal from './LogEntryModal';
import { SymptomTimelineEntry } from '../types/timeline';
import { formatTime, intensityBgCls, intensityHex } from './TimelineCardHelpers';

export function SymptomCard({
  entry,
}: {
  entry: SymptomTimelineEntry;
  /** Unused since editing moved to the symptom sheet; kept so HistoryScreen doesn't change. */
  onUpdate?: (updated: Partial<SymptomTimelineEntry>) => void;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <View
      className="rounded-xl mb-2.5 overflow-hidden"
      style={{ backgroundColor: '#FBF0F2', borderLeftWidth: 4, borderLeftColor: intensityHex(entry.intensity) }}
    >
      <TouchableOpacity
        onPress={() => setEditing(true)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${entry.name}`}
        className="p-3.5"
      >
        <View className="flex-row justify-between items-start">
          <View className="flex-1">
            <View className="flex-row items-center gap-1.5 mb-1">
              <Text style={{ fontSize: 16, fontWeight: '600', color: '#7B3B4E' }}>{entry.name}</Text>
            </View>
            <View className="flex-row items-center gap-2 mb-0.5">
              <View className={`${intensityBgCls(entry.intensity)} rounded-[10px] px-2 py-0.5`}>
                <Text className="text-white text-xs font-semibold">Intensity {entry.intensity}/10</Text>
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
            <Text style={{ fontSize: 11, color: '#9E7080' }}>Edit ›</Text>
          </View>
        </View>
      </TouchableOpacity>

      <LogEntryModal
        visible={editing}
        initialStep="symptom"
        initialTimestamp={entry.timestamp}
        editingSymptom={entry}
        onClose={() => setEditing(false)}
        onLogEntry={() => setEditing(false)}
      />
    </View>
  );
}