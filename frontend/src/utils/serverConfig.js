/**
 * Central Server URL Resolver for Web (localhost) & Android Capacitor App
 * Preserves 100% identical behavior on localhost while enabling automatic
 * connection to PC LAN IP / Emulator (10.0.2.2) / USB adb reverse (127.0.0.1) in APK.
 */

const DEFAULT_PC_LAN_IP = process.env.REACT_APP_SERVER_HOST || '192.168.0.100';

export function isCapacitorNative() {
  try {
    return typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function getCandidateServerHosts() {
  const saved = (() => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem('agrisathi_server_host') : null;
    } catch {
      return null;
    }
  })();
  return [...new Set([saved, DEFAULT_PC_LAN_IP, '10.0.2.2', '127.0.0.1', 'localhost'].filter(Boolean))];
}

export function getActiveServerHost() {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('agrisathi_server_host') : null;
    if (saved) return saved;
  } catch {}
  return DEFAULT_PC_LAN_IP;
}

export function setActiveServerHost(host) {
  try {
    if (typeof localStorage !== 'undefined' && host) {
      localStorage.setItem('agrisathi_server_host', host);
    }
  } catch {}
}

export function getApiBaseUrl() {
  if (process.env.REACT_APP_API_URL) return process.env.REACT_APP_API_URL;
  if (isCapacitorNative()) {
    return `http://${getActiveServerHost()}:5180/api/v1`;
  }
  if (typeof window !== 'undefined') {
    if (window.location.port === '3000') {
      return '/api/v1';
    }
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      return `http://${window.location.hostname}:5180/api/v1`;
    }
  }
  return '/api/v1';
}

export function getBackendRootUrl() {
  return getApiBaseUrl().replace(/\/api\/v1\/?$/, '') || '';
}

export function getHealthUrl() {
  if (process.env.REACT_APP_API_URL) {
    return `${process.env.REACT_APP_API_URL.replace(/\/api\/v1\/?$/, '')}/health`;
  }
  if (isCapacitorNative()) {
    return `http://${getActiveServerHost()}:5180/health`;
  }
  return '/health';
}

export function getMlServiceUrl() {
  if (process.env.REACT_APP_ML_SERVICE_URL) return process.env.REACT_APP_ML_SERVICE_URL;
  if (isCapacitorNative()) {
    return `http://${getActiveServerHost()}:8000`;
  }
  return 'http://localhost:8000';
}

export function getMlApiBaseUrl() {
  if (process.env.REACT_APP_ML_API_URL) return process.env.REACT_APP_ML_API_URL;
  return `${getMlServiceUrl()}/api`;
}

let _probingPromise = null;
export async function probeAndSelectReachableHost(timeoutMs = 2500) {
  if (!isCapacitorNative()) return null;
  if (_probingPromise) return _probingPromise;

  _probingPromise = (async () => {
    const hosts = getCandidateServerHosts();
    for (const host of hosts) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const res = await fetch(`http://${host}:5180/health`, {
          method: 'GET',
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timer);
        if (res.ok) {
          setActiveServerHost(host);
          return host;
        }
      } catch {
        // try next candidate host
      }
    }
    return null;
  })().finally(() => {
    _probingPromise = null;
  });

  return _probingPromise;
}
