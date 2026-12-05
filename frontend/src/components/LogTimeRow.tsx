import { Pressable, Text } from 'react-native';
import { Clock } from 'lucide-react-native';
import { LogDateTimePicker } from './LogDateTimePicker';

function formatTime(date: Date) {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
}

export function formatAround(date: Date, lead = 'Around') {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = formatTime(date);
  if (date.toDateString() === now.toDateString()) return `${lead} ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${lead.toLowerCase()} ${time}`;
  const day = date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return `${day}, ${lead.toLowerCase()} ${time}`;
}

export function TimeRow({
  value,
  onChange,
  lead,
}: {
  value: Date;
  onChange: (date: Date) => void;
  lead?: string;
}) {
  const label = formatAround(value, lead);
  return (
    <LogDateTimePicker
      value={value}
      onChange={onChange}
      renderTrigger={(open) => (
        <Pressable
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={`${label}. Edit time`}
          className="flex-row items-center gap-3 rounded-2xl bg-remetra-line-subtle px-5 py-4"
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <Clock size={20} color="#6e5a50" strokeWidth={1.5} />
          <Text className="flex-1 font-figtree text-[16px] text-remetra-text-primary">{label}</Text>
          <Text className="font-figtree-semibold text-[16px] text-remetra-text-primary">Edit</Text>
        </Pressable>
      )}
    />
  );
}