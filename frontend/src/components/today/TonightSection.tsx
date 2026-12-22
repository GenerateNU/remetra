import { ReactNode, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import Check from '../../assets/dinner/check.svg';
import Lock from '../../assets/dinner/lock.svg';
import { useTonightsDinner } from '../../hooks/useTonightsDinner';
import { useAppNavigation } from '../../navigation/hooks';
import { useAiConsentStore } from '../../store/aiConsentStore';
import { useDinnerStore } from '../../store/dinnerStore';
import { appliedSwaps, madeLabel } from '../../utils/dinner';
import { DinnerCard } from '../DinnerCard';
import { DinnerSwapSheet } from './DinnerSwapSheet';
import { LargeButton, TODAY_COLORS } from './TodayParts';

/** Section title with an optional text action on the right (Figma "Section header"). */
function Header({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View className="flex-row items-center justify-between">
      <Text className="font-prata text-[20px] leading-7 text-remetra-text-primary">{title}</Text>
      {action ? (
        <TouchableOpacity accessibilityRole="button" hitSlop={8} onPress={action.onPress}>
          <Text className="font-figtree-semibold text-[14px] leading-5 tracking-[0.14px] text-remetra-text-primary">
            {action.label}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** White message card for the Not tonight, No ideas and error states (Figma "Message"). */
function Message({ children }: { children: ReactNode }) {
  return <View className="items-start gap-3 rounded-card border-[0.5px] border-remetra-line-subtle bg-white p-5">{children}</View>;
}

function Body({ children }: { children: string }) {
  return <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">{children}</Text>;
}

function Strong({ children }: { children: string }) {
  return <Text className="font-figtree-semibold text-[14px] leading-5 text-remetra-text-primary">{children}</Text>;
}

/**
 * Today's "Need an idea for tonight?" section: tonight's dinner card, or what happened to it
 * (Figma "Today hub", "03 Not tonight", "04 Dinner made", "05 No ideas"), or that it isn't ready yet.
 */
export function TonightSection() {
  const navigation = useAppNavigation();
  const openAiConsent = useAiConsentStore((s) => s.open);
  const { dinner, reason, loading, error, day, reload } = useTonightsDinner();
  const setNotTonight = useDinnerStore((s) => s.setNotTonight);
  const setSwap = useDinnerStore((s) => s.setSwap);
  const [swapping, setSwapping] = useState(false);

  // The states use Figma's plain "Tonight's dinner" header; the idea card has "Need an idea for tonight?"
  const stateHeader = (
    <View className="pl-1 pt-2">
      <Header title="Tonight’s dinner" />
    </View>
  );

  if (day.madeAt && dinner) {
    const swaps = appliedSwaps(dinner.recipe, day.swapsOn).length;
    return (
      <View className="gap-4">
        {stateHeader}
        <View className="flex-row items-center gap-3 rounded-card border-[0.5px] border-remetra-line-subtle bg-white p-4">
          <View className="rounded-full bg-remetra-highlight p-2">
            <Check width={20} height={20} />
          </View>
          <View className="flex-1 gap-1">
            <Strong>{dinner.recipe.title}</Strong>
            <Text className="font-figtree text-[12px] leading-4 text-remetra-text-tertiary">
              {madeLabel(new Date(day.madeAt), swaps)}
            </Text>
          </View>
        </View>
      </View>
    );
  }

  if (day.notTonight) {
    return (
      <View className="gap-4">
        {stateHeader}
        <Message>
          <View className="flex-row items-center gap-2 rounded-full border-[0.5px] border-remetra-line-subtle bg-remetra-oat px-4 py-2">
            <Lock width={16} height={16} />
            <Text className="font-figtree text-[14px] leading-5 text-remetra-text-secondary">Not tonight</Text>
          </View>
          <Body>No problem. Eat whatever you like and add it to tonight’s log.</Body>
          <LargeButton label="Show the ideas again" type="ghost" onPress={() => setNotTonight(false)} />
        </Message>
      </View>
    );
  }

  if (loading) {
    return (
      <View className="gap-3">
        <Header title="Need an idea for tonight?" />
        <Message>
          <View className="w-full items-center py-6">
            <ActivityIndicator color={TODAY_COLORS.textTertiary} accessibilityLabel="Loading tonight’s dinner" />
          </View>
        </Message>
      </View>
    );
  }

  if (error && !dinner) {
    return (
      <View className="gap-4">
        {stateHeader}
        <Message>
          <Strong>Couldn’t load tonight’s dinner</Strong>
          <Body>{error}</Body>
          <LargeButton label="Try again" type="ghost" onPress={reload} />
        </Message>
      </View>
    );
  }

  if (!dinner && reason === 'no_ai_consent') {
    return (
      <View className="gap-4">
        {stateHeader}
        <Message>
          <Strong>Dinner ideas use AI</Strong>
          <Body>Turn on AI features and we’ll put together an idea for tonight.</Body>
          <LargeButton label="Turn on AI features" type="ghost" onPress={openAiConsent} />
        </Message>
      </View>
    );
  }

  if (!dinner && reason !== 'excluded') {
    // The backend is still writing today's dinner; the store checks back on its own
    return (
      <View className="gap-4">
        {stateHeader}
        <Message>
          <Strong>Tonight’s dinner is on its way</Strong>
          <Body>We’re putting together today’s idea. It should be ready soon.</Body>
          <LargeButton label="Check again" type="ghost" onPress={reload} />
        </Message>
      </View>
    );
  }

  if (!dinner) {
    return (
      <View className="gap-4">
        {stateHeader}
        <Message>
          <Strong>No ideas fit today</Strong>
          <Body>Every idea for today includes something you’ve excluded. Eat whatever you like and add it to tonight’s log.</Body>
          <LargeButton
            label="Review what you’ve excluded"
            type="ghost"
            onPress={() => navigation.navigate('EditFoods', { kind: 'avoid' })}
          />
        </Message>
      </View>
    );
  }

  return (
    <View className="gap-3">
      <Header
        title="Need an idea for tonight?"
        // The Cookbook tab; Today is a tab screen, so this switches tabs
        action={{ label: 'Cookbook', onPress: () => navigation.navigate('Cookbook') }}
      />
      <DinnerCard
        recipe={dinner.recipe}
        onOpen={() => navigation.navigate('TonightsDinner')}
        onMakeThis={() => navigation.navigate('Cook', { tonight: true })}
        onSwap={() => setSwapping(true)}
        onNotTonight={() => setNotTonight(true)}
      />
      <DinnerSwapSheet
        visible={swapping}
        swaps={dinner.recipe.swaps ?? []}
        swapsOn={day.swapsOn}
        onChange={setSwap}
        onClose={() => setSwapping(false)}
      />
    </View>
  );
}
