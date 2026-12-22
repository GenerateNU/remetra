/**
 * Figma "Profile / Your garden": the user's garden (logging stats), how it grows, their health
 * profile, settings and sign out. Lab results are intentionally left out (not built for this release).
 */
import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Bell, Cake, Globe, Info, Leaf, Pill, Scale, Sparkles, TriangleAlert, User, Utensils, X } from 'lucide-react-native';
import { Card, LargeTopBar, ListRow, PillButton, SectionTitle, Sky } from '../../components/profile/ProfileKit';
import { SignOutSheet } from '../../components/profile/SignOutSheet';
import { AiOffSheet } from '../../components/consent/AiOffSheet';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { PLANT_HEIGHT, PLANT_WIDTH, plantSvg } from '../../assets/profile/plant';
import { algorithmService } from '../../api/algorithm_service';
import { authService } from '../../api/auth_service';
import { foodLogService } from '../../api/food_log_service';
import { ingredientService, IngredientLabelsPayload } from '../../api/ingredient_service';
import { symptomLogService } from '../../api/symptom_log_service';
import { useAiConsentStore } from '../../store/aiConsentStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useUIStore } from '../../store/uiStore';
import { useAppNavigation, useTabBarClearance } from '../../navigation/hooks';
import { timezoneLabel } from '../../utils/timezone';
import { formatPlantedDate, gardenStats, GardenStats, plantStage, summarizeNames } from '../../utils/gardenStats';

/** "1994-03-21" → "Mar 21, 1994" */
export function formatDob(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const GARDEN_STEPS = [
  'Log a day, and it grows. Calm days count as much as hard ones.',
  'Miss a day, and it pauses. There’s no streak to lose, so just pick it back up.',
  'When Remetra learns something new about your body, it blooms.',
];

function Stat({ value, label }: { value: number | null; label: string }) {
  return (
    <View className="items-center gap-0.5" accessible accessibilityLabel={`${value ?? 'Unknown'} ${label}`}>
      {/* Prata's numerals are taller than its 40px line, so give them room or iOS clips the top */}
      <Text className="font-prata text-[32px] leading-[48px] text-remetra-text-primary">{value ?? '–'}</Text>
      <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">{label}</Text>
    </View>
  );
}

function StepRow({ number, text }: { number: number; text: string }) {
  return (
    <View className="w-full flex-row items-start gap-3.5 py-3">
      <View className="h-7 w-7 items-center justify-center rounded-full bg-remetra-line-subtle">
        <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">{number}</Text>
      </View>
      <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-primary">{text}</Text>
    </View>
  );
}

export function ProfileScreen() {
  const fontsReady = useAskFonts();
  const insets = useSafeAreaInsets();
  const tabBarClearance = useTabBarClearance();
  const navigation = useAppNavigation();
  const user = useAuthStore((s) => s.user);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const logout = useAuthStore((s) => s.logout);
  const logVersion = useUIStore((s) => s.logVersion);

  const [stats, setStats] = useState<GardenStats | null>(null);
  const [labels, setLabels] = useState<IngredientLabelsPayload | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [turningOffAi, setTurningOffAi] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const openAiConsent = useAiConsentStore((s) => s.open);

  const closeAiOff = () => {
    setTurningOffAi(false);
    setAiError(null);
  };

  const turnOffAi = async () => {
    setSavingAi(true);
    setAiError(null);
    try {
      const me = await authService.withdrawAiConsent();
      useAuthStore.getState().setUserFromMe(me);
      useAiConsentStore.getState().setTurnedOff(true);
      setTurningOffAi(false);
    } catch {
      setAiError('Couldn’t save your choice. Check your connection and try again.');
    } finally {
      setSavingAi(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Each source loads on its own, so one failing request doesn't blank the whole screen
      refreshProfile().catch(() => {});
      ingredientService
        .getLabels()
        .then((data) => active && setLabels(data))
        .catch(() => {});
      Promise.all([
        foodLogService.getMyFoodLogs(),
        symptomLogService.getMySymptomLogs(),
        algorithmService.getAssociations().catch(() => []),
      ])
        .then(([foodLogs, symptomLogs, associations]) => {
          if (!active) return;
          const timestamps = [...foodLogs, ...symptomLogs].map((log) => log.timestamp);
          setStats(gardenStats(timestamps, associations));
        })
        .catch(() => {});
      return () => {
        active = false;
      };
      // logVersion: reload after a new log is saved from the log modal
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshProfile, logVersion])
  );

  if (!fontsReady) return <View className="flex-1 bg-white" />;

  const planted = formatPlantedDate(user.createdAt);

  return (
    <View className="flex-1 bg-white">
      <Sky />
      <ScrollView
        contentContainerClassName="gap-4 px-4"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: tabBarClearance + 32 }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTopBar
          eyebrow={planted ? `Planted ${planted}, the day you joined` : ''}
          title="Your garden"
          onBell={() => navigation.navigate('NotificationSettings')}
        />

        <Card className="items-center gap-3 px-4 pb-6 pt-8">
          {/* Drawn at full size at every stage so the card keeps its height */}
          <SvgXml
            xml={plantSvg(plantStage(stats?.daysLogged ?? 0), (stats?.insights ?? 0) > 0)}
            width={PLANT_WIDTH}
            height={PLANT_HEIGHT}
            accessibilityLabel="Your plant"
          />
          <View className="w-full flex-row items-center justify-between px-3">
            <Stat value={stats?.daysLogged ?? null} label="days logged" />
            <Stat value={stats?.thisWeek ?? null} label="this week" />
            <Stat value={stats?.insights ?? null} label={stats?.insights === 1 ? 'insight bloomed' : 'insights bloomed'} />
          </View>
        </Card>

        <Card className="gap-1 p-4">
          <SectionTitle>How your garden grows</SectionTitle>
          {GARDEN_STEPS.map((text, i) => (
            <StepRow key={text} number={i + 1} text={text} />
          ))}
        </Card>

        <View className="gap-2">
          <SectionTitle>Your health profile</SectionTitle>
          <Card className="px-4">
            <ListRow
              Icon={Leaf}
              title="Conditions"
              detail={summarizeNames(user.disease) || 'None added'}
              onPress={() => navigation.navigate('EditConditions')}
            />
            <ListRow
              Icon={X}
              title="Foods you avoid"
              detail={summarizeNames(labels?.avoid ?? []) || 'None added'}
              onPress={() => navigation.navigate('EditFoods', { kind: 'avoid' })}
            />
            <ListRow
              Icon={TriangleAlert}
              title="Foods you suspect"
              detail={summarizeNames(labels?.suspect ?? []) || 'None added'}
              onPress={() => navigation.navigate('EditFoods', { kind: 'suspect' })}
            />
            <ListRow
              Icon={Utensils}
              title="Foods you eat"
              detail={summarizeNames(labels?.safe ?? []) || 'None added'}
              onPress={() => navigation.navigate('EditFoods', { kind: 'safe' })}
            />
            <ListRow
              Icon={Pill}
              title="Medications"
              detail={summarizeNames(user.medication) || 'None added'}
              onPress={() => navigation.navigate('EditMedications')}
            />
            <ListRow
              Icon={Scale}
              title="Weight"
              right={{ kind: 'value', text: user.weight != null ? `${user.weight} lbs` : '—' }}
              onPress={() => navigation.navigate('EditWeight')}
            />
            <ListRow
              Icon={Cake}
              title="Date of birth"
              right={{ kind: 'value', text: formatDob(user.dob) || '—' }}
              onPress={() => navigation.navigate('EditDob')}
            />
            <ListRow
              Icon={User}
              title="Gender"
              right={{ kind: 'value', text: user.gender ?? '—' }}
              onPress={() => navigation.navigate('EditGender')}
              last
            />
          </Card>
        </View>

        <View className="gap-2">
          <SectionTitle>Settings</SectionTitle>
          <Card className="px-4">
            <ListRow
              Icon={Bell}
              title="Notifications"
              detail="Check-ins and reminders"
              onPress={() => navigation.navigate('NotificationSettings')}
            />
            <ListRow
              Icon={Globe}
              title="Timezone"
              right={{ kind: 'value', text: timezoneLabel(user.timezone) }}
              onPress={() => navigation.navigate('EditTimezone')}
            />
            <ListRow
              Icon={Sparkles}
              title="AI features"
              detail="Ask Remetra, Say it and dinner ideas"
              right={{
                kind: 'toggle',
                value: Boolean(user.aiConsentAt),
                // Turning on shows what's shared first; turning off asks to confirm
                onChange: (on) => (on ? openAiConsent() : setTurningOffAi(true)),
              }}
            />
            <ListRow
              Icon={Info}
              title="About Remetra"
              detail="Version, terms and privacy"
              onPress={() => navigation.navigate('About')}
              last
            />
          </Card>
        </View>

        <PillButton label="Sign out" variant="text" onPress={() => setSigningOut(true)} />
      </ScrollView>

      <AiOffSheet
        visible={turningOffAi}
        saving={savingAi}
        error={aiError}
        onKeep={closeAiOff}
        onTurnOff={turnOffAi}
      />

      <SignOutSheet
        visible={signingOut}
        onCancel={() => setSigningOut(false)}
        onConfirm={() => {
          setSigningOut(false);
          logout();
        }}
      />
    </View>
  );
}
