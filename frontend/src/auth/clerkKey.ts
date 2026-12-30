/**
 * Checks the Clerk publishable key the build was made with.
 *
 * The key comes from EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY, which is read from frontend/.env locally. That file
 * is gitignored, so an EAS build only has the key if it is set as an EAS environment variable. Without
 * one, ClerkProvider throws on launch and the app closes.
 *
 * A release build must also use a production key (pk_live_). A development key (pk_test_) points
 * testers at the development Clerk instance, which has its own users and a sign-in cap. Set
 * EXPO_PUBLIC_ALLOW_CLERK_TEST_KEY=true to allow one on purpose, for example in an internal build.
 */

type Options = {
  isDev: boolean;
  allowTestKey: boolean;
};

/** What's wrong with the key, or null when the app can start with it. */
export function clerkKeyProblem(key: string | undefined, { isDev, allowTestKey }: Options): string | null {
  const trimmed = key?.trim();
  if (!trimmed) {
    return 'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is not set for this build.';
  }
  if (!trimmed.startsWith('pk_live_') && !trimmed.startsWith('pk_test_')) {
    return 'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is not a Clerk publishable key.';
  }
  if (!isDev && !allowTestKey && trimmed.startsWith('pk_test_')) {
    return 'This release build uses a Clerk development key (pk_test_). Use the production key (pk_live_).';
  }
  return null;
}
