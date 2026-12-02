import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MainTabs } from '../MainTabs';
import { BarcodeScannerScreen } from '../../components/BarcodeScannerScreen';
import { CorrelationsScreen } from '../../screens/main/CorrelationsScreen';
import { WeeklyResultsScreen } from '../../screens/main/WeeklyResultsScreen';
import { SymptomsOverTimeScreen } from '../../screens/main/SymptomsOverTimeScreen';
import { AboutScreen } from '../../screens/main/AboutScreen';
import { EditWeightScreen } from '../../screens/main/EditWeightScreen';
import { EditConditionsScreen } from '../../screens/main/EditConditionsScreen';
import { EditMedicationsScreen } from '../../screens/main/EditMedicationsScreen';
import { AskRemetraScreen } from '../../screens/main/AskRemetraScreen';
import type { AskEntry } from '../../types/chat';
import { EditTimezoneScreen } from '../../screens/main/EditTimezoneScreen';
import { WeeklyResultsScreen } from '../../screens/main/WeeklyResultsScreen';

export type MainStackParamList = {
  Tabs: undefined;
  BarcodeScanner: { onScanned?: (food: { name: string; ingredients: string[] }) => void };
  Correlations: { initialSymptomId?: string } | undefined;
  AskRemetra: { entry?: AskEntry } | undefined;
  WeeklyResults: undefined;
  SymptomsOverTime: undefined;
  About: undefined;
  EditWeight: undefined;
  EditConditions: undefined;
  EditMedications: undefined;
  EditTimezone: undefined;
  WeeklyResults: undefined;
};

const Stack = createNativeStackNavigator<MainStackParamList>();

export const MainStack = () => (
  <Stack.Navigator screenOptions={{ headerShown: false, gestureEnabled: false }}>
    <Stack.Screen name="Tabs" component={MainTabs} />
    <Stack.Screen name="BarcodeScanner" component={BarcodeScannerScreen} />
    <Stack.Screen name="Correlations" component={CorrelationsScreen} />
    <Stack.Screen name="AskRemetra" component={AskRemetraScreen} options={{ gestureEnabled: true }} />
    <Stack.Screen name="WeeklyResults" component={WeeklyResultsScreen} options={{ gestureEnabled: true }} />
    <Stack.Screen name="SymptomsOverTime" component={SymptomsOverTimeScreen} options={{ gestureEnabled: true }} />
    <Stack.Screen
      name="About"
      component={AboutScreen}
      options={{ headerShown: true, headerBackTitle: 'Back', title: 'About', gestureEnabled: true }}
    />
    <Stack.Screen
      name="EditWeight"
      component={EditWeightScreen}
      options={{ headerShown: true, headerBackTitle: 'Back', title: 'Edit Weight', gestureEnabled: true }}
    />
    <Stack.Screen
      name="EditConditions"
      component={EditConditionsScreen}
      options={{ headerShown: true, headerBackTitle: 'Back', title: 'Edit Conditions', gestureEnabled: true }}
    />
    <Stack.Screen
      name="EditMedications"
      component={EditMedicationsScreen}
      options={{ headerShown: true, headerBackTitle: 'Back', title: 'Edit Medications', gestureEnabled: true }}
    />
    <Stack.Screen
      name="EditTimezone"
      component={EditTimezoneScreen}
      options={{ headerShown: true, headerBackTitle: 'Back', title: 'Edit Timezone', gestureEnabled: true }}
    />
  </Stack.Navigator>
);
