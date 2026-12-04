/**
 * Voice food logging, as one bottom sheet that moves through the Figma "Logging / Voice, …" states:
 * mic permission → listening → picking out ingredients → review, plus didn't catch that and mic off.
 * The iOS permission alert itself is drawn by the system when we request access.
 */
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, ScrollView, Text, View } from 'react-native';
import {
  getRecordingPermissionsAsync,
  type PermissionResponse,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { ApiError } from '../../api/client';
import { foodLogService } from '../../api/food_log_service';
import { VOICE_PARSE_FAILED, voiceParseService } from '../../api/voice_service';
import { useAuthStore } from '../../store/useAuthStore';
import { useBankStore } from '../../store/bankStore';
import { useUIStore } from '../../store/uiStore';
import { FoodLogEntry } from '../../types/logs';
import {
  BottomSheet,
  HeardCard,
  MicBadge,
  MicHalo,
  SectionTitle,
  SheetButton,
  SheetHeading,
  SolidChip,
  TimeRow,
} from '../sheet/SheetKit';

export type VoiceStep = 'checking' | 'permission' | 'micOff' | 'listening' | 'processing' | 'review' | 'error';

// Messages from voice_service that mean the audio itself was the problem, shown as "Didn't catch that"
const HEARING_PROBLEMS = new Set([VOICE_PARSE_FAILED, "We didn't catch any audio. Try recording again."]);
const DIDNT_CATCH_SUBTITLE = 'It was a little hard to hear. Try again, or type it instead.';

// Bar heights from the Figma waveform, scaled by the live mic level
const WAVE_BARS = [10, 22, 34, 18, 42, 26, 14, 32, 20, 12, 8];
const RECORDING_OPTIONS = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };

interface Props {
  visible: boolean;
  onClose: () => void;
  /** "Type it instead": close the sheet and go back to search */
  onTypeInstead: () => void;
  /** Called after the food log is saved */
  onLogged: (entry: FoodLogEntry) => void;
  initialTimestamp?: Date;
}

export function VoiceLogSheet({ visible, onClose, onTypeInstead, onLogged, initialTimestamp }: Props) {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [step, setStep] = useState<VoiceStep>('checking');
  const [errorText, setErrorText] = useState(DIDNT_CATCH_SUBTITLE);
  const [transcript, setTranscript] = useState('');
  const [name, setName] = useState('');
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [timestamp, setTimestamp] = useState(() => initialTimestamp ?? new Date());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [level, setLevel] = useState(0);
  // Bumped on cancel/close so a parse that finishes late is ignored
  const attempt = useRef(0);

  const startListening = useCallback(async () => {
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setStep('listening');
    } catch {
      setErrorText("Couldn't start the microphone. Try again, or type it instead.");
      setStep('error');
    }
  }, [recorder]);

  // Where to start: listening if access is on, the explainer if we can still ask, else mic off
  const applyPermission = useCallback(
    (permission: PermissionResponse) => {
      if (permission.granted) startListening();
      else setStep(permission.canAskAgain ? 'permission' : 'micOff');
    },
    [startListening]
  );
  const checkPermission = useCallback(
    () => getRecordingPermissionsAsync().then(applyPermission),
    [applyPermission]
  );

  // The parent mounts this sheet each time it opens, so state starts fresh
  useEffect(() => {
    let active = true;
    getRecordingPermissionsAsync().then((permission) => {
      if (active) applyPermission(permission);
    });
    return () => {
      active = false;
    };
  }, [applyPermission]);

  const tryAgain = () => {
    attempt.current += 1;
    setErrorText(DIDNT_CATCH_SUBTITLE);
    setStep('checking');
    checkPermission();
  };

  // Coming back from Settings with access turned on goes straight to listening
  useEffect(() => {
    if (step !== 'micOff') return;
    const sub = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') return;
      const permission = await getRecordingPermissionsAsync();
      if (permission.granted) startListening();
    });
    return () => sub.remove();
  }, [step, startListening]);

  // Live mic level for the waveform
  useEffect(() => {
    if (step !== 'listening') return;
    const timer = setInterval(() => {
      const db = recorder.getStatus().metering;
      // metering is dBFS (about -60 quiet to 0 loud); map to 0..1
      setLevel(db == null ? 0.5 : Math.min(1, Math.max(0, (db + 60) / 60)));
    }, 120);
    return () => clearInterval(timer);
  }, [step, recorder]);

  const stopIfRecording = async () => {
    if (recorder.isRecording) {
      try {
        await recorder.stop();
      } catch {
        // already stopped
      }
    }
  };

  const close = async () => {
    attempt.current += 1;
    await stopIfRecording();
    onClose();
  };

  const typeInstead = async () => {
    attempt.current += 1;
    await stopIfRecording();
    onTypeInstead();
  };

  const allowMicrophone = async () => {
    const permission = await requestRecordingPermissionsAsync();
    if (permission.granted) {
      await startListening();
    } else {
      setStep('micOff');
    }
  };

  const finishListening = async () => {
    const mine = ++attempt.current;
    await stopIfRecording();
    const uri = recorder.uri;
    if (!uri) {
      setErrorText(DIDNT_CATCH_SUBTITLE);
      setStep('error');
      return;
    }
    setStep('processing');
    try {
      const result = await voiceParseService.parseVoice(uri);
      if (mine !== attempt.current) return;
      setTranscript(result.transcript);
      setName(result.name.trim());
      setIngredients(result.ingredients);
      setStep('review');
    } catch (err) {
      if (mine !== attempt.current) return;
      const message = err instanceof ApiError ? err.message : '';
      setErrorText(!message || HEARING_PROBLEMS.has(message) ? DIDNT_CATCH_SUBTITLE : message);
      setStep('error');
    }
  };

  const logIt = async () => {
    setSaving(true);
    setSaveError('');
    const foodName = name || ingredients.join(', ');
    try {
      const foodId = await useBankStore.getState().addFood(foodName, ingredients);
      if (!foodId) throw new Error('food');
      await foodLogService.createFoodLog({
        food_id: foodId,
        quantity: '1 serving(s)',
        timestamp: timestamp.toISOString(),
        username: useAuthStore.getState().user.name ?? '',
      });
      useUIStore.getState().notifyLogCreated();
      onLogged({ type: 'food', foodId, name: foodName, ingredients, servings: 1, timestamp });
    } catch {
      setSaveError("Couldn't log this meal. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={close} fullHeight>
      {step === 'permission' && (
        <Screen
          title="Log meals by voice"
          subtitle="Just say what you ate. Remetra turns it into a log for you."
          primary={{ label: 'Allow microphone', onPress: allowMicrophone }}
          secondary={{ label: 'Not now', onPress: close }}
        >
          <View className="flex-1 items-center gap-6 pt-5">
            <MicHalo />
            <View className="w-full gap-3 rounded-2xl bg-remetra-line-subtle p-4">
              {[
                'Remetra uses your microphone only when you tap Say it.',
                'You can review and change everything before it’s logged.',
                'You can turn microphone access off anytime in Settings.',
              ].map((line) => (
                <View key={line} className="flex-row items-start gap-2.5">
                  <View className="mt-1.5 h-2 w-2 rounded-full bg-remetra-honey" />
                  <Text className="flex-1 font-figtree text-[14px] leading-5 text-remetra-text-primary">{line}</Text>
                </View>
              ))}
            </View>
          </View>
        </Screen>
      )}

      {step === 'micOff' && (
        <Screen
          title="Your microphone is off"
          subtitle="To log by voice, turn on microphone access for Remetra in Settings."
          primary={{ label: 'Open Settings', onPress: () => Linking.openSettings() }}
          secondary={{ label: 'Type it instead', onPress: typeInstead }}
        >
          <View className="flex-1 items-center gap-6 pt-10">
            <MicBadge off />
            <Text className="font-figtree text-[13px] leading-[18px] text-remetra-text-secondary">
              Settings › Remetra › Microphone
            </Text>
          </View>
        </Screen>
      )}

      {step === 'listening' && (
        <Screen
          title="Listening…"
          subtitle="Say what you ate, like you’d tell a friend."
          primary={{ label: 'Done', onPress: finishListening }}
          secondary={{ label: 'Cancel', onPress: close }}
        >
          <View className="flex-1 items-center gap-[22px] pt-7">
            <MicHalo />
            <Waveform level={level} />
            <Text className="w-[290px] text-center font-figtree text-[13px] leading-[18px] text-remetra-text-tertiary">
              Tap Done when you’re finished. Remetra picks out the ingredients for you.
            </Text>
          </View>
        </Screen>
      )}

      {step === 'processing' && (
        <Screen title="Got it" subtitle="Picking out the ingredients…" secondary={{ label: 'Cancel', onPress: close }}>
          <View className="flex-1 gap-3.5 pt-1">
            <SectionTitle>What’s in it</SectionTitle>
            <View className="flex-row flex-wrap gap-2">
              {[
                [92, 1],
                [150, 0.8],
                [96, 0.6],
                [84, 0.45],
                [110, 0.3],
              ].map(([width, opacity]) => (
                <View
                  key={width}
                  className="h-[37px] rounded-full bg-remetra-line-subtle"
                  style={{ width, opacity }}
                />
              ))}
            </View>
            <LoadingDots />
          </View>
        </Screen>
      )}

      {step === 'review' && (
        <Screen
          title={`Log ${name || 'meal'}`}
          subtitle="Here’s what Remetra heard. Change anything that isn’t right."
          primary={{ label: 'Log it', onPress: logIt, loading: saving, disabled: !name && ingredients.length === 0 }}
          secondary={{ label: 'Cancel', onPress: close }}
          fill={false}
        >
          <ScrollView className="flex-shrink" contentContainerClassName="gap-3" showsVerticalScrollIndicator={false}>
            {transcript ? <HeardCard text={transcript} /> : null}
            <View className="gap-2.5">
              <SectionTitle>What’s in it</SectionTitle>
              {ingredients.length > 0 ? (
                <View className="flex-row flex-wrap gap-2">
                  {ingredients.map((item) => (
                    <SolidChip
                      key={item}
                      label={item}
                      selected
                      removable
                      onPress={() => setIngredients((prev) => prev.filter((i) => i !== item))}
                    />
                  ))}
                </View>
              ) : (
                <Text className="font-figtree text-[14px] leading-5 text-remetra-text-tertiary">
                  No ingredients picked out.
                </Text>
              )}
            </View>
            <TimeRow prefix="Eaten around" value={timestamp} onChange={setTimestamp} />
            {saveError ? (
              <Text className="font-figtree text-[14px] leading-5 text-remetra-rose">{saveError}</Text>
            ) : null}
          </ScrollView>
        </Screen>
      )}

      {step === 'error' && (
        <Screen
          title="Didn’t catch that"
          subtitle={errorText}
          primary={{ label: 'Try again', onPress: tryAgain }}
          secondary={{ label: 'Type it instead', onPress: typeInstead }}
        >
          <View className="flex-1 items-center gap-6 pt-10">
            <MicBadge />
            <Text className="w-[230px] text-center font-figtree text-[12px] leading-4 text-remetra-text-tertiary">
              Tip: speak close to your phone, and name each part of the meal.
            </Text>
          </View>
        </Screen>
      )}
    </BottomSheet>
  );
}

type Action = { label: string; onPress: () => void; loading?: boolean; disabled?: boolean };

/** Heading, body and the bottom buttons shared by every voice step */
function Screen({
  title,
  subtitle,
  children,
  primary,
  secondary,
  fill = true,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  primary?: Action;
  secondary: Action;
  /** Push the buttons to the bottom of the sheet; the review step keeps them under the content */
  fill?: boolean;
}) {
  return (
    <View className="flex-1 gap-3">
      <SheetHeading title={title} subtitle={subtitle} />
      {fill ? children : <View className="flex-shrink">{children}</View>}
      <View className={fill ? '' : 'flex-1'}>
        {primary ? <SheetButton {...primary} /> : null}
        <SheetButton label={secondary.label} onPress={secondary.onPress} variant="text" />
      </View>
    </View>
  );
}

function Waveform({ level }: { level: number }) {
  // Quiet room keeps a little movement; loud speech reaches the Figma heights
  const scale = 0.35 + level * 0.65;
  return (
    <View className="h-[42px] flex-row items-center gap-1.5" accessibilityLabel="Recording">
      {WAVE_BARS.map((height, i) => (
        <View
          key={i}
          className="w-[5px] rounded-[3px] bg-remetra-honey"
          style={{ height: Math.max(4, height * scale * (0.85 + 0.3 * Math.abs(Math.sin(i * 1.7 + level * 6)))) }}
        />
      ))}
    </View>
  );
}

function LoadingDots() {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 3, duration: 1200, easing: Easing.linear, useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View className="h-3.5 flex-row items-center gap-[6px]" accessibilityLabel="Loading">
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          className="h-2 w-2 rounded-full bg-remetra-text-tertiary"
          style={{
            // Each dot peaks in turn, matching the Figma dots (1, 0.6, 0.3)
            opacity: pulse.interpolate({
              inputRange: [0, 1, 2, 3],
              outputRange: [0, 1, 2, 3].map((t) => [1, 0.6, 0.3][(i - t + 3) % 3]),
            }),
          }}
        />
      ))}
    </View>
  );
}
