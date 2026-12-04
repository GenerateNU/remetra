import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SignupNameScreen } from '../SignupNameScreen';
import { SignupScreen } from '../SignupScreen';
import { VerifyEmailScreen } from '../VerifyEmailScreen';
import { VerifiedScreen } from '../VerifiedScreen';
import { LoginScreen } from '../LoginScreen';
import { ForgotPasswordScreen } from '../ForgotPasswordScreen';
import { ResetPasswordScreen } from '../ResetPasswordScreen';
import * as clerk from '../../../auth/clerkSession';
import { useAuthStore } from '../../../store/useAuthStore';

const mockNavigate = jest.fn();
const mockReset = jest.fn();
let mockParams: Record<string, unknown> | undefined;

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useRoute: () => ({ params: mockParams }) }));
jest.mock('../../../navigation/hooks', () => ({
  useAppNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), reset: mockReset }),
}));
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../components/KeyboardAvoider', () => ({
  KeyboardAwareScrollView: ({ children }: { children: React.ReactNode }) => children,
}));
// The real AuthFlowError is used below; keep the real Clerk SDK (and its open MessagePort) out
jest.mock('@clerk/expo', () => ({ getClerkInstance: jest.fn() }));
jest.mock('../../../auth/clerkSession', () => {
  const actual = jest.requireActual('../../../auth/clerkSession');
  return {
    AuthFlowError: actual.AuthFlowError,
    clerkSignIn: jest.fn(),
    clerkSignOut: jest.fn(),
    clerkStartSignUp: jest.fn(),
    clerkResendSignUpCode: jest.fn(),
    clerkVerifySignUpEmail: jest.fn(),
    clerkFinishSignUp: jest.fn(),
    clerkStartPasswordReset: jest.fn(),
    clerkResendResetCode: jest.fn(),
    clerkResetPassword: jest.fn(),
  };
});

const { AuthFlowError } = jest.requireActual('../../../auth/clerkSession') as typeof clerk;
const mocked = clerk as jest.Mocked<typeof clerk>;
const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const press = (label: string) => fireEvent.press(screen.getByRole('button', { name: label }));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = undefined;
});

describe('Name', () => {
  test('needs a first name, then passes both names on', () => {
    render(<SignupNameScreen />);
    press('Continue');
    expect(screen.getByText('Enter your first name.')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();

    type('First name', ' Lok Ye ');
    type('Last name (optional)', 'Young');
    press('Continue');
    expect(mockNavigate).toHaveBeenCalledWith('Signup', { firstName: 'Lok Ye', lastName: 'Young' });
  });
});

describe('Create your login', () => {
  beforeEach(() => {
    mockParams = { firstName: 'Lok Ye', lastName: '' };
  });

  const fill = (overrides: Partial<Record<string, string>> = {}) => {
    const values = { Username: 'lokye', Email: 'lok@remetra.app', Password: 'password1', 'Confirm password': 'password1', ...overrides };
    Object.entries(values).forEach(([label, text]) => type(label, text));
  };

  test('shows each problem under its field and sends nothing', () => {
    render(<SignupScreen />);
    fill({ Username: 'a!', Email: 'nicole@remetra', Password: 'short', 'Confirm password': 'other' });
    press('Create account');

    expect(screen.getByText('Use at least 3 characters.')).toBeTruthy();
    expect(screen.getByText('Enter a full email address, like name@example.com.')).toBeTruthy();
    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy();
    expect(screen.getByText('Passwords don’t match.')).toBeTruthy();
    expect(mocked.clerkStartSignUp).not.toHaveBeenCalled();
  });

  test('valid details start sign-up and go to Check your email', async () => {
    mocked.clerkStartSignUp.mockResolvedValue({ needsCode: true });
    render(<SignupScreen />);
    fill();
    press('Create account');

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('VerifyEmail', { email: 'lok@remetra.app' }));
    expect(mocked.clerkStartSignUp).toHaveBeenCalledWith({
      firstName: 'Lok Ye',
      lastName: '',
      username: 'lokye',
      email: 'lok@remetra.app',
      password: 'password1',
    });
  });

  test('if Clerk doesn’t ask for a code, it goes straight to You’re verified', async () => {
    mocked.clerkStartSignUp.mockResolvedValue({ needsCode: false });
    render(<SignupScreen />);
    fill();
    press('Create account');
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('Verified'));
  });

  test('an email already in use offers Log in instead and Reset password', async () => {
    mocked.clerkStartSignUp.mockRejectedValue(
      new AuthFlowError('There’s already an account with this email.', 'email', 'email_taken')
    );
    render(<SignupScreen />);
    fill();
    press('Create account');

    expect(await screen.findByText('There’s already an account with this email.')).toBeTruthy();
    press('Reset password');
    expect(mockNavigate).toHaveBeenCalledWith('ForgotPassword', { identifier: 'lok@remetra.app' });
    press('Log in instead');
    expect(mockNavigate).toHaveBeenCalledWith('Login');
  });

  test('a taken username shows under Username', async () => {
    mocked.clerkStartSignUp.mockRejectedValue(new AuthFlowError('That username is taken. Try another.', 'username'));
    render(<SignupScreen />);
    fill();
    press('Create account');
    expect(await screen.findByText('That username is taken. Try another.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeTruthy();
  });
});

describe('Check your email', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockParams = { email: 'lok@remetra.app' };
  });
  afterEach(() => jest.useRealTimers());

  test('names the address and waits before offering a resend', () => {
    render(<VerifyEmailScreen />);
    expect(screen.getByText(/We sent a 6-digit code to lok@remetra.app/)).toBeTruthy();
    expect(screen.getByText(/Resend in 60s/)).toBeTruthy();

    act(() => jest.advanceTimersByTime(60_000));
    press('Resend code');
    expect(mocked.clerkResendSignUpCode).toHaveBeenCalled();
  });

  test('a wrong code shows the error and Send a new code', async () => {
    mocked.clerkVerifySignUpEmail.mockRejectedValue(
      new AuthFlowError('That code didn’t work. Check the email again or send a new code.', 'code', 'wrong_code')
    );
    render(<VerifyEmailScreen />);
    act(() => jest.advanceTimersByTime(60_000));
    type('Verification code', '48 29-13');
    press('Verify email');

    expect(await screen.findByText('That code didn’t work. Check the email again or send a new code.')).toBeTruthy();
    expect(mocked.clerkVerifySignUpEmail).toHaveBeenCalledWith('482913');
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeTruthy();
  });

  test('a right code goes to You’re verified', async () => {
    mocked.clerkVerifySignUpEmail.mockResolvedValue();
    render(<VerifyEmailScreen />);
    type('Verification code', '123456');
    press('Verify email');
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('Verified'));
  });

  test('asks for all six digits first', () => {
    render(<VerifyEmailScreen />);
    type('Verification code', '123');
    press('Verify email');
    expect(screen.getByText('Enter all 6 digits.')).toBeTruthy();
    expect(mocked.clerkVerifySignUpEmail).not.toHaveBeenCalled();
  });
});

describe('You’re verified', () => {
  test('Continue finishes sign-up; a failure says so', async () => {
    const finishSignUp = jest.fn().mockRejectedValueOnce(new AuthFlowError('Something went wrong. Please try again.'));
    useAuthStore.setState({ finishSignUp });
    render(<VerifiedScreen />);

    press('Continue');
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeTruthy();
    press('Continue');
    expect(finishSignUp).toHaveBeenCalledTimes(2);
  });
});

describe('Welcome back', () => {
  test('a wrong password shows under Password', async () => {
    const login = jest.fn().mockRejectedValue(
      new AuthFlowError('That password doesn’t match this username.', 'password', 'wrong_password')
    );
    useAuthStore.setState({ login });
    render(<LoginScreen />);
    type('Username', ' lokye ');
    type('Password', 'wrongpass');
    press('Log in');

    expect(await screen.findByText('That password doesn’t match this username.')).toBeTruthy();
    expect(login).toHaveBeenCalledWith({ username: 'lokye', password: 'wrongpass' });
  });

  test('empty fields are caught before calling Clerk', () => {
    const login = jest.fn();
    useAuthStore.setState({ login });
    render(<LoginScreen />);
    press('Log in');
    expect(screen.getByText('Enter your username.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  test('Forgot password and Sign up go to their screens', () => {
    render(<LoginScreen />);
    type('Username', 'lokye');
    press('Forgot password?');
    expect(mockNavigate).toHaveBeenCalledWith('ForgotPassword', { identifier: 'lokye' });
    press('Sign up');
    expect(mockNavigate).toHaveBeenCalledWith('SignupName');
  });
});

describe('Forgot password', () => {
  test('starts the reset and moves on to the code screen', async () => {
    mocked.clerkStartPasswordReset.mockResolvedValue();
    mockParams = { identifier: 'lok@remetra.app' };
    render(<ForgotPasswordScreen />);
    press('Send reset code');
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('ResetPassword', { identifier: 'lok@remetra.app' }));
  });

  test('an unknown account shows under the field', async () => {
    mocked.clerkStartPasswordReset.mockRejectedValue(
      new AuthFlowError('We couldn’t find an account with that username or email.', 'identifier', 'not_found')
    );
    render(<ForgotPasswordScreen />);
    type('Username or email', 'ghost');
    press('Send reset code');
    expect(await screen.findByText('We couldn’t find an account with that username or email.')).toBeTruthy();
  });
});

describe('Choose a new password', () => {
  beforeEach(() => {
    mockParams = { identifier: 'lokye' };
  });

  test('a username doesn’t pretend to know the address', () => {
    render(<ResetPasswordScreen />);
    expect(screen.getByText('Enter the code we sent to the email on your account, then pick a new password.')).toBeTruthy();
  });

  test('a wrong code shows under the code', async () => {
    mocked.clerkResetPassword.mockRejectedValue(
      new AuthFlowError('That code didn’t work. Check your email or resend it.', 'code', 'wrong_code')
    );
    render(<ResetPasswordScreen />);
    type('Verification code', '482913');
    type('New password', 'newpassword');
    press('Reset password');
    expect(await screen.findByText('That code didn’t work. Check your email or resend it.')).toBeTruthy();
    expect(mockReset).not.toHaveBeenCalled();
  });

  test('success lands on Password updated', async () => {
    mocked.clerkResetPassword.mockResolvedValue();
    render(<ResetPasswordScreen />);
    type('Verification code', '123456');
    type('New password', 'newpassword');
    press('Reset password');

    await waitFor(() =>
      expect(mockReset).toHaveBeenCalledWith({ index: 1, routes: [{ name: 'Landing' }, { name: 'PasswordUpdated' }] })
    );
    expect(mocked.clerkResetPassword).toHaveBeenCalledWith('123456', 'newpassword');
  });
});
