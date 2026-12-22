import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getSecureItem, setSecureItem } from '../utils/secureStorage';

const API_URL_STORAGE_KEY = 'qrmasa_api_url';
const REQUEST_TIMEOUT_MS = 7000;
const PROBE_TIMEOUT_MS = 2200;

function extractHostIp(): string | null {
  const rawUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any).linkingUri ||
    '';

  if (!rawUri) return null;
  const cleaned = rawUri.replace(/^[a-z]+:\/\//i, '').split('/')[0];
  const host = cleaned.split(':')[0];
  if (!host) return null;
  // Tünel alan adlarını (:4000 portunda erişilemez) atla
  if (host.includes('.exp.direct') || host.includes('.ngrok')) return null;
  return host;
}

function detectDefaultApiUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    return `http://${window.location.hostname}:4000`;
  }

  const hostIp = extractHostIp();
  if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
    return `http://${hostIp}:4000`;
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000';
  }

  return 'http://localhost:4000';
}

let currentApiUrl = detectDefaultApiUrl();
let authToken: string | null = null;

function getCandidateApiUrls(): string[] {
  const candidates: string[] = [];
  const add = (url?: string | null) => {
    if (!url) return;
    const norm = url.trim().replace(/\/+$/, '');
    if (norm.startsWith('http') && !candidates.includes(norm)) {
      candidates.push(norm);
    }
  };

  add(currentApiUrl);

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    add(`http://${window.location.hostname}:4000`);
  }

  const hostIp = extractHostIp();
  if (hostIp) {
    add(`http://${hostIp}:4000`);
  }

  if (Platform.OS === 'android') {
    add('http://10.0.2.2:4000');
  }

  add('http://localhost:4000');
  add('http://127.0.0.1:4000');

  return candidates;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function probeHealth(baseUrl: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/health`, { method: 'GET' }, timeoutMs);
    return res.ok;
  } catch {
    return false;
  }
}

export async function resolveReachableApiBaseUrl(): Promise<string | null> {
  if (await probeHealth(currentApiUrl, 2000)) {
    return currentApiUrl;
  }

  const others = getCandidateApiUrls().filter((u) => u !== currentApiUrl);
  if (others.length === 0) return null;

  const results = await Promise.all(
    others.map(async (url) => ({
      url,
      ok: await probeHealth(url, PROBE_TIMEOUT_MS),
    }))
  );

  const match = results.find((r) => r.ok);
  if (match) {
    currentApiUrl = match.url;
    await setSecureItem(API_URL_STORAGE_KEY, currentApiUrl).catch(() => {});
    return currentApiUrl;
  }

  return null;
}

export function getApiBaseUrl(): string {
  return currentApiUrl;
}

export async function loadSavedApiBaseUrl(): Promise<string> {
  const saved = await getSecureItem(API_URL_STORAGE_KEY);
  if (saved && saved.startsWith('http')) {
    currentApiUrl = saved.replace(/\/+$/, '');
  }
  return currentApiUrl;
}

export async function setApiBaseUrl(url: string): Promise<void> {
  const cleaned = url.trim().replace(/\/+$/, '');
  currentApiUrl = cleaned || detectDefaultApiUrl();
  await setSecureItem(API_URL_STORAGE_KEY, currentApiUrl);
}

export function setApiAuthToken(token: string | null): void {
  authToken = token;
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: any;
    token?: string | null;
  } = {}
): Promise<T> {
  const { method = 'GET', body, token } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const effectiveToken = token !== undefined ? token : authToken;
  if (effectiveToken) {
    headers.Authorization = `Bearer ${effectiveToken}`;
  }

  const requestInit: RequestInit = {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };

  let response: Response;
  try {
    response = await fetchWithTimeout(`${currentApiUrl}${path}`, requestInit, REQUEST_TIMEOUT_MS);
  } catch (_err) {
    if (method !== 'GET') {
      throw new Error(
        `Sunucuya ulaşılamadı (${currentApiUrl}). İşlemin çift oluşmaması için otomatik tekrar yapılmadı; lütfen kontrol edip tekrar deneyin.`
      );
    }
    const prevUrl = currentApiUrl;
    const discovered = await resolveReachableApiBaseUrl();
    if (discovered && discovered !== prevUrl) {
      try {
        response = await fetchWithTimeout(`${discovered}${path}`, requestInit, REQUEST_TIMEOUT_MS);
      } catch {
        throw new Error(
          `Sunucuya ulaşılamadı (${currentApiUrl}). Backend sunucusunun (baslat-backend.bat) çalıştığını kontrol edin.`
        );
      }
    } else {
      throw new Error(
        `Sunucuya ulaşılamadı (${currentApiUrl}). Backend sunucusunun (baslat-backend.bat) çalıştığını kontrol edin.`
      );
    }
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const errMsg =
      typeof payload === 'object' && payload?.error
        ? payload.error
        : `İstek başarısız oldu (HTTP ${response.status})`;
    throw new Error(errMsg);
  }

  return payload as T;
}
