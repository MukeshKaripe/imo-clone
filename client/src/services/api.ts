import { User } from '../types';

export const API_BASE_URL =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:5000`;

export const API_ORIGIN = API_BASE_URL;
const API_BASE = `${API_BASE_URL}/api`;

/**
 * Resolves relative server media paths (e.g. /uploads/...) against the backend origin,
 * leaving absolute http(s), data:, and blob: URLs intact.
 */
export function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  return trimmed.startsWith('/') ? `${API_ORIGIN}${trimmed}` : `${API_ORIGIN}/${trimmed}`;
}

const getHeaders = (isFormData: boolean = false): HeadersInit => {
  const token = localStorage.getItem('imo_jwt_token');
  const headers: Record<string, string> = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
};

export const api = {
  // Auth
  async login(phoneNumber: string, displayName?: string, avatarUrl?: string) {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber, displayName, avatarUrl }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: 'Login failed' }));
      throw new Error(err.message || 'Login failed');
    }
    return res.json() as Promise<{ token: string; user: User }>;
  },

  async getMe() {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error('Unauthorized');
    return res.json() as Promise<User>;
  },

  async updateProfile(data: { displayName?: string; avatarUrl?: string | null; bio?: string | null }) {
    const res = await fetch(`${API_BASE}/auth/profile`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to update profile');
    return res.json() as Promise<User>;
  },

  async uploadAvatar(file: File | Blob) {
    const formData = new FormData();
    formData.append('file', file, file instanceof File ? file.name : 'avatar.png');
    const res = await fetch(`${API_BASE}/auth/avatar`, {
      method: 'POST',
      headers: getHeaders(true),
      body: formData,
    });
    if (!res.ok) throw new Error('Avatar upload failed');
    return res.json() as Promise<User>;
  },

  async searchUsers(search: string = '') {
    const res = await fetch(`${API_BASE}/auth/users?search=${encodeURIComponent(search)}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error('Failed to search users');
    return res.json() as Promise<User[]>;
  },

  // Chat
  async getRooms() {
    const res = await fetch(`${API_BASE}/chat/rooms`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error('Failed to fetch rooms');
    return res.json();
  },

  async getOrCreateDirectRoom(targetUserId: number) {
    const res = await fetch(`${API_BASE}/chat/rooms/direct/${targetUserId}`, {
      method: 'POST',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error('Failed to open chat');
    return res.json();
  },

  async createGroupRoom(name: string, memberIds: number[], avatarUrl?: string) {
    const res = await fetch(`${API_BASE}/chat/rooms/group`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ name, memberIds, avatarUrl }),
    });
    if (!res.ok) throw new Error('Failed to create group');
    return res.json();
  },

  async getMessages(roomId: number, limit = 50, beforeId = 0) {
    const res = await fetch(`${API_BASE}/chat/rooms/${roomId}/messages?limit=${limit}&beforeId=${beforeId}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load messages');
    return res.json();
  },

  async uploadFile(file: File | Blob, filename?: string) {
    const formData = new FormData();
    formData.append('file', file, filename || (file instanceof File ? file.name : 'upload.bin'));
    const res = await fetch(`${API_BASE}/chat/upload`, {
      method: 'POST',
      headers: getHeaders(true),
      body: formData,
    });
    if (!res.ok) throw new Error('Upload failed');
    return res.json() as Promise<{ url: string; fileName: string; size: number }>;
  },

  // Calls
  async getCallHistory() {
    const res = await fetch(`${API_BASE}/calls/history`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error('Failed to fetch call history');
    return res.json();
  },

  async logCall(data: {
    targetUserId?: number;
    chatRoomId?: number;
    callType: string;
    status: string;
    durationSeconds: number;
  }) {
    const res = await fetch(`${API_BASE}/calls/log`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to log call');
    return res.json();
  },
};
