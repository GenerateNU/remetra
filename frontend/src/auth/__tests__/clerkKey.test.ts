import { clerkKeyProblem } from '../clerkKey';

const release = { isDev: false, allowTestKey: false };
const dev = { isDev: true, allowTestKey: false };

test('a missing or blank key is a problem in every build', () => {
  expect(clerkKeyProblem(undefined, dev)).toMatch(/not set/);
  expect(clerkKeyProblem('  ', release)).toMatch(/not set/);
});

test('something that is not a publishable key is a problem', () => {
  expect(clerkKeyProblem('sk_live_abc', release)).toMatch(/not a Clerk publishable key/);
});

test('a release build needs the production key', () => {
  expect(clerkKeyProblem('pk_live_abc', release)).toBeNull();
  expect(clerkKeyProblem('pk_test_abc', release)).toMatch(/development key/);
});

test('development builds and builds that opt in may use the development key', () => {
  expect(clerkKeyProblem('pk_test_abc', dev)).toBeNull();
  expect(clerkKeyProblem('pk_test_abc', { isDev: false, allowTestKey: true })).toBeNull();
});
