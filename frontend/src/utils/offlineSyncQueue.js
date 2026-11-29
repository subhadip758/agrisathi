import api from '../services/api';

const QUEUE_KEY = 'agrisathi_offline_sync_queue';

export function getOfflineQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

export function enqueueOfflineAction({ url, method = 'POST', body = {} }) {
  try {
    const queue = getOfflineQueue();
    queue.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      url,
      method,
      body,
      queuedAt: new Date().toISOString(),
    });
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-50)));
  } catch (_) {}
}

export async function flushOfflineQueue() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  const queue = getOfflineQueue();
  if (queue.length === 0) return 0;

  const remaining = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await api.request({
        url: item.url,
        method: item.method || 'POST',
        data: item.body,
        silent: true,
      });
      synced += 1;
    } catch (err) {
      if (!err.response) {
        remaining.push(item);
      }
    }
  }

  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  } catch (_) {}

  return synced;
}
