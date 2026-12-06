import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { TodayScreen } from '../screens/main/TodayScreen';
import { CookbookScreen } from '../screens/main/CookbookScreen';
import { HistoryScreen } from '../screens/main/HistoryScreen';
import { AnalysisScreen } from '../screens/main/AnalysisScreen';
import { ProfileScreen } from '../screens/main/ProfileScreen';
import LogEntryModal from '../components/LogEntryModal';
import { useOpenLogOnScan } from '../hooks/useOpenLogOnScan';
import { useUIStore } from '../store/uiStore';
import type { LogEntry } from '../types/logs';
import { TodayTabBar } from './TodayTabBar';

export type MainTabParamList = {
  Today: undefined;
  Cookbook: undefined;
  History: undefined; // shown as "Log"
  Analysis: undefined; // shown as "Insights"
  Profile: undefined;
};

const Tab = createBottomTabNavigator<MainTabParamList>();

export function MainTabs() {
  const { showLogModal, closeLogModal, initialLogType, initialLogTimestamp, foodLogStart, setLastLoggedEntry } =
    useUIStore();
  useOpenLogOnScan();

  const onLogEntry = (entry: LogEntry) => {
    closeLogModal();
    setLastLoggedEntry(entry);
  };

  return (
    <>
      <LogEntryModal
        visible={showLogModal}
        onClose={closeLogModal}
        onLogEntry={onLogEntry}
        initialStep={initialLogType ?? 'select_type'}
        initialTimestamp={initialLogTimestamp}
        initialFood={foodLogStart && 'food' in foodLogStart ? foodLogStart.food : undefined}
        focusFoodNotes={Boolean(foodLogStart && 'food' in foodLogStart && foodLogStart.addExtras)}
        foodPrefill={foodLogStart && 'prefill' in foodLogStart ? foodLogStart.prefill : undefined}
      />

      <Tab.Navigator initialRouteName="Today" tabBar={(props) => <TodayTabBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Today" component={TodayScreen} />
        <Tab.Screen name="Cookbook" component={CookbookScreen} />
        <Tab.Screen name="History" component={HistoryScreen} />
        <Tab.Screen name="Analysis" component={AnalysisScreen} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
      </Tab.Navigator>
    </>
  );
}
