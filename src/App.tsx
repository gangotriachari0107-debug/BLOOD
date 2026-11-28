import { useEffect, useState } from 'react';
import { AuthProvider } from './context/AuthContext.tsx';
import { Navbar, type AppRoute } from './components/Navbar.tsx';
import { Footer } from './components/Footer.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { FindBloodPage } from './pages/FindBloodPage.tsx';
import { AuthRegisterPage } from './pages/AuthRegisterPage.tsx';
import { UploadReceiptPage } from './pages/UploadReceiptPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';

const VALID_ROUTES: AppRoute[] = [
  'home',
  'find-blood',
  'become-donor',
  'upload-receipt',
  'profile',
  'login',
  'admin',
];

function getInitialRoute(): AppRoute {
  const hash = window.location.hash.replace(/^#\/?/, '') as AppRoute;
  return VALID_ROUTES.includes(hash) ? hash : 'home';
}

function BloodLinkShell() {
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    window.location.hash = next === 'home' ? '' : `#/${next}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onHashChange = () => {
      setRoute(getInitialRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-white text-neutral-900">
      <Navbar currentRoute={route} onNavigate={navigate} />
      <main className="flex-1">
        {route === 'home' && <HomePage onNavigate={navigate} />}
        {route === 'find-blood' && <FindBloodPage />}
        {route === 'become-donor' && (
          <AuthRegisterPage mode="register" onSuccess={navigate} />
        )}
        {route === 'login' && (
          <AuthRegisterPage mode="login" onSuccess={navigate} />
        )}
        {route === 'upload-receipt' && <UploadReceiptPage onNavigate={navigate} />}
        {route === 'profile' && <ProfilePage onNavigate={navigate} />}
        {route === 'admin' && <AdminDashboardPage />}
      </main>
      <Footer onNavigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BloodLinkShell />
    </AuthProvider>
  );
}
