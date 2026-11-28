import { useEffect, useState } from 'react';
import { ArrowRight, HeartHandshake, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { DonorCard, type PublicDonor } from '../components/DonorCard.tsx';
import { type AppRoute } from '../components/Navbar.tsx';
import { BLOOD_GROUPS, RBC_COMPATIBILITY_MAP } from '../lib/compatibility.ts';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

interface StatsData {
  totalDonors: number;
  availableDonors: number;
  citiesCovered: number;
  verifiedDonations: number;
  cityCounts: { city: string; count: number }[];
  cooldownDays: number;
}

const SAMPLE_CITIES = ['All Cities', 'Mangalore', 'Bangalore', 'Sirsi', 'Mysore', 'Udupi'];

export function HomePage({ onNavigate }: HomePageProps) {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [donors, setDonors] = useState<PublicDonor[]>([]);
  const [selectedCity, setSelectedCity] = useState<string>('Mangalore');
  const [loadingDonors, setLoadingDonors] = useState(true);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [labImgFailed, setLabImgFailed] = useState(false);

  useEffect(() => {
    fetch('/api/stats')
      .then((r) => r.json())
      .then((d: StatsData) => setStats(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoadingDonors(true);
    const query =
      selectedCity === 'All Cities' ? '' : `?city=${encodeURIComponent(selectedCity)}`;
    fetch(`/api/donors/sample${query}`)
      .then((r) => r.json())
      .then((d: { donors?: PublicDonor[] }) => {
        setDonors(d.donors || []);
      })
      .catch(() => setDonors([]))
      .finally(() => setLoadingDonors(false));
  }, [selectedCity]);

  return (
    <div>
      {/* Hero Section: Two-column split with single primary focal image */}
      <section className="bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center space-y-6"
            >
              <p className="text-xs font-semibold tracking-wide text-red-700">
                BLOOD LINK · Every Drop Counts. Every Life Matters.
              </p>

              <h1
                className="font-display font-extrabold tracking-tight text-neutral-900 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', textWrap: 'balance' }}
              >
                Donate Blood, Save Lives
              </h1>

              <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-xl">
                Find compatible blood donors in your city and help someone get a second chance at life.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('find-blood')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-red-600 text-white text-sm font-bold tracking-wide rounded-lg hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  FIND BLOOD
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('become-donor')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-white text-red-800 border border-red-300 text-sm font-bold tracking-wide rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <HeartHandshake className="w-4 h-4" aria-hidden="true" />
                  BECOME A DONOR
                </button>
              </div>

              <p className="text-xs text-neutral-500 pt-1">
                Strict city-only donor matching · Verified mobile OTP accounts · Automatic 90-day recovery cooldown
              </p>
            </motion.div>

            <div className="lg:col-span-6 flex">
              <div className="w-full min-h-[280px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-neutral-200 bg-neutral-100 relative">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_blood_bank_1795794251960.jpg"
                    alt="Clean modern blood donation clinic interior with donor lounge chair"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover lg:h-full"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-red-50 to-white text-center">
                    <span className="font-display text-2xl font-bold text-red-800">
                      BLOOD LINK Clinical Network
                    </span>
                    <span className="text-sm text-neutral-600 mt-2">
                      City-verified donor coordination across Karnataka
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-column KPI strip below hero */}
          <div className="mt-12 pt-8 border-t border-neutral-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <span className="text-xs text-neutral-500 block">Registered Donors</span>
              <span className="font-display text-2xl sm:text-3xl font-bold text-neutral-900 tabular-nums mt-1 block">
                {stats ? stats.totalDonors : '—'}
              </span>
            </div>
            <div>
              <span className="text-xs text-neutral-500 block">Available Right Now</span>
              <span className="font-display text-2xl sm:text-3xl font-bold text-red-600 tabular-nums mt-1 block">
                {stats ? stats.availableDonors : '—'}
              </span>
            </div>
            <div>
              <span className="text-xs text-neutral-500 block">Active Karnataka Cities</span>
              <span className="font-display text-2xl sm:text-3xl font-bold text-neutral-900 tabular-nums mt-1 block">
                {stats ? stats.citiesCovered : '—'}
              </span>
            </div>
            <div>
              <span className="text-xs text-neutral-500 block">Recovery Cooldown Rule</span>
              <span className="font-display text-2xl sm:text-3xl font-bold text-neutral-900 tabular-nums mt-1 block">
                {stats ? `${stats.cooldownDays} Days` : '90 Days'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Sample Donor Directory (Demo Profiles across Karnataka) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-red-700">
              Karnataka Sample Directory · Demo Profiles for Testing
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
              Immediate City-Verified Donor Directory
            </h2>
            <p className="text-sm text-neutral-600">
              Explore fictional demo donor profiles across Mangalore, Bangalore, Sirsi, Mysore, and Udupi. Selecting a city displays only donors registered in that exact city.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('find-blood')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-700 hover:text-red-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Compatibility Search
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* City Segmented Filter Controls */}
        <div
          role="tablist"
          aria-label="Filter sample donors by city"
          className="flex flex-wrap items-center gap-1.5 p-1.5 bg-neutral-100 rounded-xl w-fit mb-8"
        >
          {SAMPLE_CITIES.map((city) => {
            const active = selectedCity === city;
            const cityCount = stats?.cityCounts.find((c) => c.city === city)?.count;
            return (
              <button
                key={city}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCity(city)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  active
                    ? 'bg-white text-red-700 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {city}
                {cityCount !== undefined ? ` (${cityCount})` : ''}
              </button>
            );
          })}
        </div>

        {loadingDonors ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-52 rounded-xl border border-neutral-200 bg-neutral-50 animate-pulse"
              />
            ))}
          </div>
        ) : donors.length === 0 ? (
          <div className="p-8 border border-neutral-200 rounded-xl text-center text-sm text-neutral-600">
            No sample donors found in {selectedCity}.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {donors.map((donor) => (
              <DonorCard key={donor.id} donor={donor} />
            ))}
          </div>
        )}
      </section>

      {/* Clinical Compatibility & 90-Day Recovery System */}
      <section className="bg-neutral-50 border-t border-neutral-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-neutral-200 bg-white min-h-[280px]">
              {!labImgFailed ? (
                <img
                  src="/src/assets/images/feature_hematology_lab_1795794232322.jpg"
                  alt="Hematology blood typing slides and laboratory tubes"
                  referrerPolicy="no-referrer"
                  onError={() => setLabImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 bg-red-50 text-red-800 font-display font-bold">
                  RBC Compatibility & Screening
                </div>
              )}
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-red-700">
                  01. Medically Verified RBC Compatibility & 90-Day Protection
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
                  Exact Match First, Compatible Backup Second
                </h2>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Our search engine separates exact blood group matches from medically compatible red blood cell donors strictly inside the requested city. Once a hospital donation receipt is approved by an administrator, a 90-day cooldown automatically pauses donor visibility to protect donor health.
                </p>
              </div>

              {/* Clean Compatibility Matrix Table */}
              <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Recipient Group</th>
                      <th className="py-2.5 px-4 font-semibold">Compatible Donor Blood Groups (RBC)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {BLOOD_GROUPS.map((bg) => (
                      <tr key={bg} className="hover:bg-neutral-50/60">
                        <td className="py-2 px-4 font-mono font-bold text-red-700 tabular-nums">
                          {bg}
                        </td>
                        <td className="py-2 px-4 font-mono text-neutral-700 tabular-nums">
                          {RBC_COMPATIBILITY_MAP[bg].join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('upload-receipt')}
                  className="px-5 py-2.5 bg-red-800 text-white text-sm font-semibold rounded-lg hover:bg-red-900 transition-colors cursor-pointer"
                >
                  Upload Donation Receipt
                </button>
                <span className="text-xs text-neutral-500">
                  Final transfusion compatibility must always be confirmed by a hospital blood bank.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
