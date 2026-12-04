/** "Password updated", then back to Log in with the new password. */
import { AuthScreen, PrimaryButton } from '../../components/auth/AuthKit';
import { useAppNavigation } from '../../navigation/hooks';

export function PasswordUpdatedScreen() {
  const navigation = useAppNavigation();
  return (
    <AuthScreen
      tone="amber"
      centered
      title="Password updated"
      subtitle="You can log in with your new password now."
      actions={
        <PrimaryButton
          label="Log in"
          onPress={() => navigation.reset({ index: 1, routes: [{ name: 'Landing' }, { name: 'Login' }] })}
        />
      }
    />
  );
}
