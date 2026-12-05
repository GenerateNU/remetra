import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { HistoryScreen } from '../screens/main/HistoryScreen';
import { CookbookScreen } from '../screens/main/CookbookScreen';
import { AnalysisScreen } from '../screens/main/AnalysisScreen';
import { ProfileScreen } from '../screens/main/ProfileScreen';
import LogEntryModal from '../components/LogEntryModal';
import { useUIStore } from '../store/uiStore';
import { FloatingTabBar } from './FloatingTabBar';

// Route names stay History and Analysis so existing navigate() calls keep working;
// the tab bar shows them as Today and Insights.
export type MainTabParamList = {
  History: undefined;
  Cookbook: undefined;
  Analysis: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<MainTabParamList>();

const renderTabBar = (props: React.ComponentProps<typeof FloatingTabBar>) => <FloatingTabBar {...props} />;

export function MainTabs() {
  const { showLogModal, closeLogModal, initialLogType, initialLogTimestamp } = useUIStore();

  return (
    <>
      <LogEntryModal
        visible={showLogModal}
        onClose={closeLogModal}
        onLogEntry={closeLogModal}
        initialStep={initialLogType ?? 'select_type'}
        initialTimestamp={initialLogTimestamp}
      />

      <Tab.Navigator tabBar={renderTabBar} screenOptions={{ headerShown: false }}>
        <Tab.Screen name="History" component={HistoryScreen} />
        <Tab.Screen name="Cookbook" component={CookbookScreen} />
        <Tab.Screen name="Analysis" component={AnalysisScreen} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
      </Tab.Navigator>
    </>
  );
}
