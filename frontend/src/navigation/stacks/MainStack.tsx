import React, { useEffect, useState } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MainTabs } from '../MainTabs';
import { useUIStore } from '../../store/uiStore';
import { BarcodeScannerScreen } from '../../components/BarcodeScannerScreen';
import { CorrelationsScreen } from '../../screens/main/CorrelationsScreen';
import { SymptomsOverTimeScreen } from '../../screens/main/SymptomsOverTimeScreen';
import { AboutScreen } from '../../screens/main/AboutScreen';
import { EditWeightScreen } from '../../screens/main/EditWeightScreen';
import { EditConditionsScreen } from '../../screens/main/EditConditionsScreen';
import { EditMedicationsScreen } from '../../screens/main/EditMedicationsScreen';
import { AskRemetraScreen } from '../../screens/main/AskRemetraScreen';
import { NotificationSettingsScreen } from '../../screens/main/NotificationSettingsScreen';
import { EditFoodsScreen, type FoodListKind } from '../../screens/main/EditFoodsScreen';
import { CookbookScreen } from '../../screens/main/CookbookScreen';
import { RecipeDetailScreen } from '../../screens/main/RecipeDetailScreen';
import { CookScreen } from '../../screens/main/CookScreen';
import type { AskEntry } from '../../types/chat';
import { EditTimezoneScreen } from '../../screens/main/EditTimezoneScreen';
import { EditDobScreen } from '../../screens/main/EditDobScreen';
import { EditGenderScreen } from '../../screens/main/EditGenderScreen';
import { AddFoodScreen } from '../../screens/main/AddFoodScreen';
import { FoodDetailsScreen } from '../../screens/main/FoodDetailsScreen';
import { LogHistoryScreen } from '../../screens/main/LogHistoryScreen';
import { TonightsDinnerScreen } from '../../screens/main/TonightsDinnerScreen';
import type { MealSlot } from '../../components/MealSlotPicker';
import type { ScanReturn } from '../../store/bankStore';

export type MainStackParamList = {
  Tabs: undefined;
  BarcodeScanner: { returnTo?: ScanReturn } | undefined;
  Correlations: { initialSymptomId?: string } | undefined;
  AskRemetra: { entry?: AskEntry } | undefined;
  SymptomsOverTime: undefined;
  About: undefined;
  EditWeight: undefined;
  EditConditions: undefined;
  EditMedications: undefined;
  EditTimezone: undefined;
  EditDob: undefined;
  EditGender: undefined;
  NotificationSettings: undefined;
  EditFoods: { kind: FoodListKind };
  Cookbook: undefined;
  RecipeDetail: { recipeId: string };
  Cook: { recipeId?: string; tonight?: boolean } | undefined;
  AddFood: { initialTimestamp?: string } | undefined;
  LogHistory: undefined;
  TonightsDinner: undefined;
  FoodDetails: {
    name: string;
    ingredients: string[];
    foodId?: string;
    initialTimestamp?: string;
    slot?: MealSlot;
    editLogId?: string;
    quantity?: string | null;
  };
};

const Stack = createNativeStackNavigator<MainStackParamList>();

export const MainStack = () => {
  const [initialRouteName] = useState<keyof MainStackParamList>(() =>
    useUIStore.getState().openDinnerOnEnter ? 'TonightsDinner' : 'Tabs'
  );

  useEffect(() => {
    useUIStore.getState().setOpenDinnerOnEnter(false);
  }, []);

  return (
    <Stack.Navigator initialRouteName={initialRouteName} screenOptions={{ headerShown: false, gestureEnabled: false }}>
      <Stack.Screen name="Tabs" component={MainTabs} />
      <Stack.Screen name="TonightsDinner" component={TonightsDinnerScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="BarcodeScanner" component={BarcodeScannerScreen} />
      <Stack.Screen name="AddFood" component={AddFoodScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="FoodDetails" component={FoodDetailsScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="LogHistory" component={LogHistoryScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="Correlations" component={CorrelationsScreen} />
      <Stack.Screen name="AskRemetra" component={AskRemetraScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="SymptomsOverTime" component={SymptomsOverTimeScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="NotificationSettings" component={NotificationSettingsScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="EditFoods" component={EditFoodsScreen} options={{ gestureEnabled: true }} />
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
      <Stack.Screen
        name="EditDob"
        component={EditDobScreen}
        options={{ headerShown: true, headerBackTitle: 'Back', title: 'Edit Date of Birth', gestureEnabled: true }}
      />
      <Stack.Screen
        name="EditGender"
        component={EditGenderScreen}
        options={{ headerShown: true, headerBackTitle: 'Back', title: 'Edit Gender', gestureEnabled: true }}
      />
      <Stack.Screen name="Cookbook" component={CookbookScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="RecipeDetail" component={RecipeDetailScreen} options={{ gestureEnabled: true }} />
      <Stack.Screen name="Cook" component={CookScreen} options={{ gestureEnabled: true }} />
    </Stack.Navigator>
  );
};
