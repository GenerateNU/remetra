/** Sign up, step 3: "Check your email". Enter the 6-digit code Clerk sent. */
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
} from '../../components/auth/AuthKit';
import { useResendTimer } from '../../components/auth/useResendTimer';
import { AuthFlowError, authMessage, clerkResendSignUpCode, clerkVerifySignUpEmail } from '../../auth/clerkSession';
import { useAppNavigation } from '../../navigation/hooks';
import type { AuthStackParamList } from '../../navigation/stacks/AuthStack';

export function VerifyEmailScreen() {
  const navigation = useAppNavigation();
  const { email } = useRoute<RouteProp<AuthStackParamList, 'VerifyEmail'>>().params;
  const { secondsLeft, canResend, restart } = useResendTimer();

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [wrongCode, setWrongCode] = useState(false);
  const [notice, setNotice] = useState('');
  const [verifying, setVerifying] = useState(false);

  const verify = async () => {
    if (code.length < CODE_LENGTH) {
      setError('Enter all 6 digits.');
      return;
    }
    setVerifying(true);
    try {
      await clerkVerifySignUpEmail(code);
      navigation.navigate('Verified');
    } catch (err) {
      const isCode = err instanceof AuthFlowError && err.field === 'code';
      setWrongCode(isCode);
      setError(authMessage(err));
    } finally {
      setVerifying(false);
    }
  };

  const resend = async () => {
    setError('');
    setWrongCode(false);
    setCode('');
    try {
      await clerkResendSignUpCode();
      setNotice('We sent a new code.');
      restart();
    } catch (err) {
      setError(authMessage(err));
    }
  };

  const footer = error ? (
    <FieldMessage error>{error}</FieldMessage>
  ) : canResend ? (
    <View className="flex-row items-center gap-2">
      <FieldMessage>Didn’t get it?</FieldMessage>
      <TextButton small label="Resend code" onPress={resend} />
    </View>
  ) : (
    <FieldMessage>
      {notice ? `${notice} ` : ''}Didn’t get it? Resend in {secondsLeft}s.
    </FieldMessage>
  );

  return (
    <AuthScreen
      tone="rose"
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${email}. Enter it below to verify your account.`}
      onBack={() => navigation.goBack()}
      actions={
        <>
          <PrimaryButton label="Verify email" onPress={verify} loading={verifying} />
          {wrongCode && canResend ? <TextButton label="Send a new code" onPress={resend} /> : null}
        </>
      }
    >
      <CodeInput
        value={code}
        onChange={(next) => {
          setCode(next);
          if (error) {
            setError('');
            setWrongCode(false);
          }
        }}
        error={wrongCode}
      />
      {footer}
    </AuthScreen>
  );
}
