import axios from 'axios';

export type UserRole = 'farmer' | 'buyer';

export interface FarmerProfile {
  farm_name: string;
  district: string;
  taluk_or_village: string;
  primary_crops: string[];
  typical_quantity_quintals: number | null;
  storage_available: boolean;
  preferred_mandi: string;
  phone_contact: string;
  updated_at?: string;
}

export interface BuyerProfile {
  business_name: string;
  buyer_type: string;
  district: string;
  service_radius_km: number;
  preferred_commodities: string[];
  typical_order_quintals: number | null;
  delivery_preference: string;
  phone_contact: string;
  updated_at?: string;
}

export interface AuthUser {
  user_id: string;
  full_name: string;
  username: string;
  roles: UserRole[];
  active_role: UserRole;
  onboarding_completed: boolean;
  verification_status: string;
  account_status?: 'active' | 'restricted' | 'suspended';
  admin_role?: 'none' | 'admin' | 'moderator' | 'dispute_reviewer';
  restriction_reason?: string;
  is_adult_confirmed?: boolean;
  farmer_profile: FarmerProfile | null;
  buyer_profile: BuyerProfile | null;
  created_at: string;
  preferences: {
    preferred_language: 'en' | 'kn' | 'hi';
    preferred_commodity: 'Tomato' | 'Onion';
    preferred_market: string;
  };
}

export interface SessionResponse {
  authenticated: boolean;
  user: AuthUser | null;
  recovery_code?: string;
}

export interface ResetPasswordResponse {
  ok: boolean;
  new_recovery_code?: string;
  message: string;
}

const authHttp = axios.create({
  withCredentials: true,
  timeout: 12000,
});

function extractError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const detail = (err.response?.data as { detail?: string } | undefined)?.detail;
    if (detail) return detail;
  }
  return fallback;
}

export async function getAuthSession(): Promise<SessionResponse> {
  try {
    const { data } = await authHttp.get<SessionResponse>('/api/auth/session');
    return data;
  } catch {
    return { authenticated: false, user: null };
  }
}

export async function registerAccount(payload: {
  full_name: string;
  username: string;
  password: string;
  roles?: UserRole[];
  active_role?: UserRole;
}): Promise<{ user: AuthUser; recovery_code: string }> {
  try {
    const { data } = await authHttp.post<SessionResponse>('/api/auth/register', payload);
    if (!data.user) throw new Error('Registration failed.');
    return { user: data.user, recovery_code: data.recovery_code ?? '' };
  } catch (err) {
    throw new Error(extractError(err, 'Unable to create account.'));
  }
}

export async function loginAccount(payload: {
  username: string;
  password: string;
  remember_me?: boolean;
  desired_role?: UserRole;
}): Promise<AuthUser> {
  try {
    const { data } = await authHttp.post<SessionResponse>('/api/auth/login', payload);
    if (!data.user) throw new Error('Login failed.');
    return data.user;
  } catch (err) {
    throw new Error(extractError(err, 'Invalid username or password.'));
  }
}

export async function switchActiveRole(active_role: UserRole): Promise<AuthUser> {
  try {
    const { data } = await authHttp.post<{ user: AuthUser }>('/api/auth/switch-role', { active_role });
    return data.user;
  } catch (err) {
    throw new Error(extractError(err, 'Could not switch active role.'));
  }
}

export async function submitOnboarding(payload: {
  roles?: UserRole[];
  active_role?: UserRole;
  farmer_profile?: FarmerProfile | null;
  buyer_profile?: BuyerProfile | null;
  onboarding_completed?: boolean;
}): Promise<AuthUser> {
  try {
    const { data } = await authHttp.post<{ user: AuthUser }>('/api/auth/onboarding', payload);
    return data.user;
  } catch (err) {
    throw new Error(extractError(err, 'Could not save onboarding profile.'));
  }
}

export async function logoutAccount(): Promise<void> {
  await authHttp.post('/api/auth/logout');
}

export async function confirmPasswordReset(
  username: string,
  recovery_code: string,
  new_password: string
): Promise<ResetPasswordResponse> {
  try {
    const { data } = await authHttp.post<ResetPasswordResponse>('/api/auth/reset-password', {
      username,
      recovery_code,
      new_password,
    });
    return data;
  } catch (err) {
    throw new Error(extractError(err, 'Could not reset password.'));
  }
}

export async function updateUserProfile(payload: {
  full_name?: string;
  preferred_market?: string;
  preferred_language?: 'en' | 'kn' | 'hi';
  preferred_commodity?: 'Tomato' | 'Onion';
  roles?: UserRole[];
  active_role?: UserRole;
  farmer_profile?: FarmerProfile | null;
  buyer_profile?: BuyerProfile | null;
}): Promise<AuthUser> {
  try {
    const { data } = await authHttp.put<{ user: AuthUser }>('/api/auth/profile', payload);
    return data.user;
  } catch (err) {
    throw new Error(extractError(err, 'Could not update profile.'));
  }
}
