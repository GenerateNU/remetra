/** "Welcome back": log in with username and password. */
import { useState } from 'react';
import { View } from 'react-native';
import {
  AuthScreen,
  FieldMessage,
  LinkLine,
  PrimaryButton,
  TextButton,
  TextField,
} from '../../components/auth/AuthKit';
import { AuthFlowError } from '../../auth/clerkSession';
import { useAuthStore } from '../../store/useAuthStore';
import { useAppNavigation } from '../../navigation/hooks';

type Errors = Partial<Record<'username' | 'password' | 'general', string>>;

export function LoginScreen() {
  const navigation = useAppNavigation();
  const login = useAuthStore((s) => s.login);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const next: Errors = {
      username: username.trim() ? undefined : 'Enter your username.',
      password: password ? undefined : 'Enter your password.',
    };
    setErrors(next);
    if (next.username || next.password) return;

    setLoading(true);
    try {
      await login({ username: username.trim(), password });
    } catch (err) {
      if (err instanceof AuthFlowError && (err.field === 'username' || err.field === 'password')) {
        setErrors({ [err.field]: err.message });
      } else {
        setErrors({ general: err instanceof Error ? err.message : 'Something went wrong. Please try again.' });
      }
      setLoading(false);
    }
  };

  return (
    <AuthScreen
      tone="amber"
      title="Welcome back"
      subtitle="Log in to pick up where you left off."
      onBack={() => navigation.goBack()}
      actions={
        <>
          <PrimaryButton label="Log in" onPress={submit} loading={loading} />
          <LinkLine lead="New to Remetra?" link="Sign up" onPress={() => navigation.navigate('SignupName')} />
        </>
      }
    >
      <View className="gap-3">
        <TextField
          label="Username"
          value={username}
          onChangeText={(text) => {
            setUsername(text);
            if (errors.username || errors.general) setErrors((e) => ({ ...e, username: undefined, general: undefined }));
          }}
          error={errors.username}
          autoComplete="username"
          textContentType="username"
          editable={!loading}
          autoFocus
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            if (errors.password || errors.general) setErrors((e) => ({ ...e, password: undefined, general: undefined }));
          }}
          error={errors.password}
          secure
          autoComplete="password"
          textContentType="password"
          editable={!loading}
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        {errors.general ? <FieldMessage error>{errors.general}</FieldMessage> : null}
        <View className="items-end">
          <TextButton
            small
            label="Forgot password?"
            onPress={() => navigation.navigate('ForgotPassword', { identifier: username.trim() || undefined })}
          />
        </View>
      </View>
    </AuthScreen>
  );
}
