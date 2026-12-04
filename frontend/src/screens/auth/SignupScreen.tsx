/**
 * Sign up, step 2: "Create your login". Username, email and password, then Clerk emails a code
 * and we move on to Check your email.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import {
  AuthScreen,
  EMAIL_PATTERN,
  FieldMessage,
  InfoNote,
  PrimaryButton,
  TextButton,
  TextField,
  passwordError,
  usernameError,
} from '../../components/auth/AuthKit';
import { AuthFlowError, clerkStartSignUp } from '../../auth/clerkSession';
import { useAppNavigation } from '../../navigation/hooks';
import type { AuthStackParamList } from '../../navigation/stacks/AuthStack';

type Errors = Partial<Record<'username' | 'email' | 'password' | 'confirm' | 'general', string>>;

export function SignupScreen() {
  const navigation = useAppNavigation();
  const { firstName, lastName } = useRoute<RouteProp<AuthStackParamList, 'Signup'>>().params;

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [emailTaken, setEmailTaken] = useState(false);
  const [loading, setLoading] = useState(false);

  const clear = (field: keyof Errors) => {
    if (errors[field] || errors.general) setErrors((prev) => ({ ...prev, [field]: undefined, general: undefined }));
    if (field === 'email') setEmailTaken(false);
  };

  const validate = (): boolean => {
    const next: Errors = {
      username: usernameError(username),
      email: EMAIL_PATTERN.test(email.trim()) ? undefined : 'Enter a full email address, like name@example.com.',
      password: passwordError(password),
      confirm: confirm === password ? undefined : 'Passwords don’t match.',
    };
    setErrors(next);
    return !Object.values(next).some(Boolean);
  };

  const submit = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const { needsCode } = await clerkStartSignUp({
        firstName,
        lastName,
        username: username.trim(),
        email: email.trim(),
        password,
      });
      if (needsCode) navigation.navigate('VerifyEmail', { email: email.trim() });
      else navigation.navigate('Verified');
    } catch (err) {
      if (err instanceof AuthFlowError) {
        if (err.failure === 'email_taken') setEmailTaken(true);
        const field = err.field === 'username' || err.field === 'email' || err.field === 'password' ? err.field : 'general';
        setErrors({ [field]: err.message });
      } else {
        setErrors({ general: 'Something went wrong. Please try again.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const actions = emailTaken ? (
    <>
      <PrimaryButton label="Log in instead" onPress={() => navigation.navigate('Login')} />
      <TextButton
        label="Reset password"
        onPress={() => navigation.navigate('ForgotPassword', { identifier: email.trim() })}
      />
    </>
  ) : (
    <PrimaryButton label="Create account" onPress={submit} loading={loading} />
  );

  return (
    <AuthScreen
      tone="rose"
      title="Create your login"
      subtitle="You’ll use your username and password to log in."
      onBack={() => navigation.goBack()}
      actions={actions}
    >
      <View className="gap-4">
        <TextField
          label="Username"
          value={username}
          onChangeText={(text) => {
            setUsername(text);
            clear('username');
          }}
          error={errors.username}
          autoComplete="username-new"
          textContentType="username"
          autoFocus
        />
        <TextField
          label="Email"
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            clear('email');
          }}
          error={errors.email}
          hint="We’ll send a code here to confirm it’s you."
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            clear('password');
          }}
          error={errors.password}
          hint="Minimum of 8 characters."
          secure
          autoComplete="password-new"
          textContentType="newPassword"
        />
        {emailTaken ? null : (
          <TextField
            label="Confirm password"
            value={confirm}
            onChangeText={(text) => {
              setConfirm(text);
              clear('confirm');
            }}
            error={errors.confirm}
            secure
            autoComplete="password-new"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        )}
      </View>
      {emailTaken ? (
        <InfoNote>Already have an account? Log in instead, or reset your password if you’ve forgotten it.</InfoNote>
      ) : null}
      {errors.general ? <FieldMessage error>{errors.general}</FieldMessage> : null}
    </AuthScreen>
  );
}
