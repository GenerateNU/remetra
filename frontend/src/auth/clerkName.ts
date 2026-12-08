/**
 * The signed-in person's first name, as they typed it on "What's your name?" at sign-up.
 *
 * Remetra's backend only stores the username, so the name comes from Clerk: sign-up saves it as
 * unsafeMetadata.firstName (see clerkStartSignUp). Clerk's own firstName field is the fallback, in case
 * it's turned on in the dashboard later. Kept out of clerkSession so tests that mock that module don't
 * need to know about it.
 */
import { getClerkInstance } from '@clerk/expo';

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function clerkFirstName(): string | null {
  try {
    const user = getClerkInstance().user;
    if (!user) return null;
    return text(user.unsafeMetadata?.firstName) ?? text(user.firstName);
  } catch {
    // Clerk not loaded (or not available, as in tests): no name, the greeting goes without one
    return null;
  }
}
