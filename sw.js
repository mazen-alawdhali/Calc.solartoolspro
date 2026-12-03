const CACHE_NAME = 'solar-calc-v29-cache';
const NETWORK_TIMEOUT_MS = 3000;

const urlsToCache = [
  '/',
  '/index.html',
  '/site.webmanifest',
  '/favicon.ico',
  '/favicon.svg',
  '/favicon-96x96.png',
  '/apple-touch-icon.png',
  '/web-app-manifest-192x192.png',
  '/web-app-manifest-512x512.png',
  'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@700&display=swap'
];

// تنصيب التطبيق وتخزين الملفات في ذاكرة الجوال
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('تم حفظ الملفات للعمل أوفلاين بنجاح');
      return cache.addAll(urlsToCache).then(() =>
        fetch('https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@700&display=swap')
          .then(r => r.text())
          .then(css => {
            const fontUrls = css.match(/https:\/\/fonts\.gstatic\.com\/[^)]+/g);
            return fontUrls ? cache.addAll(fontUrls) : null;
          })
          .catch(() => {})
      );
    }).then(() => self.skipWaiting()) // إجبار المتصفح على تفعيل النسخة الجديدة فوراً دون انتظار
  );
});

// تفعيل السيرفيس وركر ومسح الكاش القديم تلقائياً
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            console.log('تم مسح الكاش القديم:', cacheName);
            return caches.delete(cacheName); // حذف الإصدارات القديمة
          }
        })
      );
    }).then(() => self.clients.claim()) // السيطرة المباشرة على كل النوافذ المفتوحة للتطبيق
  );
});

// استراتيجية التشغيل المحلي الفوري لصفحات التنقل + Network-First بمهلة 3 ثوانٍ لبقية الموارد
self.addEventListener('fetch', (event) => {
    // تتجاهل الطلبات الخارجية مثل APIs أو روابط تحليلات الزيارات وتسمح بخطوط جوجل
    const isGoogleFont = event.request.url.startsWith('https://fonts.googleapis.com') || event.request.url.startsWith('https://fonts.gstatic.com');
    if (event.request.method !== 'GET' || (!event.request.url.startsWith(self.location.origin) && !isGoogleFont)) {
        return;
    }

    if (event.request.mode === 'navigate') {
        const reqPath = new URL(event.request.url).pathname;
        const cacheKey = reqPath === '/' ? '/index.html' : reqPath;
        event.respondWith(
            caches.match(cacheKey).then((cached) => {
                const net = fetch(event.request).then((res) => {
                    if (res && res.status === 200) {
                        const clone = res.clone();
                        caches.open(CACHE_NAME).then((c) => c.put(cacheKey, clone));
                    }
                    return res;
                }).catch(() => cached || caches.match('/index.html'));
                return cached || net;
            })
        );
        return;
    }

    event.respondWith(
        new Promise((resolve) => {
            let isTimedOut = false;

            // مؤقت المهلة (3 ثوانٍ)
            const timeoutId = setTimeout(() => {
                if (isTimedOut) return;
                isTimedOut = true;
                caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
                    if (cachedResponse) {
                        resolve(cachedResponse);
                    }
                });
            }, NETWORK_TIMEOUT_MS);

            // محاولة الجلب من الشبكة أولاً
            fetch(event.request).then((networkResponse) => {
                clearTimeout(timeoutId);

                // إذا نجح الاتصال وكانت الاستجابة سليمة، نحدث الكاش ونرجع الملف الجديد
                if (networkResponse && networkResponse.status === 200) {
                    const responseToCache = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseToCache);
                    });

                    if (!isTimedOut) {
                        resolve(networkResponse);
                    }
                } else {
                    // إذا أرجع السيرفر خطأ، نرجع النسخة المحفوظة من الكاش
                    if (!isTimedOut) {
                        caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
                            resolve(cachedResponse || networkResponse);
                        });
                    }
                }
            }).catch(() => {
                // في حالة انقطاع الشبكة (الأوفلاين) قبل انقضاء المهلة
                clearTimeout(timeoutId);
                if (!isTimedOut) {
                    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
                        resolve(cachedResponse || new Response('Offline', { status: 503, statusText: 'Service Unavailable' }));
                    });
                }
            });
        })
    );
});

// استقبال أمر تخطي الانتظار من الشريط العائم لتفعيل التحديث فوراً عند النقر على "تحديث الآن"
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
