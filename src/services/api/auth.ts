import { apiClient } from './client';

export type LoginResponse = {
  user: {
    id: string;
    email: string;
    username: string;
    fullName: string;
    role: string;
    storeId?: string | null;
    storeName?: string | null;
    storeType?: 'PHARMACY' | 'STORE' | 'RESTAURANT' | null;
  };
  accessToken: string;
  refreshToken: string;
};

export async function login(email: string, password: string): Promise<LoginResponse> {
  const { data } = await apiClient.post<{ success: boolean; data: LoginResponse }>('/auth/login', {
    email,
    password,
  });
  return data.data;
}

export type SwitchStoreResponse = {
  accessToken: string;
  user: LoginResponse['user'] & {
    hasReservations?: boolean;
    subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | null;
    trialEndsAt?: string | null;
    daysRemaining?: number | null;
    isTrialExpired?: boolean;
    permissions?: string[] | null;
  };
};

export async function switchStore(storeId: string): Promise<SwitchStoreResponse> {
  const { data } = await apiClient.post<{ success: boolean; data: SwitchStoreResponse }>(
    '/auth/switch-store',
    { storeId }
  );
  return data.data;
}
