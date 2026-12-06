import { getClerkInstance } from '@clerk/expo';
import {
  AuthFlowError,
  clerkResetPassword,
  clerkSignIn,
  clerkStartPasswordReset,
  clerkStartSignUp,
  clerkVerifySignUpEmail,
  toAuthError,
} from '../clerkSession';

jest.mock('@clerk/expo', () => ({ getClerkInstance: jest.fn() }));

const ok = () => jest.fn().mockResolvedValue({ error: null });

const signOut = jest.fn().mockResolvedValue(undefined);
const setActive = jest.fn().mockResolvedValue(undefined);

function mockClerk(sessions: { id: string; status: string }[] = []) {
  const signUp = {
    status: 'missing_requirements',
    reset: ok(),
    password: ok(),
    finalize: ok(),
    verifications: { sendEmailCode: ok(), verifyEmailCode: ok() },
  };
  const signIn = {
    status: 'needs_first_factor',
    reset: ok(),
    password: ok(),
    create: ok(),
    finalize: ok(),
    resetPasswordEmailCode: { sendCode: ok(), verifyCode: ok(), submitPassword: ok() },
  };
  (getClerkInstance as jest.Mock).mockReturnValue({
    signOut,
    setActive,
    session: null,
    client: { sessions, signUp: { __internal_future: signUp }, signIn: { __internal_future: signIn } },
  });
  return { signUp, signIn };
}

describe('log in', () => {
  beforeEach(() => setActive.mockClear());

  test('activates the session Clerk created even though the cleared sign-in reads no status', async () => {
    const { signIn } = mockClerk([{ id: 'sess_new', status: 'active' }]);
    signIn.status = null as unknown as string;
    await expect(clerkSignIn('user', 'pw')).resolves.toBeUndefined();
    expect(setActive).toHaveBeenCalledWith({ session: 'sess_new' });
  });

  test('an accepted password with no session is not a finished login', async () => {
    const { signIn } = mockClerk([]);
    signIn.status = 'needs_second_factor';
    await expect(clerkSignIn('user', 'pw')).rejects.toBeInstanceOf(AuthFlowError);
    expect(setActive).not.toHaveBeenCalled();
  });
});

describe('leftover sessions', () => {
  beforeEach(() => signOut.mockClear());

  test('are signed out before logging in, so Clerk does not answer session_exists', async () => {
    mockClerk([{ id: 'sess_old', status: 'active' }]);
    await clerkSignIn('user', 'pw').catch(() => undefined);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('are signed out before a password reset', async () => {
    mockClerk([{ id: 'sess_old', status: 'active' }]);
    await clerkStartPasswordReset('user');
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('nothing is signed out when there are none', async () => {
    mockClerk([]);
    await clerkStartPasswordReset('user');
    expect(signOut).not.toHaveBeenCalled();
  });

  test('session_exists is not reported as a wrong password', () => {
    const error = toAuthError({ errors: [{ code: 'session_exists' }] }, 'sign-in');
    expect(error.failure).toBe('other');
    expect(error.message).toMatch(/already signed in/);
  });
});

describe('toAuthError', () => {
  test('a taken email goes under the email field', () => {
    const error = toAuthError({ errors: [{ code: 'form_identifier_exists', meta: { paramName: 'email_address' } }] }, 'sign-up');
    expect(error).toMatchObject({ field: 'email', failure: 'email_taken', message: 'There’s already an account with this email.' });
  });

  test('a taken username goes under the username field', () => {
    const error = toAuthError({ code: 'form_identifier_exists', meta: { paramName: 'username' } }, 'sign-up');
    expect(error).toMatchObject({ field: 'username', failure: 'username_taken' });
  });

  test('a wrong code reads differently for sign-up and reset', () => {
    expect(toAuthError({ code: 'form_code_incorrect' }, 'verify').message).toBe(
      'That code didn’t work. Check the email again or send a new code.'
    );
    expect(toAuthError({ code: 'form_code_incorrect' }, 'reset').message).toBe(
      'That code didn’t work. Check your email or resend it.'
    );
  });

  test('an unknown sign-in failure never says which part was wrong', () => {
    expect(toAuthError({ code: 'something_else' }, 'sign-in')).toMatchObject({
      field: 'password',
      message: 'Incorrect username or password',
    });
  });

  test('password rule failures pass Clerk’s message through', () => {
    const error = toAuthError({ code: 'form_password_pwned', longMessage: 'This password was in a data breach.' }, 'sign-up');
    expect(error).toMatchObject({ field: 'password', message: 'This password was in a data breach.' });
  });
});

describe('sign up', () => {
  test('starting sends the details, name as metadata, then emails a code', async () => {
    const { signUp } = mockClerk();
    const result = await clerkStartSignUp({ firstName: 'Lok Ye', lastName: 'Young', username: 'lok', email: 'l@x.com', password: 'password1' });
    expect(result).toEqual({ needsCode: true });

    expect(signUp.password).toHaveBeenCalledWith({
      username: 'lok',
      emailAddress: 'l@x.com',
      password: 'password1',
      unsafeMetadata: { firstName: 'Lok Ye', lastName: 'Young' },
    });
    expect(signUp.verifications.sendEmailCode).toHaveBeenCalled();
  });

  test('with email verification off in Clerk, no code is sent', async () => {
    const { signUp } = mockClerk();
    signUp.password.mockImplementation(async () => {
      signUp.status = 'complete';
      return { error: null };
    });
    const result = await clerkStartSignUp({ firstName: 'A', lastName: '', username: 'a_1', email: 'a@x.com', password: 'password1' });
    expect(result).toEqual({ needsCode: false });
    expect(signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
  });

  test('a rejected sign-up never sends a code', async () => {
    const { signUp } = mockClerk();
    signUp.password.mockResolvedValue({ error: { code: 'form_identifier_exists', meta: { paramName: 'email_address' } } });

    await expect(
      clerkStartSignUp({ firstName: 'A', lastName: '', username: 'a_1', email: 'a@x.com', password: 'password1' })
    ).rejects.toMatchObject({ failure: 'email_taken' });
    expect(signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
  });

  test('skips the email code when Clerk already created a session (email verification off)', async () => {
    // Clerk clears the sign-up (status null) once it completes, but leaves an active session behind
    const { signUp } = mockClerk([{ id: 'sess_1', status: 'active' }]);
    signUp.status = null as unknown as string;

    await expect(
      clerkStartSignUp({ firstName: 'A', lastName: 'B', username: 'ab', email: 'a@b.co', password: 'password1' })
    ).resolves.toEqual({ needsCode: false });
    expect(signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
  });

  test('a verified code that leaves sign-up incomplete still fails', async () => {
    const { signUp } = mockClerk();
    await expect(clerkVerifySignUpEmail('123456')).rejects.toBeInstanceOf(AuthFlowError);

    signUp.status = 'complete';
    await expect(clerkVerifySignUpEmail('123456')).resolves.toBeUndefined();
    expect(signUp.verifications.verifyEmailCode).toHaveBeenCalledWith({ code: '123456' });
  });
});

describe('log in', () => {
  test('a wrong password shows under the password field', async () => {
    const { signIn } = mockClerk();
    signIn.password.mockResolvedValue({ error: { code: 'form_password_incorrect' } });

    await expect(clerkSignIn('lok', 'nope')).rejects.toMatchObject({ field: 'password', failure: 'wrong_password' });
    expect(signIn.finalize).not.toHaveBeenCalled();
  });

  test('a complete sign-in is finalized', async () => {
    const { signIn } = mockClerk();
    signIn.status = 'complete';
    await clerkSignIn('lok', 'password1');
    expect(signIn.finalize).toHaveBeenCalled();
  });
});

describe('forgot password', () => {
  test('starting looks up the account and emails a reset code', async () => {
    const { signIn } = mockClerk();
    await clerkStartPasswordReset('lok');
    expect(signIn.create).toHaveBeenCalledWith({ identifier: 'lok' });
    expect(signIn.resetPasswordEmailCode.sendCode).toHaveBeenCalled();
  });

  test('an unknown account is reported on the identifier field', async () => {
    const { signIn } = mockClerk();
    signIn.create.mockResolvedValue({ error: { code: 'form_identifier_not_found' } });
    await expect(clerkStartPasswordReset('ghost')).rejects.toMatchObject({ field: 'identifier', failure: 'not_found' });
  });

  test('resetting checks the code before saving the password', async () => {
    const { signIn } = mockClerk();
    signIn.resetPasswordEmailCode.verifyCode.mockResolvedValue({ error: { code: 'form_code_incorrect' } });

    await expect(clerkResetPassword('000000', 'newpassword')).rejects.toMatchObject({ field: 'code' });
    expect(signIn.resetPasswordEmailCode.submitPassword).not.toHaveBeenCalled();

    signIn.resetPasswordEmailCode.verifyCode.mockResolvedValue({ error: null });
    await clerkResetPassword('123456', 'newpassword');
    expect(signIn.resetPasswordEmailCode.submitPassword).toHaveBeenCalledWith({
      password: 'newpassword',
      signOutOfOtherSessions: true,
    });
  });
});
