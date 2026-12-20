import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  auth,
  ensureUserProfile,
  loginWithEmail,
  loginWithGoogle,
  logoutCurrentUser,
  registerWithEmail,
  resendVerification,
  resetPasswordForEmail,
} from '../firebase';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  localMode: boolean;
  playLocally: () => void;
  isBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
  clearMessages: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Invalid email address format.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Use Google Sign-In or enable Email/Password in Firebase Console.';
    case 'auth/unauthorized-domain':
      return 'Denna domän är inte auktoriserad för inloggning i Firebase. Lägg till domänen (factory-empire.cloud.run) under Authentication → Settings → Authorized domains i Firebase Console (https://console.firebase.google.com/project/fifth-listener-l6vp2/authentication/settings).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const desktop = window.location.protocol === 'factory-empire:';
  const [localMode, setLocalMode] = useState(desktop);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(desktop);
  const [isBusy, setIsBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    if (desktop) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u && u.emailVerified) {
        ensureUserProfile(u).catch(() => {});
      }
    });
    return unsub;
  }, [desktop]);

  const clearMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const signInGoogle = async () => {
    clearMessages();
    setIsBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const signInEmail = async (email: string, password: string) => {
    clearMessages();
    setIsBusy(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const registerEmail = async (email: string, password: string, displayName?: string) => {
    clearMessages();
    setIsBusy(true);
    try {
      await registerWithEmail(email, password, displayName);
      setAuthNotice('Account created! A verification email has been sent to your inbox.');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    clearMessages();
    if (!email.trim()) {
      setAuthError('Enter your email address first to send a password reset link.');
      return;
    }
    setIsBusy(true);
    try {
      await resetPasswordForEmail(email);
      setAuthNotice('Password reset link sent to your email.');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const resendVerificationEmail = async () => {
    clearMessages();
    setIsBusy(true);
    try {
      await resendVerification();
      setAuthNotice('Verification email sent. Check your inbox and click Refresh Status.');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const refreshAuthUser = async () => {
    if (!auth.currentUser) return;
    setIsBusy(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        await ensureUserProfile(auth.currentUser).catch(() => {});
        setAuthNotice('Email verified! Cloud profile sync is active.');
      }
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const logout = async () => {
    clearMessages();
    setIsBusy(true);
    try {
      if (localMode) {
        setLocalMode(desktop);
        return;
      }
      await logoutCurrentUser();
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user: localMode ? null : user,
        authReady,
        localMode,
        playLocally: () => { clearMessages(); setLocalMode(true); },
        isBusy,
        authError,
        authNotice,
        signInGoogle,
        signInEmail,
        registerEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        logout,
        clearMessages,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
