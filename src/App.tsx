// ניתוב ושמירה על הגישה: מחובר → פעיל ומאושר → (מנהל). הבדיקה האמיתית נעשית בשרת (RLS ו-RPC);
// כאן רק מכוונים כל משתמש למסך הנכון.
import { lazy, Suspense } from 'react';
import { Navigate, Outlet, createBrowserRouter, useLocation, useRouteError } from 'react-router';
import { useAuth } from './auth/AuthProvider';
import { Shell } from './components/Shell';
import { LoadingCar } from './components/Road';
import { Button, ErrorBox } from './components/ui';
import { isConfigured } from './lib/supabase';

const Login = lazy(() => import('./pages/auth/Login'));
const Register = lazy(() => import('./pages/auth/Register'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'));
const Pending = lazy(() => import('./pages/auth/Pending'));
const ChangePassword = lazy(() => import('./pages/auth/ChangePassword'));
const NotConfigured = lazy(() => import('./pages/auth/NotConfigured'));

const Home = lazy(() => import('./pages/user/Home'));
const NewReservation = lazy(() => import('./pages/user/NewReservation'));
const MyReservations = lazy(() => import('./pages/user/MyReservations'));
const CalendarPage = lazy(() => import('./pages/user/CalendarPage'));
const Notifications = lazy(() => import('./pages/user/Notifications'));
const Profile = lazy(() => import('./pages/user/Profile'));
const Guidelines = lazy(() => import('./pages/user/Guidelines'));

const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const Requests = lazy(() => import('./pages/admin/Requests'));
const Bookings = lazy(() => import('./pages/admin/Bookings'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage'));
const MaintenancePage = lazy(() => import('./pages/admin/MaintenancePage'));
const EmailsPage = lazy(() => import('./pages/admin/EmailsPage'));
const HistoryPage = lazy(() => import('./pages/admin/HistoryPage'));
const AuditPage = lazy(() => import('./pages/admin/AuditPage'));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage'));

function Full({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<LoadingCar />}>{children}</Suspense>;
}

/** מסכי כניסה/הרשמה: מי שכבר מחובר עובר הלאה */
function PublicOnly() {
  const { session, ready, recovering } = useAuth();
  if (!isConfigured) return <Full><NotConfigured /></Full>;
  if (!ready) return <LoadingCar />;
  if (session && !recovering) return <Navigate to="/" replace />;
  return <Full><Outlet /></Full>;
}

function RequireSession() {
  const { session, ready, recovering, profile, profileLoading, profileError, retryProfile, isActive, signOut } = useAuth();
  const location = useLocation();
  if (!isConfigured) return <Full><NotConfigured /></Full>;
  if (!ready) return <LoadingCar />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (recovering) return <Navigate to="/reset-password" replace />;
  if (profileLoading) return <LoadingCar label="טוען את החשבון…" />;
  if (profileError || !profile) {
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorBox error={profileError ?? new Error('טעינת החשבון נכשלה.')} onRetry={retryProfile} />
        <Button variant="ghost" block className="mt-3" onClick={signOut}>יציאה וחזרה לדף הכניסה</Button>
      </div>
    );
  }
  if (!isActive) return <Full><Pending /></Full>;
  if (profile.must_change_password) return <Full><ChangePassword forced /></Full>;
  return <Outlet />;
}

function RequireAdmin() {
  const { isAdmin } = useAuth();
  return isAdmin ? <Outlet /> : <Navigate to="/" replace />;
}

function HomeSwitch() {
  const { isAdmin } = useAuth();
  return isAdmin ? <Navigate to="/admin" replace /> : <Home />;
}

/** כשמסך לא נטען (בדרך כלל אחרי עדכון גרסה או בלי חיבור) – הודעה בעברית במקום מסך שגיאה טכני */
function RouteError() {
  const error = useRouteError();
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (import.meta.env.DEV) console.error(error);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-16 text-center" role="alert">
      <h1 className="text-xl font-semibold text-ink">המסך הזה לא נטען</h1>
      <p className="text-[15px] leading-relaxed text-ink-soft">
        {offline
          ? 'אין חיבור לאינטרנט כרגע. כשהחיבור יחזור, טענו את הדף מחדש.'
          : 'ייתכן שהאפליקציה עודכנה בזמן שהייתה פתוחה. טעינה מחדש של הדף תפתור את זה.'}
      </p>
      <Button onClick={() => window.location.reload()}>טעינה מחדש</Button>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    element: <PublicOnly />,
    errorElement: <Full><RouteError /></Full>,
    children: [
      { path: '/login', element: <Login /> },
      { path: '/register', element: <Register /> },
      { path: '/forgot-password', element: <ForgotPassword /> },
    ],
  },
  { path: '/reset-password', element: <Full><ResetPassword /></Full>, errorElement: <Full><RouteError /></Full> },
  {
    element: <RequireSession />,
    children: [
      {
        element: <Shell />,
        children: [{ errorElement: <RouteError />, children: [
          { path: '/', element: <HomeSwitch /> },
          { path: '/home', element: <Home /> },
          { path: '/new', element: <NewReservation /> },
          { path: '/reservations', element: <MyReservations /> },
          { path: '/calendar', element: <CalendarPage /> },
          { path: '/notifications', element: <Notifications /> },
          { path: '/profile', element: <Profile /> },
          { path: '/change-password', element: <ChangePassword /> },
          { path: '/guidelines', element: <Guidelines /> },
          {
            path: '/admin',
            element: <RequireAdmin />,
            children: [
              { index: true, element: <Dashboard /> },
              { path: 'requests', element: <Requests /> },
              { path: 'bookings', element: <Bookings /> },
              { path: 'users', element: <UsersPage /> },
              { path: 'maintenance', element: <MaintenancePage /> },
              { path: 'emails', element: <EmailsPage /> },
              { path: 'sms', element: <Navigate to="/admin/emails" replace /> },
              { path: 'history', element: <HistoryPage /> },
              { path: 'audit', element: <AuditPage /> },
              { path: 'settings', element: <SettingsPage /> },
            ],
          },
          { path: '*', element: <Navigate to="/" replace /> },
        ] }],
      },
    ],
    errorElement: <Full><RouteError /></Full>,
  },
]);
