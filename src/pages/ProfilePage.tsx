import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Edit3, Eye, LogOut, Upload, X } from 'lucide-react';
import { useAuth, type DonorAccount } from '../context/AuthContext.tsx';
import { type AppRoute } from '../components/Navbar.tsx';
import {
  getCitiesForDistrict,
  getDistrictsForState,
  getStates,
} from '../lib/compatibility.ts';

interface ProfilePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function ProfilePage({ onNavigate }: ProfilePageProps) {
  const { token, account, setAccount, refreshProfile, logout } = useAuth();

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [weight, setWeight] = useState('');
  const [stateVal, setStateVal] = useState('Karnataka');
  const [districtVal, setDistrictVal] = useState('');
  const [cityVal, setCityVal] = useState('');
  const [address, setAddress] = useState('');
  const [lastDonationDate, setLastDonationDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');

  useEffect(() => {
    if (token) {
      refreshProfile();
    }
  }, [token, refreshProfile]);

  useEffect(() => {
    if (account?.profile) {
      setFullName(account.user.full_name);
      setAge(String(account.profile.age));
      setWeight(String(account.profile.weight));
      setStateVal(account.profile.state);
      setDistrictVal(account.profile.district);
      setCityVal(account.profile.city);
      setAddress(account.profile.address);
      setLastDonationDate(account.profile.last_donation_date || '');
    }
  }, [account]);

  if (!token || !account || !account.profile) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-neutral-900">
            My Donor Profile
          </h1>
          <p className="text-sm text-neutral-600">
            Sign in with your mobile number via OTP to manage availability, edit your city/weight, view your 90-day eligibility countdown, and track donation receipts.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="px-6 py-3 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 cursor-pointer"
          >
            Login / Register via Mobile OTP
          </button>
        </div>
      </div>
    );
  }

  const profile = account.profile;
  const eligibility = account.eligibility;
  const inCooldown =
    eligibility.cooldown_status === 'Cooldown Active' && eligibility.days_remaining > 0;

  const states = getStates();
  const districts = getDistrictsForState(stateVal);
  const cities = getCitiesForDistrict(stateVal, districtVal);

  const handleToggleAvailability = async (nextStatus: 'Available' | 'Temporarily Unavailable') => {
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const res = await fetch('/api/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ availabilityStatus: nextStatus }),
      });
      const data = (await res.json()) as { account?: DonorAccount; error?: string };
      if (!res.ok || !data.account) {
        setError(data.error || 'Could not update availability.');
        return;
      }
      setAccount(data.account);
      setMessage(`Availability updated to ${nextStatus}.`);
    } catch {
      setError('Network error updating availability.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const res = await fetch('/api/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName,
          age: Number(age),
          weight: Number(weight),
          state: stateVal,
          district: districtVal,
          city: cityVal,
          address,
          lastDonationDate: lastDonationDate || null,
        }),
      });
      const data = (await res.json()) as { account?: DonorAccount; error?: string };
      if (!res.ok || !data.account) {
        setError(data.error || 'Could not save profile changes.');
        return;
      }
      setAccount(data.account);
      setEditing(false);
      setMessage('Donor profile updated.');
    } catch {
      setError('Network error saving profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleViewReceipt = async (recordId: string, label: string, mime: string) => {
    const res = await fetch(`/api/receipts/${encodeURIComponent(recordId)}/file`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    setPreviewTitle(label);
    setPreviewMime(mime || blob.type);
    setPreviewUrl(URL.createObjectURL(blob));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 pb-6">
        <div>
          <p className="text-xs font-semibold text-red-700">
            Verified Mobile Account · {account.user.phone}
            {profile.is_demo ? ' · Demo Profile' : ''}
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-900 mt-1">
            {account.user.full_name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('upload-receipt')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Donation Receipt
          </button>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-neutral-300 text-neutral-800 text-xs font-semibold rounded-lg hover:bg-neutral-50 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            {editing ? 'Cancel Edit' : 'Edit Profile'}
          </button>
          <button
            type="button"
            onClick={() => {
              logout();
              onNavigate('home');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-neutral-200 text-neutral-600 text-xs font-semibold rounded-lg hover:text-red-700 hover:border-red-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Log Out
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-sm text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Eligibility & Cooldown Countdown Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs text-neutral-500 block">Current Availability</span>
              <span
                className={`font-display text-xl font-bold mt-0.5 block ${
                  profile.availability_status === 'Available'
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {profile.availability_status}
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center">
              <span className="font-mono text-base font-bold text-red-700">
                {profile.blood_group}
              </span>
            </div>
          </div>

          {inCooldown && eligibility.next_eligible_date ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
                <Clock className="w-4 h-4 shrink-0" />
                <span>{eligibility.cooldown_days}-Day Recovery Cooldown Active</span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                <div>
                  <span className="text-amber-800/80 block">Next Eligible Date</span>
                  <strong className="font-mono text-sm text-amber-950 tabular-nums">
                    {eligibility.next_eligible_date}
                  </strong>
                </div>
                <div>
                  <span className="text-amber-800/80 block">Days Remaining</span>
                  <strong className="font-mono text-sm text-amber-950 tabular-nums">
                    {eligibility.days_remaining} days
                  </strong>
                </div>
              </div>
              <p className="text-xs text-amber-900/90 leading-relaxed pt-1">
                Your account remains active while you are hidden from blood search results. Once the cooldown expires, you may mark yourself Available again subject to medical screening.
              </p>
            </div>
          ) : (
            <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl space-y-2">
              <span className="text-xs text-neutral-500 block">Eligibility Status</span>
              <p className="text-sm font-semibold text-neutral-900">
                {eligibility.cooldown_status === 'Eligible'
                  ? 'Eligible to Donate (No Active Cooldown)'
                  : eligibility.cooldown_status}
              </p>
              {eligibility.next_eligible_date && (
                <p className="text-xs text-neutral-600 tabular-nums">
                  Last cooldown ended: {eligibility.next_eligible_date}
                </p>
              )}
              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving || profile.availability_status === 'Available'}
                  onClick={() => handleToggleAvailability('Available')}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    profile.availability_status === 'Available'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-neutral-300 text-neutral-700 hover:border-emerald-500 cursor-pointer'
                  }`}
                >
                  Mark Available
                </button>
                <button
                  type="button"
                  disabled={saving || profile.availability_status === 'Temporarily Unavailable'}
                  onClick={() => handleToggleAvailability('Temporarily Unavailable')}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    profile.availability_status === 'Temporarily Unavailable'
                      ? 'bg-amber-600 text-white'
                      : 'bg-white border border-neutral-300 text-neutral-700 hover:border-amber-500 cursor-pointer'
                  }`}
                >
                  Pause Availability
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Profile Details or Edit Form */}
        <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-2xl p-6">
          {!editing ? (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-neutral-900 border-b border-neutral-100 pb-3">
                Registered Donor Details
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-neutral-500">Mobile Number (Verified)</dt>
                  <dd className="font-mono font-medium text-neutral-900 tabular-nums mt-0.5">
                    {account.user.phone}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Blood Group</dt>
                  <dd className="font-mono font-bold text-red-700 mt-0.5">{profile.blood_group}</dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">City / District / State</dt>
                  <dd className="font-medium text-neutral-900 mt-0.5">
                    {profile.city}, {profile.district}, {profile.state}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Age & Weight</dt>
                  <dd className="font-medium text-neutral-900 tabular-nums mt-0.5">
                    {profile.age} yrs · {profile.weight} kg ({profile.gender})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Last Donation Date</dt>
                  <dd className="font-mono font-medium text-neutral-900 tabular-nums mt-0.5">
                    {profile.last_donation_date || 'No recorded donation'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Next Eligible Date</dt>
                  <dd className="font-mono font-medium text-neutral-900 tabular-nums mt-0.5">
                    {eligibility.next_eligible_date || 'Immediately Eligible'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-neutral-500">Private Address (Visible Only to You & Admins)</dt>
                  <dd className="font-medium text-neutral-800 mt-0.5">{profile.address}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h2 className="font-display text-lg font-bold text-neutral-900 border-b border-neutral-100 pb-3">
                Edit Donor Profile
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Age (18–65)</label>
                  <input
                    type="number"
                    min={18}
                    max={65}
                    required
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    min={45}
                    step="0.5"
                    required
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">State</label>
                  <select
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg bg-white"
                  >
                    {states.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">District</label>
                  <select
                    value={districtVal}
                    onChange={(e) => {
                      const d = e.target.value;
                      setDistrictVal(d);
                      const c = getCitiesForDistrict(stateVal, d);
                      setCityVal(c[0] || '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg bg-white"
                  >
                    {districts.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">City</label>
                  <select
                    value={cityVal}
                    onChange={(e) => setCityVal(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg bg-white"
                  >
                    {cities.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Last Donation Date</label>
                  <input
                    type="date"
                    value={lastDonationDate}
                    onChange={(e) => setLastDonationDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Private Address</label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-4 py-2.5 border border-neutral-200 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Donation History & Receipt Verification Status */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-neutral-900">
            Donation History & Receipt Verification
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('upload-receipt')}
            className="text-xs font-semibold text-red-700 hover:text-red-900 cursor-pointer"
          >
            + Upload New Receipt
          </button>
        </div>

        {account.donations.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-xl p-8 text-center text-sm text-neutral-500">
            No donation records submitted yet. After donating at an authorized blood bank, upload your receipt to record your donation history.
          </div>
        ) : (
          <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Donation Date</th>
                  <th className="py-3 px-4 font-semibold">Hospital / Blood Bank</th>
                  <th className="py-3 px-4 font-semibold">Receipt Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {account.donations.map((rec) => (
                  <tr key={rec.id} className="hover:bg-neutral-50/60">
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{rec.donation_date}</td>
                    <td className="py-3 px-4 text-neutral-800">{rec.blood_bank_name}</td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          rec.verification_status === 'Approved'
                            ? 'text-emerald-700'
                            : rec.verification_status === 'Rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {rec.verification_status}
                      </span>
                      {rec.rejection_reason && (
                        <span className="block font-normal text-red-600 mt-0.5">
                          {rec.rejection_reason}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          handleViewReceipt(rec.id, `${rec.blood_bank_name} (${rec.donation_date})`, rec.receipt_mime)
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {previewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-neutral-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-2xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <span className="text-sm font-bold text-neutral-900">{previewTitle}</span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto bg-neutral-50 rounded-xl border border-neutral-200 p-2 flex items-center justify-center">
              {previewMime === 'application/pdf' ? (
                <iframe src={previewUrl} title={previewTitle} className="w-full h-[60vh] rounded" />
              ) : (
                <img src={previewUrl} alt={previewTitle} className="max-w-full max-h-[62vh] object-contain rounded" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
