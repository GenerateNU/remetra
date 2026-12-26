import axios, { AxiosInstance } from 'axios';
import { getClerkToken } from './clerkToken';

// Use EXPO_PUBLIC_API_URL when provided (set in README-DEV / .env for dev);
// fallback to localhost so the app talks to the locally running FastAPI server.
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});

// Request interceptor — attaches the current Clerk session token.
apiClient.interceptors.request.use(async (config) => {
  const authToken = await getClerkToken();
  if (authToken) {
    config.headers = config.headers ?? {};
    config.headers['Authorization'] = `Bearer ${authToken}`;
  }
  return config;
});

// Callback to handle unauthenticated state - set this from your auth context/store
let onUnauthenticated: (() => void) | null = null;

export const setOnUnauthenticated = (callback: () => void) => {
  onUnauthenticated = callback;
};

/** The 403 detail the backend sends when an AI feature needs the user's consent first. */
export const AI_CONSENT_REQUIRED = 'ai_consent_required';

export const isAiConsentRequired = (err: any): boolean =>
  err?.response?.status === 403 && err?.response?.data?.detail === AI_CONSENT_REQUIRED;

// Called when an AI request is refused for lack of consent; the consent gate sets it to open its sheet
let onAiConsentRequired: (() => void) | null = null;

export const setOnAiConsentRequired = (callback: (() => void) | null) => {
  onAiConsentRequired = callback;
};

export class ApiError extends Error {
  /** The HTTP status, when the request got a response (e.g. 409 for a log that's locked). */
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Attach a simple response interceptor for centralized error logging
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Keep the log concise but useful during development

    // Handle 401: Unauthorized
    if (error.response?.status === 401) {
      onUnauthenticated?.();
    }

    if (isAiConsentRequired(error)) {
      onAiConsentRequired?.();
    }

    // (backend error payloads will appear in error.response.data)
    return Promise.reject(error);
  }
);
