/**
 * Shows the AI consent sheet. Mounted once at the root of the app.
 *
 * It opens by itself once per launch for a signed-in, onboarded user who hasn't agreed yet: right after
 * onboarding for a new user, and on the next launch for everyone else. Not for someone who turned AI off in Profile. It also opens when the backend refuses
 * an AI request for lack of consent, and when a screen calls useAiConsentStore.open().
 */
import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/expo';
import { authService } from '../../api/auth_service';
import { setOnAiConsentRequired } from '../../api/client';
import { useAiConsentStore } from '../../store/aiConsentStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useDinnerStore } from '../../store/dinnerStore';
import { AiConsentSheet } from './AiConsentSheet';

const SAVE_ERROR = 'Couldn’t save your choice. Check your connection and try again.';

export function AiConsentGate() {
  const { isSignedIn } = useAuth();
  const onboarded = useAuthStore((s) => s.hasCompletedOnboarding);
  const signingIn = useAuthStore((s) => s.isSigningIn);
  const consentedAt = useAuthStore((s) => s.user.aiConsentAt);
  const { visible, promptedThisLaunch, turnedOff, open, close, markPrompted, setTurnedOff } = useAiConsentStore();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = Boolean(isSignedIn) && onboarded && !signingIn;

  useEffect(() => {
    setOnAiConsentRequired(() => useAiConsentStore.getState().open());
    return () => setOnAiConsentRequired(null);
  }, []);

  useEffect(() => {
    if (ready && !consentedAt && !promptedThisLaunch && !turnedOff) {
      markPrompted();
      open();
    }
  }, [ready, consentedAt, promptedThisLaunch, turnedOff, markPrompted, open]);

  // Signing out hides it; the next user is asked on their own
  useEffect(() => {
    if (!ready && visible) close();
  }, [ready, visible, close]);

  const agree = async () => {
    setSaving(true);
    setError(null);
    try {
      const me = await authService.giveAiConsent();
      useAuthStore.getState().setUserFromMe(me);
      setTurnedOff(false);
      close();
      // Tonight's dinner isn't written without consent; ask again now that it can be
      if (useDinnerStore.getState().reason === 'no_ai_consent') void useDinnerStore.getState().loadDinner();
    } catch {
      setError(SAVE_ERROR);
    } finally {
      setSaving(false);
    }
  };

  const notNow = () => {
    setError(null);
    close();
  };

  return <AiConsentSheet visible={visible && ready} saving={saving} error={error} onAgree={agree} onNotNow={notNow} />;
}
