import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { TodayScreen } from '../screens/main/TodayScreen';
import { CookbookScreen } from '../screens/main/CookbookScreen';
import { WeeklyResultsScreen } from '../screens/main/WeeklyResultsScreen';
import { ProfileScreen } from '../screens/main/ProfileScreen';
import LogEntryModal from '../components/LogEntryModal';
import { useOpenLogOnScan } from '../hooks/useOpenLogOnScan';
import { useUIStore } from '../store/uiStore';
import type { LogEntry } from '../types/logs';
import { TodayTabBar } from './TodayTabBar';

export type MainTabParamList = {
  Today: undefined;
  Cookbook: undefined;
  Insights: undefined;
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
        foodPrefill={foodLogStart && 'prefill' in foodLogStart ? foodLogStart.prefill : undefined}
      />

      <Tab.Navigator initialRouteName="Today" tabBar={(props) => <TodayTabBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Today" component={TodayScreen} />
        <Tab.Screen name="Cookbook" component={CookbookScreen} />
        <Tab.Screen name="Insights" component={WeeklyResultsScreen} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
      </Tab.Navigator>
    </>
  );
}
