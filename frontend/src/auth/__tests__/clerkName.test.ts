import { getClerkInstance } from '@clerk/expo';
import { clerkFirstName } from '../clerkName';

jest.mock('@clerk/expo', () => ({ getClerkInstance: jest.fn() }));

const mockClerk = getClerkInstance as jest.Mock;
const withUser = (user: unknown) => mockClerk.mockReturnValue({ user });

describe('clerkFirstName', () => {
  it('reads the first name saved at sign-up', () => {
    withUser({ unsafeMetadata: { firstName: '  Salena ' }, firstName: null });
    expect(clerkFirstName()).toBe('Salena');
  });

  it("falls back to Clerk's own first name field", () => {
    withUser({ unsafeMetadata: {}, firstName: 'Ellie' });
    expect(clerkFirstName()).toBe('Ellie');
  });

  it('is null when there is no usable name', () => {
    withUser({ unsafeMetadata: { firstName: '   ' }, firstName: null });
    expect(clerkFirstName()).toBeNull();
    withUser({ unsafeMetadata: { firstName: 42 } });
    expect(clerkFirstName()).toBeNull();
  });

  it('is null when nobody is signed in', () => {
    withUser(null);
    expect(clerkFirstName()).toBeNull();
  });

  it('is null instead of throwing when Clerk is not loaded', () => {
    mockClerk.mockImplementation(() => {
      throw new Error('Clerk not loaded');
    });
    expect(clerkFirstName()).toBeNull();
  });
});
