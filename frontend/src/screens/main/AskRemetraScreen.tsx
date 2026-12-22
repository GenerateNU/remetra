import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, ScrollView, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DawnWash } from '../../components/DawnWash';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';
import LogEntryModal from '../../components/LogEntryModal';
import type { FoodPrefill } from '../../components/FoodLogForm';
import type { SymptomPrefill } from '../../components/SymptomLogForm';
import { AskStart } from '../../components/ask/AskStart';
import { AskToast } from '../../components/ask/AskToast';
import { AskTopBar } from '../../components/ask/AskTopBar';
import { Attachment, AssistantBubble, TypingBubble, UserBubble } from '../../components/ask/ChatBubble';
import { Composer } from '../../components/ask/Composer';
import { SuggestionChips } from '../../components/ask/SuggestionChips';
import { ThreadMarkerRow } from '../../components/ask/ThreadMarkerRow';
import { ChatCardView } from '../../components/ask/cards/ChatCardView';
import { useAskFonts } from '../../components/ask/useAskFonts';
import { useAppNavigation } from '../../navigation/hooks';
import type { MainStackParamList } from '../../navigation/stacks/MainStack';
import { useAuthStore } from '../../store/useAuthStore';
import { draftIngredients, useChatStore } from '../../store/useChatStore';
import type { ThreadItem } from '../../types/chat';
import { mealOfDay } from '../../utils/todayHub';

type DraftEdit =
  | { kind: 'food'; id: string; prefill: FoodPrefill }
  | { kind: 'symptom'; id: string; prefill: SymptomPrefill };

const TOP_BAR_HEIGHT = 62;

export function AskRemetraScreen() {
  const navigation = useAppNavigation();
  const entry = useRoute<RouteProp<MainStackParamList, 'AskRemetra'>>().params?.entry;
  const insets = useSafeAreaInsets();
  const fontsReady = useAskFonts();
  // The name they gave at sign-up, never the username
  const firstName = useAuthStore((state) => state.user.firstName);

  const items = useChatStore((state) => state.items);
  const isReplying = useChatStore((state) => state.isReplying);
  const toast = useChatStore((state) => state.toast);
  const start = useChatStore((state) => state.start);
  const send = useChatStore((state) => state.send);
  const markDraftSaved = useChatStore((state) => state.markDraftSaved);
  const markSymptomSaved = useChatStore((state) => state.markSymptomSaved);
  const dismissToast = useChatStore((state) => state.dismissToast);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const [editing, setEditing] = useState<DraftEdit | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    start(entry);
  }, [entry, start]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const editDraft = useCallback(
    (id: string) => {
      const item = items.find((candidate) => candidate.id === id);
      if (item?.type !== 'card' || item.card.type !== 'draft_food') return;
      const { food, loggedAt, ingredients } = item.card;
      setEditing({
        kind: 'food',
        id,
        prefill: { name: food, ingredients: draftIngredients(food, ingredients), timestamp: new Date(loggedAt) },
      });
    },
    [items]
  );

  const editSymptom = useCallback(
    (id: string) => {
      const item = items.find((candidate) => candidate.id === id);
      if (item?.type !== 'card' || item.card.type !== 'symptom_entry') return;
      const { feeling, where, intensity, startedAt } = item.card;
      setEditing({
        kind: 'symptom',
        id,
        prefill: { feeling, location: where, intensity, timestamp: new Date(startedAt) },
      });
    },
    [items]
  );

  const waitingForWeekly = entry === 'weekly_update' && items.length === 0;
  const isStart = items.length === 0 && !waitingForWeekly;
  // The greeting and starter chips stay at the top of a normal chat so a user can go back and pick
  // another; a chat opened from the weekly update starts with that update instead.
  const showStarters = entry !== 'weekly_update';
  const hasUser = items.some((item) => item.type === 'user');

  const renderItem = (item: ThreadItem) => {
    switch (item.type) {
      case 'marker':
        return <ThreadMarkerRow key={item.id} marker={item.marker} />;
      case 'user':
        return <UserBubble key={item.id} text={item.text} />;
      case 'text':
        return <AssistantBubble key={item.id} text={item.text} />;
      case 'card':
        return (
          <Attachment key={item.id}>
            <ChatCardView item={item} onEditDraft={editDraft} onEditSymptom={editSymptom} />
          </Attachment>
        );
      case 'suggestions':
        return (
          <Attachment key={item.id}>
            <SuggestionChips
              items={item.items}
              onSelect={(text) => void send(text)}
              disabled={isReplying}
              surface={hasUser ? 'solid' : 'glass'}
            />
          </Attachment>
        );
    }
  };

  if (!fontsReady) {
    return (
      <View className="flex-1 items-center justify-center bg-remetra-sheet">
        <ActivityIndicator color="#b5582f" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-remetra-sheet">
      <DawnWash />
      <KeyboardAvoider style={{ paddingTop: insets.top }}>
        <AskTopBar title="Ask Remetra" onBack={() => navigation.goBack()} />
        <ScrollView
          ref={scrollRef}
          className="flex-1"
          contentContainerStyle={{
            flexGrow: 1,
            gap: 12,
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 12,
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => !isStart && scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {showStarters && (
            <AskStart name={firstName} onSend={(text) => void send(text)} disabled={isReplying} />
          )}
          {items.map(renderItem)}
          {(isReplying || waitingForWeekly) && <TypingBubble />}
        </ScrollView>
        <View className="gap-2 px-2 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
          {!keyboardOpen && (
            <Text className="text-center font-figtree text-[12px] leading-4 text-remetra-text-tertiary">
              Answers use only your own logs. For medical questions, talk to your clinician.
            </Text>
          )}
          <Composer
            placeholder="Message"
            disabled={isReplying || waitingForWeekly}
            onSend={(text) => void send(text)}
          />
        </View>
      </KeyboardAvoider>

      {toast && (
        <AskToast
          key={toast.id}
          message={toast.message}
          top={insets.top + TOP_BAR_HEIGHT + 8}
          onDismiss={dismissToast}
        />
      )}

      <LogEntryModal
        visible={editing !== null}
        initialStep={editing?.kind === 'symptom' ? 'symptom' : 'food'}
        foodPrefill={editing?.kind === 'food' ? editing.prefill : undefined}
        symptomPrefill={editing?.kind === 'symptom' ? editing.prefill : undefined}
        onClose={() => setEditing(null)}
        onLogEntry={(logged) => {
          if (!editing) return;
          if (editing.kind === 'food' && logged.type === 'food') {
            markDraftSaved(editing.id, {
              food: logged.name,
              // The time may have changed in the form, so the meal label follows it
              meal: mealOfDay(logged.timestamp),
              loggedAt: logged.timestamp.toISOString(),
              ingredients: logged.ingredients,
            });
          }
          if (editing.kind === 'symptom' && logged.type === 'symptom') {
            markSymptomSaved(editing.id, {
              feeling: logged.sensation || logged.name,
              where: logged.location,
              intensity: logged.intensity,
              startedAt: logged.timestamp.toISOString(),
            });
          }
        }}
      />
    </View>
  );
}
