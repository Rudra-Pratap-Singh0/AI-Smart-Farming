export function offlineStorageKey(token, collection) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const userId = JSON.parse(atob(payload)).id;
    return userId ? "ai-farm-offline:" + userId + ":" + collection : null;
  } catch { return null; }
}

export function readOffline(token, collection, fallback) {
  const key = offlineStorageKey(token, collection);
  if (!key) return fallback;
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
  catch { return fallback; }
}

export function writeOffline(token, collection, value) {
  const key = offlineStorageKey(token, collection);
  if (!key) return false;
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}
