import { createContext, useContext, type ReactNode } from "react";
import { useClerk, useUser } from "@clerk/react";

export type AuthUser = { name: string; email: string; imageUrl?: string };

type AuthState = {
  mode: "clerk" | "local";
  /** undefined while Clerk is still loading. */
  isSignedIn: boolean | undefined;
  user: AuthUser | null;
  /** null in local mode, where there is nobody to sign out. */
  signOut: (() => void) | null;
};

const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (!state) throw new Error("useAuth needs an auth provider");
  return state;
}

const LOCAL_STATE: AuthState = {
  mode: "local",
  isSignedIn: true,
  user: { name: "Demo user", email: "demo@example.com" },
  signOut: null,
};

/** No Clerk keys: everyone is the same demo user, already signed in. */
export function LocalAuthProvider({ children }: { children: ReactNode }) {
  return <AuthContext.Provider value={LOCAL_STATE}>{children}</AuthContext.Provider>;
}

/** Must sit inside <ClerkProvider>. */
export function ClerkAuthBridge({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const value: AuthState = {
    mode: "clerk",
    isSignedIn: isLoaded ? Boolean(isSignedIn) : undefined,
    user: user
      ? {
          name: user.fullName || user.firstName || "User",
          email: user.primaryEmailAddress?.emailAddress ?? "",
          imageUrl: user.imageUrl,
        }
      : null,
    signOut: () => void signOut(),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function WhenSignedIn({ children }: { children: ReactNode }) {
  return useAuth().isSignedIn === true ? <>{children}</> : null;
}

export function WhenSignedOut({ children }: { children: ReactNode }) {
  return useAuth().isSignedIn === false ? <>{children}</> : null;
}
