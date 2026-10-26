import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setCsrfToken } from '../api/client';
import type { UserRole } from '@fleetops/contracts';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId: string;
}

export interface AuthOrganization {
  id: string;
  name: string;
  slug: string;
}

interface AuthSessionData {
  user: AuthUser;
  organization: AuthOrganization;
  csrfToken?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  organization: AuthOrganization | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, organizationSlug: string) => Promise<AuthSessionData>;
  register: (data: {
    organizationName: string;
    slug: string;
    name: string;
    email: string;
    password: string;
  }) => Promise<AuthSessionData>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organization, setOrganization] = useState<AuthOrganization | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await api.get<AuthSessionData>('/auth/me');
      if (data && data.user) {
        setUser(data.user);
        setOrganization(data.organization);
        if (data.csrfToken) {
          setCsrfToken(data.csrfToken);
        }
      } else {
        setUser(null);
        setOrganization(null);
      }
    } catch {
      setUser(null);
      setOrganization(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async (email: string, password: string, organizationSlug: string) => {
    const data = await api.post<AuthSessionData>('/auth/login', {
      email,
      password,
      organizationSlug,
    });
    setUser(data.user);
    setOrganization(data.organization);
    if (data.csrfToken) {
      setCsrfToken(data.csrfToken);
    }
    return data;
  };

  const register = async (input: {
    organizationName: string;
    slug: string;
    name: string;
    email: string;
    password: string;
  }) => {
    const data = await api.post<AuthSessionData>('/auth/register', input);
    setUser(data.user);
    setOrganization(data.organization);
    if (data.csrfToken) {
      setCsrfToken(data.csrfToken);
    }
    return data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Continue cleanup on failure
    } finally {
      setUser(null);
      setOrganization(null);
      setCsrfToken(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
