export interface ApiUser {
  email: string;
  isAdmin: boolean;
}

export interface BookingInput {
  date: string;
  address: string;
  serviceId: string;
  setId: string;
  serviceAreaConfirmed: boolean;
  coinsToRedeem: number;
  isGiftReservation: boolean;
  allergyTest: boolean;
  useDepositCredit: boolean;
}

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const sessionStorageKey = 'valkyrian-session';

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const token = typeof window === 'undefined' ? null : window.sessionStorage.getItem(sessionStorageKey);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers,
    credentials: 'omit',
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json() as T & { error?: string };
  if (response.status === 401 && typeof window !== 'undefined') clearApiSessionToken();
  if (!response.ok) throw new Error(result.error ?? 'No se pudo completar la solicitud.');
  return result;
}

export function setApiSessionToken(token: string): void {
  if (!token || token.length > 200) throw new Error('El servidor devolvió una sesión no válida.');
  window.sessionStorage.setItem(sessionStorageKey, token);
}

export function clearApiSessionToken(): void {
  if (typeof window !== 'undefined') window.sessionStorage.removeItem(sessionStorageKey);
}

export function apiAssetUrl(url: string): string {
  if (/^https?:\/\//i.test(url) || !url.startsWith('/api/')) return url;
  return `${apiBaseUrl}${url.slice('/api'.length)}`;
}

export function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}
