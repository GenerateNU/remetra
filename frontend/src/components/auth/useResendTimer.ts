import { useCallback, useEffect, useState } from 'react';

export const RESEND_SECONDS = 60;

/**
 * Seconds left before another code can be sent. Starts counting as soon as the screen opens,
 * since a code was just sent; call `restart()` after each resend.
 */
export function useResendTimer(seconds: number = RESEND_SECONDS) {
  const [deadline, setDeadline] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    // Counts from the deadline, not tick by tick, so a backgrounded app still comes back correct
    const id = setInterval(() => {
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(next);
      if (next === 0) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [deadline]);

  const restart = useCallback(() => {
    setDeadline(Date.now() + seconds * 1000);
    setLeft(seconds);
  }, [seconds]);

  return { secondsLeft: left, canResend: left <= 0, restart };
}
