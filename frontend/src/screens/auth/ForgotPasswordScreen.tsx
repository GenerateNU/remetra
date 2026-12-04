/** "Reset your password": ask for the account, then Clerk emails a reset code. */
import { useState } from 'react';
import { RouteProp, useRoute } from '@react-navigation/native';
import { AuthScreen, PrimaryButton, TextButton, TextField } from '../../components/auth/AuthKit';
import { AuthFlowError, clerkStartPasswordReset } from '../../auth/clerkSession';
import { useAppNavigation } from '../../navigation/hooks';
import type { AuthStackParamList } from '../../navigation/stacks/AuthStack';

export function ForgotPasswordScreen() {
  const navigation = useAppNavigation();
  const params = useRoute<RouteProp<AuthStackParamList, 'ForgotPassword'>>().params;
  const [identifier, setIdentifier] = useState(params?.identifier ?? '');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  const send = async () => {
    const value = identifier.trim();
    if (!value) {
      setError('Enter your username or email.');
      return;
    }
    setLoading(true);
    try {
      await clerkStartPasswordReset(value);
      navigation.navigate('ResetPassword', { identifier: value });
    } catch (err) {
      setError(err instanceof AuthFlowError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScreen
      tone="peach"
      title="Reset your password"
      subtitle="Enter your username or the email you signed up with, and we’ll send you a code to reset it."
      onBack={() => navigation.goBack()}
      actions={
        <>
          <PrimaryButton label="Send reset code" onPress={send} loading={loading} />
          <TextButton label="Back to log in" onPress={() => navigation.navigate('Login')} />
        </>
      }
    >
      <TextField
        label="Username or email"
        value={identifier}
        onChangeText={(text) => {
          setIdentifier(text);
          if (error) setError(undefined);
        }}
        error={error}
        keyboardType="email-address"
        autoComplete="username"
        textContentType="username"
        returnKeyType="send"
        onSubmitEditing={send}
        autoFocus
      />
    </AuthScreen>
  );
}
