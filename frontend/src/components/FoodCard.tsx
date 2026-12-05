import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useAppNavigation } from '../navigation/hooks';
import { FoodTimelineEntry } from '../types/timeline';
import { formatTime } from './TimelineCardHelpers';

export function FoodCard({
  entry,
}: {
  entry: FoodTimelineEntry;
  /** Unused since editing moved to Food details; kept so HistoryScreen doesn't change. */
  onUpdate?: (updated: Partial<FoodTimelineEntry>) => void;
}) {
  const navigation = useAppNavigation();

  const openEdit = () =>
    navigation.navigate('FoodDetails', {
      name: entry.name,
      ingredients: entry.ingredients,
      initialTimestamp: entry.timestamp.toISOString(),
      editLogId: entry.id,
      quantity: entry.quantity,
    });

  return (
    <View
      className="rounded-xl mb-2.5 overflow-hidden"
      style={{ backgroundColor: '#FEF0E7', borderLeftWidth: 4, borderLeftColor: '#fca450' /* remetra-orange */ }}
    >
      <TouchableOpacity
        onPress={openEdit}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${entry.name}`}
        className="p-3.5"
      >
        <View className="flex-row justify-between items-start">
          <View className="flex-1">
            <View className="flex-row items-center gap-1.5 mb-1">
              <Text style={{ fontSize: 16, fontWeight: '600', color: '#7C4A1E' }}>{entry.name}</Text>
            </View>
            {entry.quantity ? (
              <Text style={{ fontSize: 13, color: '#A0673A', marginBottom: 2 }}>Qty: {entry.quantity}</Text>
            ) : null}
            {entry.ingredients.length > 0 && (
              <Text style={{ fontSize: 12, color: '#B07850' }} numberOfLines={2}>
                {entry.ingredients.join(', ')}
              </Text>
            )}
            {entry.notes ? (
              <Text style={{ fontSize: 12, color: '#9E7050', marginTop: 4, fontStyle: 'italic' }} numberOfLines={1}>
                {entry.notes}
              </Text>
            ) : null}
          </View>
          <View className="items-end gap-1 ml-2">
            <Text style={{ fontSize: 12, color: '#B07850' }}>{formatTime(entry.timestamp)}</Text>
            <Text style={{ fontSize: 11, color: '#B07850' }}>Edit ›</Text>
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
}