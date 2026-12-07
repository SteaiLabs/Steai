import { create } from "zustand";

import {
  clearStoredAuthSession,
  getStoredAuthSession,
  setStoredAuthSession,
  type AuthSession
} from "@/lib/auth-session";

/**
 * Client-side auth session. The tokens live in localStorage (see auth-session);
 * this store mirrors them for React and records whether the user just logged out,
 * so the dashboard can redirect without flashing a stale session.
 */
type AuthState = {
  hasHydrated: boolean;
  hasLoggedOut: boolean;
  session: AuthSession | null;
  setHydrated: (hasHydrated: boolean) => void;
  setSession: (session: AuthSession | null) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  hasHydrated: false,
  hasLoggedOut: false,
  session: null,
  setHydrated: (hasHydrated) => set({ hasHydrated }),
  setSession: (session) => set({ session })
}));

/** Called once on mount by AuthBootstrap; reading localStorage during SSR is not possible. */
export const hydrateAuthStore = (): void => {
  useAuthStore.setState({
    session: getStoredAuthSession(),
    hasHydrated: true,
    hasLoggedOut: false
  });
};

export const setAuthSession = (session: AuthSession): void => {
  setStoredAuthSession(session);
  useAuthStore.setState({ session, hasLoggedOut: false });
};

const dropSession = (patch: Partial<AuthState> = {}): void => {
  clearStoredAuthSession();
  useAuthStore.setState({ session: null, ...patch });
};

/** Session expired or refresh failed. */
export const clearAuthSession = (): void => dropSession();

/** Explicit logout from the user menu. */
export const clearAuthSessionAfterLogout = (): void => dropSession({ hasLoggedOut: true });
