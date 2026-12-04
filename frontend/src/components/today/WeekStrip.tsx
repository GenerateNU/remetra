import { Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { parseDayKey } from '../../utils/dayKey';
import { SectionTitle, TodayCard } from './TodayParts';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

type DotKind = 'logged' | 'missed' | 'before' | 'today' | 'future';

const DOT_STYLE: Record<DotKind, string> = {
  logged: 'bg-remetra-ink',
  missed: 'border-[0.5px] border-dashed border-remetra-oat-line',
  before: 'bg-remetra-oat',
  today: 'border-[0.5px] border-remetra-text-primary bg-white',
  future: 'border-[0.5px] border-remetra-line-subtle',
};

const A11Y_STATE: Record<DotKind, string> = {
  logged: 'logged',
  missed: 'nothing logged',
  before: 'nothing logged',
  today: 'nothing logged yet',
  future: 'upcoming',
};

interface Props {
  days: string[]; // Sunday to Saturday, from weekOf()
  today: string;
  loggedDays: Set<string>;
  /** False on day one, when every past day is from before the user joined. */
  loggedBefore: boolean;
  label: string;
}

function kindOf(day: string, today: string, logged: boolean, loggedBefore: boolean): DotKind {
  if (logged) return 'logged';
  if (day === today) return 'today';
  if (day > today) return 'future';
  return loggedBefore ? 'missed' : 'before';
}

/** This week at a glance, one Day dot per day. */
export function WeekStrip({ days, today, loggedDays, loggedBefore, label }: Props) {
  return (
    <TodayCard>
      <View className="flex-row items-center justify-between">
        <SectionTitle>This week</SectionTitle>
        <Text className="font-figtree text-[12px] leading-[16px] text-remetra-text-tertiary">{label}</Text>
      </View>
      <View className="flex-row justify-between">
        {days.map((day, i) => {
          const kind = kindOf(day, today, loggedDays.has(day), loggedBefore);
          const a11yDate = parseDayKey(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
          return (
            <View
              key={day}
              accessible
              accessibilityLabel={`${a11yDate}${day === today ? ', today' : ''}, ${A11Y_STATE[kind]}`}
              className="items-center gap-1.5"
            >
              <View
                testID={kind === 'logged' ? `logged-${day}` : undefined}
                className={`h-9 w-9 items-center justify-center rounded-full ${DOT_STYLE[kind]}`}
              >
                {kind === 'logged' ? (
                  <Check size={16} color="white" strokeWidth={1.75} />
                ) : (
                  <Text
                    className={`font-figtree-semibold text-[14px] leading-[20px] tracking-[0.14px] ${
                      kind === 'today' ? 'text-remetra-text-primary' : 'text-remetra-text-tertiary'
                    }`}
                  >
                    {parseDayKey(day).getDate()}
                  </Text>
                )}
              </View>
              <Text className="font-figtree-semibold text-[12px] leading-[16px] tracking-[0.12px] text-remetra-text-tertiary">
                {WEEKDAYS[i]}
              </Text>
            </View>
          );
        })}
      </View>
    </TodayCard>
  );
}
