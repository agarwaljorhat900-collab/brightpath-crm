import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, configStatus } from '../lib/supabaseClient';
import { Profile, UserRole } from '../types';
import { MOCK_PROFILES } from '../services/mockData';

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  session: Session | null;
  role: UserRole;
  isLoading: boolean;
  isSupabaseConnected: boolean;
  isPasswordRecovery: boolean;
  signInWithPassword: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpWithPassword: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>;
  requestPasswordReset: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  cancelPasswordRecovery: () => void;
  signOut: () => Promise<void>;
  // Workshop mode switchers
  setDemoRole: (role: UserRole) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);

  // Workshop demo role fallback when Supabase is unconfigured or in demo mode
  const [demoRole, setDemoRole] = useState<UserRole>('admin');

  const isSupabaseConnected = configStatus.isConfigured && supabase !== null;

  // Load profile from Supabase profiles table
  const fetchProfile = async (userId: string) => {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (error) {
        console.warn('Error fetching profile from Supabase:', error.message);
        // Fallback profile if row doesn't exist yet
        return null;
      }
      return data as Profile;
    } catch (err) {
      console.error('Unexpected error fetching profile:', err);
      return null;
    }
  };

  useEffect(() => {
    if (!isSupabaseConnected || !supabase) {
      // In demo mode: use default demo admin profile
      setProfile(MOCK_PROFILES[0]);
      setIsLoading(false);
      return;
    }

    // Get current session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        const userProfile = await fetchProfile(session.user.id);
        if (userProfile) {
          setProfile(userProfile);
        } else {
          // If trigger didn't run, create minimal profile
          const fallback: Profile = {
            id: session.user.id,
            full_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User',
            role: 'counsellor'
          };
          setProfile(fallback);
        }
      }
      setIsLoading(false);
    });

    // Listen for auth changes
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      setSession(session);
      setUser(session?.user ?? null);

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (session?.user) {
        const userProfile = await fetchProfile(session.user.id);
        setProfile(userProfile || {
          id: session.user.id,
          full_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User',
          role: 'counsellor'
        });
      } else {
        setProfile(null);
      }
      setIsLoading(false);
    });

    // Fallback: detect recovery link parameters if already in the URL on load
    if (window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery')) {
      setIsPasswordRecovery(true);
    }

    return () => {
      subscription.unsubscribe();
    };
  }, [isSupabaseConnected]);

  const signInWithPassword = async (email: string, password: string) => {
    if (!supabase) {
      return { error: new Error('Supabase is not configured.') };
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error ? new Error(error.message) : null };
  };

  const signUpWithPassword = async (email: string, password: string, fullName: string) => {
    if (!supabase) {
      return { error: new Error('Supabase is not configured.') };
    }
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName
        }
      }
    });
    return { error: error ? new Error(error.message) : null };
  };

  const requestPasswordReset = async (email: string) => {
    if (!supabase) {
      return { error: new Error('Supabase is not configured.') };
    }
    const redirectTo = `${window.location.origin}/`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    return { error: error ? new Error(error.message) : null };
  };

  const clearRecoveryUrlParams = () => {
    if (
      window.location.hash.includes('type=recovery') ||
      window.location.hash.includes('access_token=') ||
      window.location.search.includes('type=recovery') ||
      window.location.search.includes('code=')
    ) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  const updatePassword = async (newPassword: string) => {
    if (!supabase) {
      return { error: new Error('Supabase is not configured.') };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      setIsPasswordRecovery(false);
      clearRecoveryUrlParams();
    }
    return { error: error ? new Error(error.message) : null };
  };

  const cancelPasswordRecovery = () => {
    setIsPasswordRecovery(false);
    clearRecoveryUrlParams();
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    setIsPasswordRecovery(false);
  };

  // Determine effective role
  const effectiveRole: UserRole = useMemo(() => {
    if (isSupabaseConnected && profile) {
      return profile.role;
    }
    return demoRole;
  }, [isSupabaseConnected, profile, demoRole]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        role: effectiveRole,
        isLoading,
        isSupabaseConnected,
        isPasswordRecovery,
        signInWithPassword,
        signUpWithPassword,
        requestPasswordReset,
        updatePassword,
        cancelPasswordRecovery,
        signOut,
        setDemoRole
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
