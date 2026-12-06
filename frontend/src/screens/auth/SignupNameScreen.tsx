/** Sign up, step 1: "What's your name?" */
import { useState } from 'react';
import { View } from 'react-native';
import { AuthScreen, PrimaryButton, TextField } from '../../components/auth/AuthKit';
import { useAppNavigation } from '../../navigation/hooks';

export function SignupNameScreen() {
  const navigation = useAppNavigation();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [error, setError] = useState<string>();

  const next = () => {
    if (!firstName.trim()) {
      setError('Enter your first name.');
      return;
    }
    navigation.navigate('Signup', { firstName: firstName.trim(), lastName: lastName.trim() });
  };

  return (
    <AuthScreen
      tone="peach"
      title="What’s your name?"
      subtitle="This is how Remetra will greet you."
      onBack={() => navigation.goBack()}
      actions={<PrimaryButton label="Continue" onPress={next} />}
    >
      <View className="mt-2 gap-4">
        <TextField
          label="First name"
          value={firstName}
          onChangeText={(text) => {
            setFirstName(text);
            if (error) setError(undefined);
          }}
          error={error}
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          autoFocus
        />
        <TextField
          label="Last name (optional)"
          value={lastName}
          onChangeText={setLastName}
          autoCapitalize="words"
          autoComplete="family-name"
          textContentType="familyName"
          returnKeyType="done"
          onSubmitEditing={next}
        />
      </View>
    </AuthScreen>
  );
}
