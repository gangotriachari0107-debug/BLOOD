import React, { createContext, useCallback, useContext, useState } from 'react';
import type { BloodGroup } from '../lib/compatibility.ts';

export interface DonationRecord {
  id: string;
  donor_id: string;
  donation_date: string;
  blood_bank_name: string;
  receipt_url: string;
  receipt_mime: string;
  verification_status: 'Pending' | 'Approved' | 'Rejected';
  rejection_reason: string | null;
  approved_by: string | null;
  created_at: string;
}

export interface DonorAccount {
  user: {
    id: string;
    full_name: string;
    phone: string;
    role: string;
    mobile_verified: boolean;
    is_suspended: boolean;
    created_at: string;
  };
  profile: {
    id: string;
    user_id: string;
    age: number;
    gender: string;
    blood_group: BloodGroup;
    weight: number;
    state: string;
    district: string;
    city: string;
    address: string;
    last_donation_date: string | null;
    availability_status: 'Available' | 'Temporarily Unavailable' | 'Pending Verification';
    is_demo: boolean;
  } | null;
  eligibility: {
    last_verified_donation_date: string | null;
    next_eligible_date: string | null;
    cooldown_status: string;
    cooldown_days: number;
    days_remaining: number;
  };
  donations: DonationRecord[];
}

interface AuthContextValue {
  token: string | null;
  account: DonorAccount | null;
  adminToken: string | null;
  setSession: (token: string, account: DonorAccount) => void;
  setAccount: (account: DonorAccount | null) => void;
  refreshProfile: () => Promise<void>;
  logout: () => void;
  setAdminToken: (token: string | null) => void;
  adminLogout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Tokens remain strictly in React memory for security (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<DonorAccount | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const setSession = useCallback((newToken: string, newAccount: DonorAccount) => {
    setToken(newToken);
    setAccount(newAccount);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const res = await fetch('/api/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = (await res.json()) as { account: DonorAccount };
      setAccount(data.account);
    } else if (res.status === 401 || res.status === 403) {
      setToken(null);
      setAccount(null);
    }
  }, [token]);

  const logout = useCallback(() => {
    setToken(null);
    setAccount(null);
  }, []);

  const adminLogout = useCallback(() => {
    setAdminToken(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        token,
        account,
        adminToken,
        setSession,
        setAccount,
        refreshProfile,
        logout,
        setAdminToken,
        adminLogout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
