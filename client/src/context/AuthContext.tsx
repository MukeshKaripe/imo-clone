import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from '../types';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (phoneNumber: string, displayName?: string, avatarUrl?: string) => Promise<void>;
  updateProfile: (data: { displayName?: string; avatarUrl?: string | null; bio?: string | null }) => Promise<void>;
  uploadAvatar: (file: File | Blob) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('imo_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState<string | null>(() => {
    return localStorage.getItem('imo_jwt_token');
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const initAuth = async () => {
      if (token) {
        try {
          const me = await api.getMe();
          setUser(me);
          localStorage.setItem('imo_user', JSON.stringify(me));
        } catch {
          logout();
        }
      }
      setIsLoading(false);
    };
    initAuth();
  }, [token]);

  const login = async (phoneNumber: string, displayName?: string, avatarUrl?: string) => {
    const res = await api.login(phoneNumber, displayName, avatarUrl);
    setToken(res.token);
    setUser(res.user);
    localStorage.setItem('imo_jwt_token', res.token);
    localStorage.setItem('imo_user', JSON.stringify(res.user));
  };

  const updateProfile = async (data: { displayName?: string; avatarUrl?: string | null; bio?: string | null }) => {
    const updated = await api.updateProfile(data);
    setUser(updated);
    localStorage.setItem('imo_user', JSON.stringify(updated));
  };

  const uploadAvatar = async (file: File | Blob) => {
    const updated = await api.uploadAvatar(file);
    setUser(updated);
    localStorage.setItem('imo_user', JSON.stringify(updated));
    return updated;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('imo_jwt_token');
    localStorage.removeItem('imo_user');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        login,
        updateProfile,
        uploadAvatar,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
