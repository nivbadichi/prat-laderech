// פרט לדרך – Service Worker
// שומר במטמון רק את מעטפת האפליקציה וקבצים סטטיים מאותו מקור.
// לעולם לא שומר תשובות פרטיות: שום בקשה ל-Supabase (נתונים, התחברות, פונקציות) לא עוברת כאן.
const SHELL = 'prat-shell-v2';
const ASSETS = 'prat-assets-v2';
const KEEP = [SHELL, ASSETS];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon.svg'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // כל מה שלא מאותו מקור (Supabase, גופנים חיצוניים) – ישר לרשת, בלי מטמון
  if (url.origin !== self.location.origin) return;

  // ניווט: קודם הרשת (כדי שגרסה חדשה תגיע מיד), ורק בלי חיבור – המעטפת השמורה
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/').then((r) => r || Response.error())),
    );
    return;
  }

  // קבצים עם גיבוב בשם (לא משתנים) ואייקונים: מהמטמון, ואם אין – מהרשת ונשמר
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            // שומרים רק קובץ אמיתי. כשקובץ חסר (למשל אחרי עדכון) השרת עלול להחזיר את דף הבית –
            // את זה לא שומרים, אחרת הדף השגוי היה נשאר במטמון גם אחרי שהקובץ חוזר.
            const type = res.headers.get('content-type') || '';
            if (res.ok && res.type === 'basic' && !type.includes('text/html')) {
              const copy = res.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
  // כל השאר – התנהגות רגילה של הדפדפן
});

// התראות Push: הכותרת, הטקסט והקישור מגיעים מהשרת
self.addEventListener('push', (event) => {
  let data = { title: 'פרט לדרך', body: '', url: '/' };
  try {
    data = { ...data, ...event.data.json() };
  } catch (_) {
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      dir: 'rtl',
      lang: 'he',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let path = '/';
  try {
    const u = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
    if (u.origin === self.location.origin) path = u.pathname + u.search;
  } catch (_) {}
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          c.navigate(path);
          return c.focus();
        }
      }
      return self.clients.openWindow(path);
    }),
  );
});
