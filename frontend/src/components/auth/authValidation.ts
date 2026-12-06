const MIN_PASSWORD_LENGTH = 8;
const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function usernameError(username: string): string | undefined {
  const value = username.trim();
  if (!value) return 'Enter a username.';
  if (value.length < 3) return 'Use at least 3 characters.';
  if (!USERNAME_PATTERN.test(value)) return 'Use only letters, numbers and underscores.';
  return undefined;
}

export function emailError(email: string): string | undefined {
  return EMAIL_PATTERN.test(email.trim()) ? undefined : 'Enter a full email address, like name@example.com.';
}

export function passwordError(password: string): string | undefined {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  return undefined;
}
