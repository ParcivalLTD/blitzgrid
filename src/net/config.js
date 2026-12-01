// Network origin & runtime platform configuration for Web PWA and Capacitor Native shells.

export const SERVER_ORIGIN_KEY = 'dropchess_server_origin_v1';
export const DEFAULT_NATIVE_ORIGIN = 'https://dropchess.app';

export function isNativeApp() {
  if (typeof window === 'undefined') return false;
  if (
    window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform()
  ) {
    return true;
  }
  const proto = typeof location !== 'undefined' ? location.protocol : '';
  return proto === 'capacitor:' || proto === 'file:';
}

function normalizeOrigin(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  let candidate = trimmed.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(candidate)) {
    const isLocal = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/|$)/i.test(candidate);
    candidate = `${isLocal ? 'http' : 'https'}://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getCustomServerOrigin() {
  try {
    if (typeof localStorage === 'undefined') return '';
    const stored = localStorage.getItem(SERVER_ORIGIN_KEY);
    return stored ? normalizeOrigin(stored) : '';
  } catch {
    return '';
  }
}

export function setCustomServerOrigin(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(SERVER_ORIGIN_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    return '';
  }
  const normalized = normalizeOrigin(trimmed);
  if (!normalized) return null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SERVER_ORIGIN_KEY, normalized);
    }
  } catch {
    // Ignore storage errors
  }
  return normalized;
}

export function getServerOrigin() {
  const custom = getCustomServerOrigin();
  if (custom) return custom;
  if (isNativeApp()) return DEFAULT_NATIVE_ORIGIN;
  if (typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:')) {
    return location.origin;
  }
  return DEFAULT_NATIVE_ORIGIN;
}

export function getApiBase() {
  const custom = getCustomServerOrigin();
  if (custom) return custom;
  if (isNativeApp()) return DEFAULT_NATIVE_ORIGIN;
  return '.';
}

export function getWsUrl() {
  const custom = getCustomServerOrigin();
  if (custom) {
    try {
      const parsed = new URL(custom);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}/ws`;
    } catch {
      // Fall through to default resolution
    }
  }
  if (isNativeApp()) {
    const parsed = new URL(DEFAULT_NATIVE_ORIGIN);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${parsed.host}/ws`;
  }
  const proto = typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = typeof location !== 'undefined' && location.host ? location.host : '127.0.0.1:8765';
  return `${proto}//${host}/ws`;
}
