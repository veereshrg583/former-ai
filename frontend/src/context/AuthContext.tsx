import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AuthUser,
  BuyerProfile,
  FarmerProfile,
  UserRole,
  getAuthSession,
  loginAccount,
  logoutAccount,
  registerAccount,
  submitOnboarding,
  switchActiveRole,
  updateUserProfile,
} from '@/services/authService';

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  login: (payload: {
    username: string;
    password: string;
    remember_me?: boolean;
    desired_role?: UserRole;
  }) => Promise<AuthUser>;
  register: (payload: {
    full_name: string;
    username: string;
    password: string;
    roles?: UserRole[];
    active_role?: UserRole;
  }) => Promise<{ user: AuthUser; recovery_code: string }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  switchRole: (active_role: UserRole) => Promise<AuthUser>;
  completeOnboarding: (payload: {
    roles?: UserRole[];
    active_role?: UserRole;
    farmer_profile?: FarmerProfile | null;
    buyer_profile?: BuyerProfile | null;
    onboarding_completed?: boolean;
  }) => Promise<AuthUser>;
  saveProfile: (payload: {
    full_name?: string;
    preferred_market?: string;
    preferred_language?: 'en' | 'kn' | 'hi';
    preferred_commodity?: 'Tomato' | 'Onion';
    roles?: UserRole[];
    active_role?: UserRole;
    farmer_profile?: FarmerProfile | null;
    buyer_profile?: BuyerProfile | null;
  }) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const sess = await getAuthSession();
      setUser(sess.authenticated ? sess.user : null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    async (payload: {
      username: string;
      password: string;
      remember_me?: boolean;
      desired_role?: UserRole;
    }) => {
      const loggedIn = await loginAccount(payload);
      setUser(loggedIn);
      return loggedIn;
    },
    []
  );

  const register = useCallback(
    async (payload: {
      full_name: string;
      username: string;
      password: string;
      roles?: UserRole[];
      active_role?: UserRole;
    }) => {
      return await registerAccount(payload);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } finally {
      setUser(null);
    }
  }, []);

  const switchRole = useCallback(async (active_role: UserRole) => {
    const updated = await switchActiveRole(active_role);
    setUser(updated);
    return updated;
  }, []);

  const completeOnboarding = useCallback(
    async (payload: {
      roles?: UserRole[];
      active_role?: UserRole;
      farmer_profile?: FarmerProfile | null;
      buyer_profile?: BuyerProfile | null;
      onboarding_completed?: boolean;
    }) => {
      const updated = await submitOnboarding(payload);
      setUser(updated);
      return updated;
    },
    []
  );

  const saveProfile = useCallback(
    async (payload: {
      full_name?: string;
      preferred_market?: string;
      preferred_language?: 'en' | 'kn' | 'hi';
      preferred_commodity?: 'Tomato' | 'Onion';
      roles?: UserRole[];
      active_role?: UserRole;
      farmer_profile?: FarmerProfile | null;
      buyer_profile?: BuyerProfile | null;
    }) => {
      const updated = await updateUserProfile(payload);
      setUser(updated);
      return updated;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: user !== null,
        authLoading,
        login,
        register,
        logout,
        refreshSession,
        switchRole,
        completeOnboarding,
        saveProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
