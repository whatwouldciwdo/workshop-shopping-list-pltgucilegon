import { io, Socket } from 'socket.io-client';
import type { KioskUser, PrintFormat, RequestStatus } from '../types';

const STORAGE_KEY_FORMAT = 'pltgu_workshop_print_format';
const STORAGE_KEY_AUTH = 'pltgu_workshop_auth';

export interface StoredAuth {
  user: KioskUser;
  token: string;
}

export function getStoredAuth(): StoredAuth | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY_AUTH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuth;
    if (!parsed?.user || !parsed?.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredAuth(user: KioskUser, token: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify({ user, token }));
  } catch {
    // Ignore storage error
  }
}

export function clearStoredAuth(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY_AUTH);
    sessionStorage.removeItem('pltgu_kiosk_user');
  } catch {
    // Ignore storage error
  }
}

export function getAuthToken(): string {
  return getStoredAuth()?.token || '';
}

export function getPreferredPrintFormat(): PrintFormat {
  const saved = localStorage.getItem(STORAGE_KEY_FORMAT);
  return saved === 'A4' ? 'A4' : 'THERMAL_80';
}

export function setPreferredPrintFormat(fmt: PrintFormat): PrintFormat {
  const valid: PrintFormat = fmt === 'A4' ? 'A4' : 'THERMAL_80';
  localStorage.setItem(STORAGE_KEY_FORMAT, valid);
  return valid;
}

export function formatTime(iso?: string): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function statusLabel(status: RequestStatus): string {
  const map: Record<RequestStatus, string> = {
    DICETAK: 'Dicetak',
    MENUNGGU: 'Menunggu',
    DISIAPKAN: 'Disiapkan',
    SIAP_DIAMBIL: 'Siap Diambil',
    SELESAI: 'Selesai',
    DIBATALKAN: 'Dibatalkan'
  };
  return map[status] || status;
}

export function statusBadgeClasses(status: RequestStatus): string {
  switch (status) {
    case 'MENUNGGU':
      return 'bg-accent-soft text-ink';
    case 'DISIAPKAN':
      return 'bg-[#FDF3E7] text-[#9A5512]';
    case 'SIAP_DIAMBIL':
      return 'bg-[#E9F7EF] text-[#1D6E3E]';
    case 'DIBATALKAN':
      return 'bg-[#FCECEA] text-[#A9332F]';
    default:
      return 'bg-surface-muted text-ink-muted';
  }
}

export async function apiFetch<T>(url: string, options: Omit<RequestInit, 'body'> & { body?: unknown } = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  let body: BodyInit | undefined;

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }

  const res = await fetch(url, { ...options, headers, body });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    throw new Error(data?.error || `Permintaan gagal (${res.status})`);
  }

  return data as T;
}

export function createWorkshopSocket(): Socket {
  return io({
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500
  });
}
