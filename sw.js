const MENU_CACHE_NAME = 'toeic-menu-v1';
const MENU_CACHE_KEY = './__menu__';

function formatLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidDateKey(dateKey) {
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const parts = dateKey.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function dayDiff(startKey, targetKey) {
  const s = startKey.split('-').map(Number);
  const t = targetKey.split('-').map(Number);
  const startUtc = Date.UTC(s[0], s[1] - 1, s[2]);
  const targetUtc = Date.UTC(t[0], t[1] - 1, t[2]);
  return Math.round((targetUtc - startUtc) / 86400000);
}

async function loadNotificationContent() {
  const fallback = {
    title: 'TOEICメニュー',
    body: '今週のメニューがまだ入っていません',
  };
  try {
    const cache = await caches.open(MENU_CACHE_NAME);
    const res = await cache.match(new URL(MENU_CACHE_KEY, self.registration.scope).href);
    if (!res) return fallback;
    const data = await res.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fallback;
    if (data.version !== 1 || !isValidDateKey(data.start) || !Array.isArray(data.days)) {
      return fallback;
    }
    const todayKey = formatLocalDateKey(new Date());
    const index = dayDiff(data.start, todayKey);
    if (index < 0 || index >= data.days.length) return fallback;
    const day = data.days[index];
    if (!day || typeof day !== 'object' || typeof day.label !== 'string') return fallback;
    if (day.label.trim() === '') {
      return {
        title: '今日のTOEICメニュー',
        body: '今日は休みの日です',
      };
    }
    return {
      title: '今日のTOEICメニュー',
      body: day.label,
    };
  } catch {
    return fallback;
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const { title, body } = await loadNotificationContent();
      await self.registration.showNotification(title, {
        body,
        tag: 'toeic-today',
        renotify: true,
        lang: 'ja',
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const matching = allClients.filter(
        (client) => typeof client.url === 'string' && client.url.startsWith(scope)
      );
      if (matching.length > 0) {
        const target = matching.find((client) => client.focused) || matching[0];
        try {
          await target.focus();
        } catch {
          // 前に出せなくても、今日の項目は開く
        }
        target.postMessage({ type: 'open-today' });
        return;
      }
      await self.clients.openWindow(new URL('./#today', scope).href);
    })()
  );
});
