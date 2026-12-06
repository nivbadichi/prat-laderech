import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from './auth/AuthProvider';
import { CelebrationProvider } from './components/Celebration';
import { router } from './App';
import { AppError } from './lib/errors';
import './index.css';

// הנתונים נשמרים בזיכרון בלבד בזמן שהאפליקציה פתוחה (לא ב-localStorage)
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (count, err) => !(err instanceof AppError && ['42501', 'PGRST301'].includes(err.code ?? '')) && count < 2,
    },
    mutations: { retry: false },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CelebrationProvider>
          <RouterProvider router={router} />
        </CelebrationProvider>
      </AuthProvider>
      <Toaster
        position="top-center"
        dir="rtl"
        richColors
        closeButton
        offset={{ top: 'calc(env(safe-area-inset-top) + 12px)' }}
        mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 64px)' }}
        toastOptions={{ style: { fontFamily: 'inherit', fontSize: '15px' } }}
      />
    </QueryClientProvider>
  </StrictMode>,
);

// אחרי עדכון גרסה, לשונית פתוחה עדיין מחזיקה את שמות הקבצים הישנים ומסך שנפתח לראשונה לא נטען.
// טוענים את הדף מחדש פעם אחת (לא יותר מפעם בחצי דקה, כדי לא להיכנס ללולאה כשאין חיבור).
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('prat-reloaded-at') ?? 0);
  if (Date.now() - last < 30_000 || !navigator.onLine) return;
  event.preventDefault();
  sessionStorage.setItem('prat-reloaded-at', String(Date.now()));
  window.location.reload();
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* בלי Service Worker האפליקציה עדיין עובדת, רק בלי התקנה ו-Push */
    });
  });
}
