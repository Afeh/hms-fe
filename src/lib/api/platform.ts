import { api } from "./client";

/**
 * Platform administration client (plan §25).
 *
 * The platform realm is separate from the hospital session: its token lives in
 * module memory only, is never refreshed and never touches the tenant client's
 * token. A reload therefore signs the operator out of the console, which is the
 * intended behaviour for an administrative surface.
 */

export interface PlatformName {
  given: string[];
  family: string;
}

export interface PlatformUser {
  id: string;
  email: string;
  name: PlatformName;
  roles: string[];
}

export interface PlatformLoginResponse {
  access_token: string;
  expires_in: number;
  user: PlatformUser;
}

export interface PlatformTenant {
  id: string;
  name: string;
  slug: string;
  code: string | null;
  status: string;
  plan: string;
  country: string | null;
  timezone: string;
  created_at: string | null;
  users: number;
  patients: number;
}

export interface PlatformRole {
  key: string;
  name: string;
  mfa_required: boolean;
}

export interface PlatformStaff {
  id: string;
  identity_id: string | null;
  email: string;
  name: PlatformName;
  role_keys: string[];
  status: string;
  created_at: string | null;
}

export interface PlatformTenantCreate {
  name: string;
  slug: string;
  code: string;
  country?: string | null;
  timezone: string;
  plan: string;
  admin?: {
    email: string;
    name: PlatformName;
    role_key: string;
    password: string;
  } | null;
}

export interface PlatformStaffCreate {
  email: string;
  name: PlatformName;
  role_key: string;
  password: string;
  display_name?: string | null;
}

let platformToken: string | null = null;

export function setPlatformToken(token: string | null): void {
  platformToken = token;
}

export function getPlatformToken(): string | null {
  return platformToken;
}

function requestOptions() {
  return { token: platformToken, skipRefresh: true };
}

export const platformApi = {
  async login(email: string, password: string): Promise<PlatformLoginResponse> {
    const result = await api.post<PlatformLoginResponse>(
      "/platform/auth/login",
      { email, password },
      { token: null, skipRefresh: true },
    );
    setPlatformToken(result.data.access_token);
    return result.data;
  },

  logout(): void {
    setPlatformToken(null);
  },

  me: () => api.get<PlatformUser>("/platform/auth/me", requestOptions()),

  tenants: () => api.get<{ tenants: PlatformTenant[] }>("/platform/tenants", requestOptions()),

  createTenant: (body: PlatformTenantCreate) =>
    api.post<{ tenant: PlatformTenant; admin: PlatformStaff | null }>(
      "/platform/tenants",
      body,
      requestOptions(),
    ),

  roles: (tenantId: string) =>
    api.get<{ roles: PlatformRole[] }>(
      `/platform/tenants/${tenantId}/roles`,
      requestOptions(),
    ),

  staff: (tenantId: string) =>
    api.get<{ staff: PlatformStaff[] }>(
      `/platform/tenants/${tenantId}/staff`,
      requestOptions(),
    ),

  createStaff: (tenantId: string, body: PlatformStaffCreate) =>
    api.post<{ staff: PlatformStaff }>(
      `/platform/tenants/${tenantId}/staff`,
      body,
      requestOptions(),
    ),

  removeStaff: (tenantId: string, userId: string) =>
    api.request<{ staff: PlatformStaff }>(
      `/platform/tenants/${tenantId}/staff/${userId}`,
      { ...requestOptions(), method: "DELETE" },
    ),
};

export function platformPersonName(name: PlatformName): string {
  return `${name.given.join(" ")} ${name.family}`.trim();
}
