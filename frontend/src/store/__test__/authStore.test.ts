import { useAuthStore } from "../useAuthStore";
import { authService } from "../../api/auth_service";
import { deviceTimeZone } from "../../utils/timezone";
import { clerkFinishSignUp, clerkSignIn, clerkSignOut } from "../../auth/clerkSession";

jest.mock("../../api/auth_service", () => ({
  ...jest.requireActual("../../api/auth_service"),
  authService: {
    getMe: jest.fn(),
    updateProfile: jest.fn(),
  },
}));

jest.mock("../../auth/clerkSession", () => ({
  clerkSignIn: jest.fn(),
  clerkFinishSignUp: jest.fn(),
  clerkSignOut: jest.fn(),
}));

const mockGetMe = authService.getMe as jest.Mock;
const mockUpdateProfile = authService.updateProfile as jest.Mock;
const mockClerkSignIn = clerkSignIn as jest.Mock;
const mockClerkFinishSignUp = clerkFinishSignUp as jest.Mock;
const mockClerkSignOut = clerkSignOut as jest.Mock;

const resetStore = () => {
  useAuthStore.getState().clearLocal();
  useAuthStore.setState({ hasCompletedOnboarding: false });
};

const getInitialScreen = () => {
  const { isAuthenticated, hasCompletedOnboarding } = useAuthStore.getState();
  if (!isAuthenticated) return "auth";
  if (!hasCompletedOnboarding) return "onboarding";
  return "main";
};

describe("AuthStore navigation states", () => {
  beforeEach(() => {
    resetStore();
    jest.clearAllMocks();
    mockClerkSignIn.mockResolvedValue(undefined);
    mockClerkFinishSignUp.mockResolvedValue(undefined);
    mockClerkSignOut.mockResolvedValue(undefined);
    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
    });
  });

  test("cold start with no stored state", () => {
    const { isAuthenticated, hasCompletedOnboarding } = useAuthStore.getState();

    expect(isAuthenticated).toBe(false);
    expect(hasCompletedOnboarding).toBe(false);
    expect(getInitialScreen()).toBe("auth");
  });

  test("login signs in with Clerk and loads the profile", async () => {
    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });

    const { isAuthenticated, hasCompletedOnboarding, user } = useAuthStore.getState();

    expect(mockClerkSignIn).toHaveBeenCalledWith("testuser", "password123");
    expect(mockGetMe).toHaveBeenCalledTimes(1);
    expect(isAuthenticated).toBe(true);
    expect(user.name).toBe("testuser");
    expect(user.email).toBe("testuser@example.com");
    expect(hasCompletedOnboarding).toBe(false);
    expect(getInitialScreen()).toBe("onboarding");
  });

  test("login failure does not update state", async () => {
    mockClerkSignIn.mockRejectedValue(new Error("Incorrect username or password"));

    await expect(
      useAuthStore.getState().login({
        username: "bad",
        password: "wrong",
      })
    ).rejects.toThrow("Incorrect username or password");

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(mockGetMe).not.toHaveBeenCalled();
    expect(getInitialScreen()).toBe("auth");
  });

  test("finishing sign-up starts the Clerk session and loads the profile", async () => {
    await useAuthStore.getState().finishSignUp();

    expect(mockClerkFinishSignUp).toHaveBeenCalledTimes(1);
    expect(mockClerkSignIn).not.toHaveBeenCalled();
    expect(mockGetMe).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user.email).toBe("testuser@example.com");
    expect(useAuthStore.getState().user.name).toBe("testuser");
  });

  test("a failed sign-up finish does not update state", async () => {
    mockClerkFinishSignUp.mockRejectedValue(new Error("Something went wrong. Please try again."));

    await expect(useAuthStore.getState().finishSignUp()).rejects.toThrow("Something went wrong");

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  test("an empty disease list means onboarding is already finished", async () => {
    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      disease: [],
    });

    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });

    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(true);
    expect(getInitialScreen()).toBe("main");
  });

  test("saved diagnoses mean onboarding is already finished", async () => {
    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      disease: ["Celiac disease"],
    });

    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });

    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(true);
    expect(getInitialScreen()).toBe("main");
  });

  test("a date of birth alone does not skip onboarding", async () => {
    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      dob: "2000-01-01",
      disease: null,
    });

    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });

    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(false);
    expect(getInitialScreen()).toBe("onboarding");
  });

  test("logout then login follows the server profile", async () => {
    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      disease: ["IBS"],
    });
    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });
    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(true);

    useAuthStore.getState().logout();

    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      disease: null,
    });
    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });
    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(false);
    expect(getInitialScreen()).toBe("onboarding");

    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      disease: [],
    });
    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });
    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(true);
    expect(getInitialScreen()).toBe("main");
  });

  test("refreshProfile drops a local completion flag when disease is null", async () => {
    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      disease: ["IBS"],
    });
    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });

    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      dob: "2000-01-01",
      disease: null,
    });
    await useAuthStore.getState().refreshProfile();

    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(false);
  });

  test("logout clears the session and signs out of Clerk", async () => {
    await useAuthStore.getState().login({
      username: "testuser",
      password: "password123",
    });
    useAuthStore.getState().completeOnboarding();

    useAuthStore.getState().logout();

    expect(mockClerkSignOut).toHaveBeenCalled();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(false);
    expect(useAuthStore.getState().user.email).toBeNull();
    expect(getInitialScreen()).toBe("auth");
  });
});

describe("isSigningIn (keeps the auth screen up while /auth/me is in flight)", () => {
  beforeEach(() => {
    resetStore();
    jest.clearAllMocks();
    mockClerkSignIn.mockResolvedValue(undefined);
    mockClerkFinishSignUp.mockResolvedValue(undefined);
    mockGetMe.mockResolvedValue({
      username: "testuser",
      email: "testuser@example.com",
      timezone: "America/New_York",
      disease: ["IBS"],
    });
  });

  test("stays true after the Clerk sign-in until /auth/me answers", async () => {
    let resolveMe: (value: unknown) => void = () => {};
    mockGetMe.mockReturnValue(new Promise((resolve) => { resolveMe = resolve; }));

    const pending = useAuthStore.getState().login({ username: "testuser", password: "password123" });
    await Promise.resolve();
    await Promise.resolve();

    expect(mockClerkSignIn).toHaveBeenCalled();
    expect(useAuthStore.getState().isSigningIn).toBe(true);

    resolveMe({ username: "testuser", email: "testuser@example.com", timezone: "America/New_York", disease: ["IBS"] });
    await pending;

    expect(useAuthStore.getState().isSigningIn).toBe(false);
    expect(useAuthStore.getState().hasCompletedOnboarding).toBe(true);
  });

  test("clears when login fails", async () => {
    mockClerkSignIn.mockRejectedValue(new Error("Incorrect username or password"));

    await expect(
      useAuthStore.getState().login({ username: "bad", password: "wrong" })
    ).rejects.toThrow();

    expect(useAuthStore.getState().isSigningIn).toBe(false);
  });

  test("clears when /auth/me fails after Clerk signed in", async () => {
    mockGetMe.mockRejectedValue(new Error("offline"));

    await expect(
      useAuthStore.getState().login({ username: "testuser", password: "password123" })
    ).rejects.toThrow("offline");

    expect(useAuthStore.getState().isSigningIn).toBe(false);
  });

  test("is set during finishSignUp and cleared after", async () => {
    let resolveMe: (value: unknown) => void = () => {};
    mockGetMe.mockReturnValue(new Promise((resolve) => { resolveMe = resolve; }));

    const pending = useAuthStore.getState().finishSignUp();
    expect(useAuthStore.getState().isSigningIn).toBe(true);

    resolveMe({ username: "testuser", email: "testuser@example.com", timezone: "America/New_York" });
    await pending;

    expect(useAuthStore.getState().isSigningIn).toBe(false);
  });
});

describe("timezone at sign-in", () => {
  const me = { username: "testuser", email: "testuser@example.com" };

  beforeEach(() => {
    resetStore();
    jest.clearAllMocks();
    mockClerkSignIn.mockResolvedValue(undefined);
    mockClerkFinishSignUp.mockResolvedValue(undefined);
    mockGetMe.mockResolvedValue({ ...me, timezone: null });
    mockUpdateProfile.mockResolvedValue({ ...me, timezone: deviceTimeZone() });
  });

  test("login fills an empty timezone with the device timezone", async () => {
    await useAuthStore.getState().login({ username: "testuser", password: "password123" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ timezone: deviceTimeZone() });
    expect(useAuthStore.getState().user.timezone).toBe(deviceTimeZone());
  });

  test("login keeps a saved timezone", async () => {
    mockGetMe.mockResolvedValue({ ...me, timezone: "Europe/Paris" });

    await useAuthStore.getState().login({ username: "testuser", password: "password123" });

    expect(mockUpdateProfile).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user.timezone).toBe("Europe/Paris");
  });

  test("finishing sign-up fills an empty timezone", async () => {
    await useAuthStore.getState().finishSignUp();

    expect(mockUpdateProfile).toHaveBeenCalledWith({ timezone: deviceTimeZone() });
    expect(useAuthStore.getState().user.timezone).toBe(deviceTimeZone());
  });

  test("refreshProfile fills an empty timezone", async () => {
    await useAuthStore.getState().refreshProfile();

    expect(mockUpdateProfile).toHaveBeenCalledWith({ timezone: deviceTimeZone() });
    expect(useAuthStore.getState().user.timezone).toBe(deviceTimeZone());
  });

  test("a failed timezone save does not fail login", async () => {
    mockUpdateProfile.mockRejectedValue(new Error("network"));

    await expect(
      useAuthStore.getState().login({ username: "testuser", password: "password123" })
    ).resolves.toBeUndefined();

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user.timezone).toBeNull();
  });
});
