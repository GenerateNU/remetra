/**
 * "You're verified". The account exists but its session isn't active yet; Continue starts it,
 * and the app then switches to onboarding by itself.
 */
import { useState } from 'react';
import { AuthScreen, FieldMessage, PrimaryButton } from '../../components/auth/AuthKit';
import { ApiError } from '../../api/client';
import { useAuthStore } from '../../store/useAuthStore';

export function VerifiedScreen() {
  const finishSignUp = useAuthStore((s) => s.finishSignUp);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const next = async () => {
    setLoading(true);
    setError('');
    try {
      await finishSignUp();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setLoading(false);
    }
  };

  return (
    <AuthScreen
      tone="amber"
      centered
      title="You’re verified"
      subtitle="Next, a few quick questions so Remetra starts in the right place."
      actions={<PrimaryButton label="Continue" onPress={next} loading={loading} />}
    >
      {error ? <FieldMessage error>{error}</FieldMessage> : null}
    </AuthScreen>
  );
}
