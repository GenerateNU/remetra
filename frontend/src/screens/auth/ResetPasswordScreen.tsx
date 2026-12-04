/** "Choose a new password": the emailed code plus the new password, on one screen. */
import { useState } from 'react';
import { View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import {
  AuthScreen,
  CODE_LENGTH,
  CodeInput,
  FieldMessage,
  PrimaryButton,
  TextButton,
  TextField,
  passwordError,
  useResendTimer,
} from '../../components/auth/AuthKit';
import { AuthFlowError, clerkResendResetCode, clerkResetPassword } from '../../auth/clerkSession';
import { useAppNavigation } from '../../navigation/hooks';
import type { AuthStackParamList } from '../../navigation/stacks/AuthStack';

const GENERIC = 'Something went wrong. Please try again.';

export function ResetPasswordScreen() {
  const navigation = useAppNavigation();
  const { identifier } = useRoute<RouteProp<AuthStackParamList, 'ResetPassword'>>().params;
  const { secondsLeft, canResend, restart } = useResendTimer();
  // A username doesn't tell us the address, so only name it when they typed an email
  const sentTo = identifier.includes('@') ? identifier : 'the email on your account';

  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codeError, setCodeError] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const codeProblem = code.length < CODE_LENGTH ? 'Enter all 6 digits.' : '';
    const passwordProblem = passwordError(password) ?? '';
    setCodeError(codeProblem);
    setPasswordMessage(passwordProblem);
    if (codeProblem || passwordProblem) return;

    setLoading(true);
    try {
      await clerkResetPassword(code, password);
      navigation.reset({ index: 1, routes: [{ name: 'Landing' }, { name: 'PasswordUpdated' }] });
    } catch (err) {
      if (err instanceof AuthFlowError && err.field === 'password') setPasswordMessage(err.message);
      else setCodeError(err instanceof AuthFlowError ? err.message : GENERIC);
      setLoading(false);
    }
  };

  const resend = async () => {
    setCodeError('');
    setCode('');
    try {
      await clerkResendResetCode();
      restart();
    } catch (err) {
      setCodeError(err instanceof AuthFlowError ? err.message : GENERIC);
    }
  };

  return (
    <AuthScreen
      tone="peach"
      title="Choose a new password"
      subtitle={`Enter the code we sent to ${sentTo}, then pick a new password.`}
      onBack={() => navigation.goBack()}
      actions={
        <>
          <PrimaryButton label="Reset password" onPress={submit} loading={loading} />
          <TextButton
            label={canResend ? 'Resend code' : `Resend code in ${secondsLeft}s`}
            onPress={resend}
            disabled={!canResend}
          />
        </>
      }
    >
      <View className="gap-6">
        <CodeInput
          value={code}
          onChange={(next) => {
            setCode(next);
            if (codeError) setCodeError('');
          }}
          error={Boolean(codeError)}
        />
        {codeError ? <FieldMessage error>{codeError}</FieldMessage> : null}
        <TextField
          label="New password"
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            if (passwordMessage) setPasswordMessage('');
          }}
          error={passwordMessage || undefined}
          hint="Minimum of 8 characters."
          secure
          autoComplete="password-new"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={submit}
        />
      </View>
    </AuthScreen>
  );
}
