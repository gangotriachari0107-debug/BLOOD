import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export type AppRoute =
  | 'home'
  | 'find-blood'
  | 'become-donor'
  | 'upload-receipt'
  | 'profile'
  | 'login'
  | 'admin';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function BloodDropLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 34"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M14 2C14 2 3 14.3 3 21.5C3 27.8513 7.92487 32.5 14 32.5C20.0751 32.5 25 27.8513 25 21.5C25 14.3 14 2 14 2Z"
        fill="#DC2626"
      />
      <path
        d="M14 15.5V24.5M9.5 20H18.5"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Navbar({ currentRoute, onNavigate }: NavbarProps) {
  const { account, adminToken, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { route: AppRoute; label: string }[] = [
    { route: 'home', label: 'Home' },
    { route: 'find-blood', label: 'Find Blood' },
    { route: 'become-donor', label: 'Become a Donor' },
    { route: 'upload-receipt', label: 'Upload Receipt' },
    { route: 'profile', label: 'My Profile' },
  ];

  if (adminToken) {
    navItems.push({ route: 'admin', label: 'Admin Dashboard' });
  }

  const handleLinkClick = (route: AppRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark + blood-drop icon */}
        <button
          type="button"
          onClick={() => handleLinkClick('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 rounded"
        >
          <BloodDropLogo className="w-6 h-7 shrink-0" />
          <span className="font-display text-lg font-extrabold tracking-tight text-neutral-900">
            BLOOD <span className="text-red-600">LINK</span>
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-6 text-sm font-medium text-neutral-600"
        >
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleLinkClick(item.route)}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-red-600 text-red-700 font-semibold'
                    : 'border-transparent hover:text-neutral-900 hover:border-neutral-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {account ? (
            <button
              type="button"
              onClick={() => {
                logout();
                handleLinkClick('home');
              }}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleLinkClick('login')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Login / Register
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden p-2.5 text-neutral-700 hover:text-neutral-900 border border-neutral-200 rounded-lg cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-neutral-200 bg-white px-4 py-4 space-y-1">
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleLinkClick(item.route)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors block ${
                  active ? 'bg-red-50 text-red-700 font-semibold' : 'text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {!adminToken && (
            <button
              type="button"
              onClick={() => handleLinkClick('admin')}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-neutral-600 hover:bg-neutral-50 block"
            >
              Admin Dashboard
            </button>
          )}
          <div className="pt-2 border-t border-neutral-100">
            {account ? (
              <button
                type="button"
                onClick={() => {
                  logout();
                  handleLinkClick('home');
                }}
                className="w-full px-4 py-2.5 text-sm font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg"
              >
                Sign Out ({account.user.full_name})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleLinkClick('login')}
                className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-red-600 rounded-lg"
              >
                Login / Register
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
