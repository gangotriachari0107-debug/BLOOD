import { useState } from 'react';
import { CheckCircle2, Phone, ShieldCheck } from 'lucide-react';
import { useAuth, type DonorAccount } from '../context/AuthContext.tsx';
import { type AppRoute } from '../components/Navbar.tsx';
import {
  BLOOD_GROUPS,
  getCitiesForDistrict,
  getDistrictsForState,
  getStates,
  type BloodGroup,
} from '../lib/compatibility.ts';

interface AuthRegisterPageProps {
  mode: 'login' | 'register';
  onSuccess: (route: AppRoute) => void;
}

export function AuthRegisterPage({ mode, onSuccess }: AuthRegisterPageProps) {
  const { setSession } = useAuth();

  // Step state: 'phone' -> 'otp' -> 'register'
  const [step, setStep] = useState<'phone' | 'otp' | 'register'>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [registrationToken, setRegistrationToken] = useState('');

  // Donor registration fields (strictly after Mobile OTP verification)
  const states = getStates();
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('25');
  const [gender, setGender] = useState('Male');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>('B-');
  const [weight, setWeight] = useState('65');
  const [stateVal, setStateVal] = useState(states[0] || 'Karnataka');
  const [districtVal, setDistrictVal] = useState('Dakshina Kannada');
  const [cityVal, setCityVal] = useState('Mangalore');
  const [address, setAddress] = useState('');
  const [lastDonationDate, setLastDonationDate] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const districts = getDistrictsForState(stateVal);
  const cities = getCitiesForDistrict(stateVal, districtVal);

  const handleStateChange = (nextState: string) => {
    setStateVal(nextState);
    const nextDists = getDistrictsForState(nextState);
    const firstDist = nextDists[0] || '';
    setDistrictVal(firstDist);
    const nextCities = getCitiesForDistrict(nextState, firstDist);
    setCityVal(nextCities[0] || '');
  };

  const handleDistrictChange = (nextDistrict: string) => {
    setDistrictVal(nextDistrict);
    const nextCities = getCitiesForDistrict(stateVal, nextDistrict);
    setCityVal(nextCities[0] || '');
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneInput }),
      });
      const data = (await res.json()) as {
        phone?: string;
        previewOtp?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Could not send OTP.');
        return;
      }
      setNormalizedPhone(data.phone || phoneInput);
      setPreviewOtp(data.previewOtp || null);
      setStep('otp');
    } catch {
      setError('Network error sending OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalizedPhone, otp: otpInput }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        existingUser?: boolean;
        token?: string;
        account?: DonorAccount;
        registrationToken?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'OTP verification failed.');
        return;
      }
      if (data.existingUser && data.token && data.account) {
        setSession(data.token, data.account);
        onSuccess('profile');
      } else if (data.registrationToken) {
        setRegistrationToken(data.registrationToken);
        setStep('register');
      }
    } catch {
      setError('Network error verifying OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          registrationToken,
          fullName,
          age: Number(age),
          gender,
          bloodGroup,
          weight: Number(weight),
          state: stateVal,
          district: districtVal,
          city: cityVal,
          address,
          lastDonationDate: lastDonationDate || null,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        account?: DonorAccount;
        error?: string;
      };
      if (!res.ok || !data.token || !data.account) {
        setError(data.error || 'Registration failed.');
        return;
      }
      setSession(data.token, data.account);
      onSuccess('profile');
    } catch {
      setError('Network error completing registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
      <div className="space-y-2 mb-8">
        <p className="text-xs font-semibold text-red-700">
          Mobile OTP Verification Only · No Aadhaar or Email Required
        </p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-900">
          {mode === 'register' ? 'Become a Verified Blood Donor' : 'Donor Login & Registration'}
        </h1>
        <p className="text-sm text-neutral-600">
          Verify your mobile number via 6-digit OTP. Existing donors sign right into their dashboard; new numbers continue directly to donor registration.
        </p>
      </div>

      <div className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Progress Step Indicator */}
        <div className="flex items-center gap-3 text-xs font-semibold border-b border-neutral-100 pb-4">
          <span className={step === 'phone' ? 'text-red-700' : 'text-neutral-500'}>
            1. Mobile Number
          </span>
          <span className="text-neutral-300">/</span>
          <span className={step === 'otp' ? 'text-red-700' : 'text-neutral-500'}>
            2. OTP Verification
          </span>
          <span className="text-neutral-300">/</span>
          <span className={step === 'register' ? 'text-red-700' : 'text-neutral-500'}>
            3. Donor Profile
          </span>
        </div>

        {/* Step 1: Mobile Number */}
        {step === 'phone' && (
          <form onSubmit={handleSendOtp} className="space-y-5">
            <div>
              <label htmlFor="otp-phone" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Mobile Number *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3" />
                <input
                  id="otp-phone"
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="Enter 10-digit mobile (e.g. 9845012345)"
                  className="w-full pl-10 pr-4 py-2.5 text-sm font-mono tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
              <p className="text-xs text-neutral-500 mt-1.5">
                Only verified mobile users can create or manage an active donor account.
              </p>
            </div>

            {/* Quick demo test shortcuts */}
            <div className="p-3.5 bg-neutral-50 border border-neutral-200 rounded-xl space-y-2">
              <p className="text-xs font-medium text-neutral-700">
                Quick-fill a Demo Profile mobile number to test Login & Dashboard:
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPhoneInput('+919000010001')}
                  className="px-3 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded-lg hover:border-red-400 cursor-pointer"
                >
                  Rahul (B-, Mangalore): +919000010001
                </button>
                <button
                  type="button"
                  onClick={() => setPhoneInput('+919000010015')}
                  className="px-3 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded-lg hover:border-red-400 cursor-pointer"
                >
                  Pranav (90-Day Cooldown): +919000010015
                </button>
              </div>
            </div>

            {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto px-6 py-3 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Sending OTP...' : 'Send Mobile OTP'}
            </button>
          </form>
        )}

        {/* Step 2: OTP Verification */}
        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="text-sm text-neutral-700 space-y-1">
                <p>
                  Enter the 6-digit OTP sent to{' '}
                  <strong className="font-mono">{normalizedPhone}</strong>.
                </p>
                {previewOtp && (
                  <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5 font-mono inline-block">
                    Preview SMS Code (Local Mode): <strong>{previewOtp}</strong>
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="otp-code" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                6-Digit OTP Code *
              </label>
              <input
                id="otp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-full max-w-xs px-4 py-2.5 text-lg font-mono tracking-widest tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={loading || otpInput.length !== 6}
                className="px-6 py-3 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Verifying...' : 'Verify OTP & Continue'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setOtpInput('');
                  setError('');
                }}
                className="px-4 py-3 text-sm font-medium text-neutral-600 hover:text-neutral-900 cursor-pointer"
              >
                Change Number
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Complete Donor Registration */}
        {step === 'register' && (
          <form onSubmit={handleCompleteRegistration} className="space-y-5">
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-sm text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Mobile verified (<strong className="font-mono">{normalizedPhone}</strong>). Complete your donor profile below.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Age (18–65) *
                </label>
                <input
                  type="number"
                  min={18}
                  max={65}
                  required
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Gender *
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Blood Group *
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono font-semibold border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Weight (kg, min 45) *
                </label>
                <input
                  type="number"
                  min={45}
                  max={200}
                  step="0.5"
                  required
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  State *
                </label>
                <select
                  value={stateVal}
                  onChange={(e) => handleStateChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
                >
                  {states.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  District *
                </label>
                <select
                  value={districtVal}
                  onChange={(e) => handleDistrictChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
                >
                  {districts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  City *
                </label>
                <select
                  required
                  value={cityVal}
                  onChange={(e) => setCityVal(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
                >
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Last Blood Donation Date (Optional)
                </label>
                <input
                  type="date"
                  value={lastDonationDate}
                  onChange={(e) => setLastDonationDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Residential Address (Private — never shown publicly) *
                </label>
                <textarea
                  required
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House/Apartment, Street, Landmark"
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto px-6 py-3 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Creating Verified Donor Account...' : 'Complete Donor Registration'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
