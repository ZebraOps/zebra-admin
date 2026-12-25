/** Local & session storage helper with "Remember Me" session support */
const STORAGE_PREFIX = 'zebra_admin_';

export type StorageKey =
  | 'token'
  | 'refreshToken'
  | 'userInfo'
  | 'rememberMe'
  | 'rememberedUser'
  | 'lang'
  | 'themeSettings'
  | 'globalTabs'
  | 'lastLoginUserId'
  | 'darkMode'
  | 'themeScheme'
  | 'primaryColor'
  | 'iconAccent'
  | 'buttonFx';

const SESSION_SCOPED_KEYS = new Set<StorageKey>(['token', 'refreshToken', 'userInfo']);

export function getStorageKey(key: StorageKey): string {
  return `${STORAGE_PREFIX}${key}`;
}

/** Read active auth token from either sessionStorage or localStorage (used by fetch/axios interceptors) */
export function readAuthToken(): string {
  const k = getStorageKey('token');
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(k);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (typeof parsed === 'string' && parsed) return parsed;
      }
    } catch {
      // ignore malformed storage
    }
  }
  return '';
}

function isSessionOnly(): boolean {
  try {
    const raw = localStorage.getItem(getStorageKey('rememberMe'));
    return raw !== null && JSON.parse(raw) === false;
  } catch {
    return false;
  }
}

export const localStg = {
  get<T>(key: StorageKey): T | null {
    const fullKey = getStorageKey(key);
    try {
      if (SESSION_SCOPED_KEYS.has(key)) {
        const sVal = sessionStorage.getItem(fullKey);
        if (sVal !== null) return JSON.parse(sVal) as T;
      }
      const str = localStorage.getItem(fullKey);
      if (str === null) return null;
      return JSON.parse(str) as T;
    } catch {
      return null;
    }
  },

  set<T>(key: StorageKey, value: T): void {
    const fullKey = getStorageKey(key);
    try {
      if (SESSION_SCOPED_KEYS.has(key) && isSessionOnly()) {
        sessionStorage.setItem(fullKey, JSON.stringify(value));
        localStorage.removeItem(fullKey);
        return;
      }
      if (SESSION_SCOPED_KEYS.has(key)) {
        sessionStorage.removeItem(fullKey);
      }
      localStorage.setItem(fullKey, JSON.stringify(value));
    } catch {
      // ignore storage errors
    }
  },

  remove(key: StorageKey): void {
    const fullKey = getStorageKey(key);
    try {
      sessionStorage.removeItem(fullKey);
      localStorage.removeItem(fullKey);
    } catch {
      // ignore
    }
  },

  clear(): void {
    for (const store of [sessionStorage, localStorage]) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k?.startsWith(STORAGE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => store.removeItem(k));
    }
  }
};
