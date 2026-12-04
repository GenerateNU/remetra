import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LandingScreen } from '../../screens/auth/LandingScreen';
import { SignupNameScreen } from '../../screens/auth/SignupNameScreen';
import { SignupScreen } from '../../screens/auth/SignupScreen';
import { VerifyEmailScreen } from '../../screens/auth/VerifyEmailScreen';
import { VerifiedScreen } from '../../screens/auth/VerifiedScreen';
import { LoginScreen } from '../../screens/auth/LoginScreen';
import { ForgotPasswordScreen } from '../../screens/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../../screens/auth/ResetPasswordScreen';
import { PasswordUpdatedScreen } from '../../screens/auth/PasswordUpdatedScreen';

export type AuthStackParamList = {
  Landing: undefined;
  /** Sign up, step 1: first and last name */
  SignupName: undefined;
  /** Sign up, step 2: username, email and password */
  Signup: { firstName: string; lastName: string };
  VerifyEmail: { email: string };
  Verified: undefined;
  Login: undefined;
  /** `identifier` pre-fills the field, e.g. from "Reset password" after an email is taken */
  ForgotPassword: { identifier?: string } | undefined;
  ResetPassword: { identifier: string };
  PasswordUpdated: undefined;
};

const Stack = createNativeStackNavigator<AuthStackParamList>();

export const AuthStack = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="Landing" component={LandingScreen} />
    <Stack.Screen name="SignupName" component={SignupNameScreen} />
    <Stack.Screen name="Signup" component={SignupScreen} />
    <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
    {/* No swiping back once verified: the account exists, the only way on is Continue */}
    <Stack.Screen name="Verified" component={VerifiedScreen} options={{ gestureEnabled: false }} />
    <Stack.Screen name="Login" component={LoginScreen} />
    <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
    <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
    <Stack.Screen name="PasswordUpdated" component={PasswordUpdatedScreen} options={{ gestureEnabled: false }} />
  </Stack.Navigator>
);
