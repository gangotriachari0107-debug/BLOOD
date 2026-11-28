import { BloodDropLogo, type AppRoute } from './Navbar.tsx';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="bg-neutral-50 border-t border-neutral-200 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <BloodDropLogo className="w-5 h-6" />
              <span className="font-display text-base font-extrabold tracking-tight text-neutral-900">
                BLOOD <span className="text-red-600">LINK</span>
              </span>
            </div>
            <p className="text-sm font-medium text-red-800">
              Every Drop Counts. Every Life Matters.
            </p>
            <p className="text-sm text-neutral-600 leading-relaxed max-w-sm">
              City-verified blood donor directory and donation management portal designed for rapid local coordination and safe donor recovery tracking.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-neutral-900 mb-3">Directory & Portal</h3>
            <ul className="space-y-2 text-sm text-neutral-600">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('find-blood')}
                  className="hover:text-red-700 transition-colors cursor-pointer"
                >
                  Find Compatible Blood Donors
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('become-donor')}
                  className="hover:text-red-700 transition-colors cursor-pointer"
                >
                  Register as a Mobile-Verified Donor
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('upload-receipt')}
                  className="hover:text-red-700 transition-colors cursor-pointer"
                >
                  Upload Donation Receipt
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="hover:text-red-700 transition-colors cursor-pointer"
                >
                  Admin Dashboard (Authorized Only)
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-neutral-900">Clinical Safety Notice</h3>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Final transfusion compatibility, cross-matching, and donor medical clearance must always be confirmed by an authorized hospital blood bank.
            </p>
            <p className="text-xs text-neutral-500">
              Sample directory profiles are clearly labeled as Demo Profiles for testing.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-neutral-500">
          <span>BLOOD LINK — Smart Blood Donor Directory and Management System</span>
          <span>Mobile OTP Verification · Strict City Filtering · 90-Day Cooldown Governance</span>
        </div>
      </div>
    </footer>
  );
}
