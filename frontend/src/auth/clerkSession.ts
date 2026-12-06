/**
 * Every Clerk call the login and sign-up screens make.
 *
 * Sign up: clerkStartSignUp → clerkVerifySignUpEmail (6-digit code, if Clerk asks for one) →
 * clerkFinishSignUp.
 * Finishing is a separate step so the "You're verified" screen can show before Clerk's new
 * session swaps the app over to onboarding.
 *
 * Forgot password: clerkStartPasswordReset → clerkResetPassword (code + new password). The user
 * then logs in again with the new password.
 *
 * Failures throw AuthFlowError, which says which field to show the message under.
 */
import { getClerkInstance } from '@clerk/expo';
import { ApiError } from '../api/client';

export type AuthField = 'username' | 'email' | 'password' | 'code' | 'identifier' | 'general';

export class AuthFlowError extends ApiError {
  constructor(
    message: string,
    readonly field: AuthField = 'general',
    /** True when sign-up failed because the email already has an account. */
    readonly emailTaken = false
  ) {
    super(message);
    this.name = 'AuthFlowError';
  }
}

type ClerkFailure = {
  code?: string;
  message?: string;
  longMessage?: string;
  meta?: { paramName?: string };
  errors?: ClerkFailure[];
};

export const GENERIC_ERROR = 'Something went wrong. Please try again.';

/** The message to show for any error thrown by the auth flow. */
export const authMessage = (err: unknown): string => (err instanceof Error ? err.message : GENERIC_ERROR);

function futureSignIn() {
  const future = getClerkInstance().client?.signIn?.__internal_future;
  if (!future) throw new AuthFlowError(GENERIC_ERROR);
  return future;
}

function futureSignUp() {
  const future = getClerkInstance().client?.signUp?.__internal_future;
  if (!future) throw new AuthFlowError(GENERIC_ERROR);
  return future;
}

// Clerk API errors carry a list; the first entry has the specific code
const first = (error: ClerkFailure): ClerkFailure => error.errors?.[0] ?? error;

/** Turns a Clerk error into the message and field the screens show. */
export function toAuthError(raw: ClerkFailure, flow: 'sign-in' | 'sign-up' | 'verify' | 'reset'): AuthFlowError {
  const error = first(raw);
  const code = error.code ?? '';
  const param = error.meta?.paramName ?? '';

  if (code === 'session_exists') {
    return new AuthFlowError('You’re already signed in on this device. Close and reopen the app, then try again.');
  }
  if (code === 'form_identifier_exists') {
    return param === 'username'
      ? new AuthFlowError('That username is taken. Try another.', 'username')
      : new AuthFlowError('There’s already an account with this email.', 'email', true);
  }
  if (code === 'form_code_incorrect' || code === 'verification_failed') {
    const message =
      flow === 'reset'
        ? 'That code didn’t work. Check your email or resend it.'
        : 'That code didn’t work. Check the email again or send a new code.';
    return new AuthFlowError(message, 'code');
  }
  if (code === 'verification_expired') {
    return new AuthFlowError('That code has expired. Send a new one.', 'code');
  }
  if (code === 'form_password_incorrect') {
    return new AuthFlowError('That password doesn’t match this username.', 'password');
  }
  if (code === 'form_identifier_not_found') {
    return flow === 'reset'
      ? new AuthFlowError('We couldn’t find an account with that username or email.', 'identifier')
      : new AuthFlowError('We couldn’t find an account with that username.', 'username');
  }
  if (code.startsWith('form_password') || param === 'password') {
    return new AuthFlowError(error.longMessage || error.message || 'Choose a different password.', 'password');
  }
  if (param === 'email_address') {
    return new AuthFlowError(error.longMessage || 'Enter a full email address, like name@example.com.', 'email');
  }
  if (param === 'username') {
    return new AuthFlowError(error.longMessage || 'Choose a different username.', 'username');
  }
  if (flow === 'sign-in') {
    return new AuthFlowError('Incorrect username or password', 'password');
  }
  return new AuthFlowError(error.longMessage || error.message || GENERIC_ERROR);
}

/**
 * The session Clerk created when a sign-up or sign-in completed. Clerk clears the sign-up/sign-in
 * object once it finishes (status and createdSessionId read null), so fall back to the client's
 * active session.
 */
function createdSessionId(): string | null {
  const clerk = getClerkInstance();
  return (
    clerk.client?.signUp?.createdSessionId ??
    clerk.client?.signIn?.createdSessionId ??
    clerk.client?.sessions?.find((s) => s.status === 'active')?.id ??
    null
  );
}

/**
 * Clerk refuses to start a sign-in, sign-up or reset while the device still holds a session, even
 * one the app doesn't count as signed in (e.g. left behind by a sign-up that never reached
 * Continue). The app only shows these screens when it isn't signed in, so drop any leftovers.
 */
async function dropLeftoverSessions(): Promise<void> {
  const clerk = getClerkInstance();
  if (clerk.session || !clerk.client?.sessions?.length) return;
  try {
    await clerk.signOut();
  } catch {
    // Best effort: if it fails, the next Clerk call reports session_exists and the user sees that
  }
}

async function run(step: Promise<{ error: ClerkFailure | null }>, flow: Parameters<typeof toAuthError>[1]) {
  const { error } = await step;
  if (error) {
    throw toAuthError(error, flow);
  }
}

// ---- Log in ----

export async function clerkSignIn(username: string, password: string): Promise<void> {
  await dropLeftoverSessions();
  await futureSignIn().reset();
  await run(futureSignIn().password({ identifier: username, password }), 'sign-in');
  if (futureSignIn().status === 'complete') {
    await run(futureSignIn().finalize(), 'sign-in');
    return;
  }
  // Clerk clears the sign-in once it completes, so status can read null even though the password
  // was accepted and a session now exists. Activate that session; finalize() needs the id that
  // was cleared. Anything else (e.g. a second factor is needed) is not a finished login.
  const sessionId = createdSessionId();
  if (!sessionId) {
    throw new AuthFlowError('Incorrect username or password', 'password');
  }
  await getClerkInstance().setActive({ session: sessionId });
}

// ---- Sign up ----

export interface SignUpDetails {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
}

/**
 * Creates the sign-up and, if Clerk wants the email confirmed, emails a 6-digit code.
 * Returns whether a code was sent. When email verification is turned off in the Clerk dashboard,
 * the sign-up is already complete and there's no code to enter.
 */
export async function clerkStartSignUp(details: SignUpDetails): Promise<{ needsCode: boolean }> {
  await dropLeftoverSessions();
  await futureSignUp().reset();
  await run(
    // Fetched again after each step: Clerk swaps in a new sign-up object as the flow moves on
    futureSignUp().password({
      username: details.username,
      emailAddress: details.email,
      password: details.password,
      // Clerk's first/last name fields only work if they're turned on in the dashboard, so the
      // name rides along as metadata instead and can't block sign-up.
      unsafeMetadata: { firstName: details.firstName, lastName: details.lastName },
    }),
    'sign-up'
  );
  // Email verification off: the sign-up (and its session) already exist, so there's no code to send
  if (futureSignUp().status === 'complete' || createdSessionId()) return { needsCode: false };
  await run(futureSignUp().verifications.sendEmailCode(), 'sign-up');
  return { needsCode: true };
}

export async function clerkResendSignUpCode(): Promise<void> {
  await run(futureSignUp().verifications.sendEmailCode(), 'verify');
}

export async function clerkVerifySignUpEmail(code: string): Promise<void> {
  await run(futureSignUp().verifications.verifyEmailCode({ code }), 'verify');
  if (futureSignUp().status !== 'complete' && !createdSessionId()) throw new AuthFlowError(GENERIC_ERROR);
}

/** Starts the new account's session. The app then moves on to onboarding by itself. */
export async function clerkFinishSignUp(): Promise<void> {
  const sessionId = createdSessionId();
  if (!sessionId) throw new AuthFlowError(GENERIC_ERROR);
  // setActive directly: finalize() needs signUp.createdSessionId, which Clerk has already cleared
  await getClerkInstance().setActive({ session: sessionId });
}

// ---- Forgot password ----

/** Emails a reset code to the account with this username or email. */
export async function clerkStartPasswordReset(identifier: string): Promise<void> {
  await dropLeftoverSessions();
  await futureSignIn().reset();
  await run(futureSignIn().create({ identifier }), 'reset');
  await run(futureSignIn().resetPasswordEmailCode.sendCode(), 'reset');
}

export async function clerkResendResetCode(): Promise<void> {
  await run(futureSignIn().resetPasswordEmailCode.sendCode(), 'reset');
}

/** Checks the code and saves the new password. Doesn't sign in; the user logs in afterwards. */
export async function clerkResetPassword(code: string, password: string): Promise<void> {
  await run(futureSignIn().resetPasswordEmailCode.verifyCode({ code }), 'reset');
  await run(
    futureSignIn().resetPasswordEmailCode.submitPassword({ password, signOutOfOtherSessions: true }),
    'reset'
  );
  await futureSignIn().reset();
}

export async function clerkSignOut(): Promise<void> {
  await getClerkInstance().signOut();
}
