import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  Lock,
  LogOut,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { BLOOD_GROUPS } from '../lib/compatibility.ts';

interface AdminStats {
  totalDonors: number;
  availableDonors: number;
  temporarilyUnavailableDonors: number;
  totalBloodRequests: number;
  pendingReceipts: number;
  approvedDonations: number;
  rejectedReceipts: number;
}

interface AdminDonorRow {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  blood_group: string;
  city: string;
  district: string;
  state: string;
  age: number;
  weight: number;
  availability_status: string;
  last_donation_date: string | null;
  next_eligible_date: string | null;
  cooldown_status: string;
  days_remaining: number;
  is_demo: boolean;
  is_suspended: boolean;
}

interface AdminDonationRow {
  id: string;
  donor_id: string;
  donor_name: string;
  donor_phone: string;
  donor_blood_group: string;
  donor_city: string;
  donation_date: string;
  blood_bank_name: string;
  receipt_mime: string;
  verification_status: 'Pending' | 'Approved' | 'Rejected';
  rejection_reason: string | null;
}

interface AdminRequestRow {
  id: string;
  requester_name: string;
  contact_number: string;
  city: string;
  blood_group: string;
  units_required: number;
  hospital_name: string | null;
  request_status: 'Open' | 'Matched' | 'Fulfilled' | 'Cancelled';
  created_at: string;
}

interface AdminReportRow {
  id: string;
  donor_id: string | null;
  donor_name: string | null;
  donor_city: string | null;
  reporter_name: string;
  reporter_phone: string;
  reason: string;
  status: 'Open' | 'Reviewed' | 'Resolved';
  created_at: string;
}

interface AdminLogRow {
  id: string;
  action: string;
  details: string | null;
  created_at: string;
}

interface OverviewData {
  stats: AdminStats;
  cooldownDays: number;
  donors: AdminDonorRow[];
  donations: AdminDonationRow[];
  bloodRequests: AdminRequestRow[];
  reports: AdminReportRow[];
  logs: AdminLogRow[];
}

export function AdminDashboardPage() {
  const { adminToken, setAdminToken, adminLogout } = useAuth();

  const [authStatus, setAuthStatus] = useState<{ envConfigured: boolean; claimed: boolean } | null>(
    null,
  );
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<'receipts' | 'donors' | 'requests' | 'reports'>('receipts');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [searchCity, setSearchCity] = useState('');
  const [searchBg, setSearchBg] = useState('');
  const [cooldownInput, setCooldownInput] = useState('90');
  const [actionMsg, setActionMsg] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [historyDonor, setHistoryDonor] = useState<AdminDonorRow | null>(null);

  useEffect(() => {
    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((d: { envConfigured: boolean; claimed: boolean }) => setAuthStatus(d))
      .catch(() => {});
  }, []);

  const loadOverview = useCallback(async () => {
    if (!adminToken) return;
    const params = new URLSearchParams();
    if (searchQ.trim()) params.set('q', searchQ.trim());
    if (searchCity.trim()) params.set('city', searchCity.trim());
    if (searchBg) params.set('bloodGroup', searchBg);

    const res = await fetch(`/api/admin/overview?${params.toString()}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.status === 401 || res.status === 403) {
      adminLogout();
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as OverviewData;
      setOverview(data);
      setCooldownInput(String(data.cooldownDays));
    }
  }, [adminToken, searchQ, searchCity, searchBg, adminLogout]);

  useEffect(() => {
    if (adminToken) {
      loadOverview();
    }
  }, [adminToken, loadOverview]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    const needsSetup = authStatus && !authStatus.envConfigured && !authStatus.claimed;
    const endpoint = needsSetup ? '/api/admin/claim' : '/api/admin/login';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setAdminToken(data.token);
      setPasscodeInput('');
    } catch {
      setAuthError('Network error authenticating administrator.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleApproveReceipt = async (id: string) => {
    if (!adminToken) return;
    setActionMsg('');
    const res = await fetch(`/api/admin/donations/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data = (await res.json()) as { nextEligibleDate?: string; cooldownDays?: number; error?: string };
    if (res.ok) {
      setActionMsg(
        `Receipt approved. ${data.cooldownDays}-day cooldown active until ${data.nextEligibleDate}.`,
      );
      await loadOverview();
    } else {
      setActionMsg(data.error || 'Could not approve receipt.');
    }
  };

  const handleRejectReceipt = async (id: string) => {
    if (!adminToken) return;
    setActionMsg('');
    const res = await fetch(`/api/admin/donations/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: 'Unreadable or unverified hospital stamp' }),
    });
    if (res.ok) {
      setActionMsg('Receipt marked as Rejected.');
      await loadOverview();
    }
  };

  const handleToggleSuspend = async (userId: string, suspend: boolean) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/suspend`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ suspend }),
    });
    if (res.ok) {
      setActionMsg(suspend ? 'Donor account suspended.' : 'Donor account reactivated.');
      await loadOverview();
    }
  };

  const handleUpdateRequestStatus = async (reqId: string, status: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/requests/${encodeURIComponent(reqId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setActionMsg(`Blood request updated to ${status}.`);
      await loadOverview();
    }
  };

  const handleUpdateReportStatus = async (repId: string, status: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/reports/${encodeURIComponent(repId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setActionMsg(`User report marked ${status}.`);
      await loadOverview();
    }
  };

  const handleSaveCooldownDays = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const res = await fetch('/api/admin/settings/cooldown', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ cooldownDays: Number(cooldownInput) }),
    });
    if (res.ok) {
      setActionMsg(`Updated default cooldown interval to ${cooldownInput} days.`);
      await loadOverview();
    }
  };

  const handleViewReceipt = async (recordId: string, title: string, mime: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/receipts/${encodeURIComponent(recordId)}/file`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    setPreviewTitle(title);
    setPreviewMime(mime || blob.type);
    setPreviewUrl(URL.createObjectURL(blob));
  };

  if (!adminToken) {
    const needsSetup = authStatus && !authStatus.envConfigured && !authStatus.claimed;
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 space-y-5">
          <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center">
            <Lock className="w-5 h-5 text-red-700" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-neutral-900">
              {needsSetup ? 'Set Up Admin Access' : 'Admin Dashboard Sign In'}
            </h1>
            <p className="text-sm text-neutral-600">
              {needsSetup
                ? 'First-run administrator setup: choose a secure passcode (min 6 characters) to protect receipt approvals, cooldown triggers, and donor moderation.'
                : 'Enter your administrator passcode to verify donation receipts and manage donor records.'}
            </p>
          </div>

          <form onSubmit={handleAdminAuth} className="space-y-4">
            <div>
              <label htmlFor="adm-pass" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                {needsSetup ? 'Choose Administrator Passcode' : 'Administrator Passcode'}
              </label>
              <input
                id="adm-pass"
                type="password"
                required
                minLength={6}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter passcode"
                className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            {authError && <p className="text-xs text-red-600 font-medium">{authError}</p>}
            <button
              type="submit"
              disabled={authLoading}
              className="w-full px-5 py-3 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 cursor-pointer"
            >
              {authLoading
                ? 'Verifying...'
                : needsSetup
                  ? 'Claim Admin Access'
                  : 'Access Admin Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const stats = overview?.stats;
  const donorHistoryItems =
    historyDonor && overview
      ? overview.donations.filter((d) => d.donor_id === historyDonor.id)
      : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 pb-5">
        <div>
          <p className="text-xs font-semibold text-red-700">
            Authorized Administrator Console
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-900">
            BLOOD LINK Admin Dashboard
          </h1>
        </div>
        <button
          type="button"
          onClick={adminLogout}
          className="inline-flex items-center gap-1.5 px-4 py-2 border border-neutral-300 rounded-lg text-xs font-semibold text-neutral-700 hover:text-red-700 cursor-pointer w-fit"
        >
          <LogOut className="w-3.5 h-3.5" />
          Exit Admin Session
        </button>
      </div>

      {actionMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900 flex items-center justify-between">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => setActionMsg('')} className="text-xs font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* 7 Admin Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total Donors', val: stats?.totalDonors },
          { label: 'Available', val: stats?.availableDonors },
          { label: 'Unavailable', val: stats?.temporarilyUnavailableDonors },
          { label: 'Blood Requests', val: stats?.totalBloodRequests },
          { label: 'Pending Receipts', val: stats?.pendingReceipts, highlight: true },
          { label: 'Approved', val: stats?.approvedDonations },
          { label: 'Rejected', val: stats?.rejectedReceipts },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white border border-neutral-200 rounded-xl p-4"
          >
            <span className="text-xs text-neutral-500 block">{item.label}</span>
            <span
              className={`font-display text-2xl font-bold tabular-nums mt-1 block ${
                item.highlight ? 'text-red-600' : 'text-neutral-900'
              }`}
            >
              {item.val ?? '—'}
            </span>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-neutral-100 rounded-xl w-fit">
        {[
          { id: 'receipts', label: `Receipt Approvals (${stats?.pendingReceipts ?? 0} pending)` },
          { id: 'donors', label: `All Donors (${stats?.totalDonors ?? 0})` },
          { id: 'requests', label: `Blood Requests (${stats?.totalBloodRequests ?? 0})` },
          { id: 'reports', label: 'Reports, Settings & Audit Log' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.id ? 'bg-white text-red-700 shadow-sm' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Receipt Approvals */}
      {tab === 'receipts' && overview && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Donor</th>
                <th className="py-3 px-4 font-semibold">Group / City</th>
                <th className="py-3 px-4 font-semibold">Donation Date</th>
                <th className="py-3 px-4 font-semibold">Hospital / Blood Bank</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {overview.donations.map((rec) => (
                <tr key={rec.id} className="hover:bg-neutral-50/60">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-neutral-900">{rec.donor_name}</div>
                    <div className="text-xs font-mono text-neutral-500 tabular-nums">{rec.donor_phone}</div>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <span className="font-mono font-bold text-red-700">{rec.donor_blood_group}</span>
                    <span className="text-neutral-500"> · {rec.donor_city}</span>
                  </td>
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
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        handleViewReceipt(
                          rec.id,
                          `${rec.donor_name} — ${rec.blood_bank_name}`,
                          rec.receipt_mime,
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-neutral-200 rounded-md text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Receipt
                    </button>
                    {rec.verification_status !== 'Approved' && (
                      <button
                        type="button"
                        onClick={() => handleApproveReceipt(rec.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 text-white rounded-md text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve ({overview.cooldownDays}d Cooldown)
                      </button>
                    )}
                    {rec.verification_status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleRejectReceipt(rec.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-600 text-white rounded-md text-xs font-semibold hover:bg-red-700 cursor-pointer"
                      >
                        Reject
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: All Donors + Search */}
      {tab === 'donors' && overview && (
        <div className="space-y-4">
          <div className="bg-white border border-neutral-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search donor by name or phone..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>
            <input
              type="text"
              value={searchCity}
              onChange={(e) => setSearchCity(e.target.value)}
              placeholder="Filter by city (e.g. Mangalore)"
              className="px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
            <select
              value={searchBg}
              onChange={(e) => setSearchBg(e.target.value)}
              className="px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg bg-white"
            >
              <option value="">All Blood Groups</option>
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Donor</th>
                  <th className="py-3 px-4 font-semibold">Group</th>
                  <th className="py-3 px-4 font-semibold">City / District</th>
                  <th className="py-3 px-4 font-semibold">Availability / Cooldown</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {overview.donors.map((d) => (
                  <tr key={d.id} className="hover:bg-neutral-50/60">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-neutral-900">
                        {d.full_name}
                        {d.is_demo ? ' · Demo' : ''}
                      </div>
                      <div className="text-xs font-mono text-neutral-500 tabular-nums">{d.phone}</div>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-red-700">{d.blood_group}</td>
                    <td className="py-3 px-4 text-xs text-neutral-700">
                      {d.city}, {d.district}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`font-semibold ${
                          d.is_suspended
                            ? 'text-red-700'
                            : d.availability_status === 'Available'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {d.is_suspended ? 'Suspended' : d.availability_status}
                      </span>
                      {d.days_remaining > 0 && d.next_eligible_date && (
                        <span className="block text-neutral-500 tabular-nums">
                          Next eligible: {d.next_eligible_date} ({d.days_remaining}d left)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setHistoryDonor(d)}
                        className="px-2.5 py-1.5 border border-neutral-200 rounded-md text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                      >
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSuspend(d.user_id, !d.is_suspended)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                          d.is_suspended
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {d.is_suspended ? (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Reactivate
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Suspend
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Blood Requests */}
      {tab === 'requests' && overview && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Requester</th>
                <th className="py-3 px-4 font-semibold">City & Hospital</th>
                <th className="py-3 px-4 font-semibold">Group & Units</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {overview.bloodRequests.map((req) => (
                <tr key={req.id}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-neutral-900">{req.requester_name}</div>
                    <div className="text-xs font-mono text-neutral-500 tabular-nums">{req.contact_number}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-neutral-700">
                    <strong>{req.city}</strong>
                    {req.hospital_name ? ` · ${req.hospital_name}` : ''}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums">
                    <strong className="text-red-700">{req.blood_group}</strong> · {req.units_required} unit(s)
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold text-neutral-800">
                    {req.request_status}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <select
                      value={req.request_status}
                      onChange={(e) => handleUpdateRequestStatus(req.id, e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-neutral-300 rounded-md bg-white"
                    >
                      <option value="Open">Open</option>
                      <option value="Matched">Matched</option>
                      <option value="Fulfilled">Fulfilled</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: Reports, Cooldown Config & Audit Logs */}
      {tab === 'reports' && overview && (
        <div className="space-y-8">
          {/* Configurable Cooldown Settings */}
          <form
            onSubmit={handleSaveCooldownDays}
            className="bg-white border border-neutral-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
          >
            <div className="space-y-1 max-w-xl">
              <h2 className="font-display text-base font-bold text-neutral-900">
                Configurable Donation Cooldown Interval
              </h2>
              <p className="text-xs text-neutral-600">
                Prototype rule defaults to 90 days. Actual donation intervals depend on applicable medical guidelines and clinical donor assessment.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={1}
                max={365}
                value={cooldownInput}
                onChange={(e) => setCooldownInput(e.target.value)}
                className="w-24 px-3 py-2 text-sm font-mono tabular-nums border border-neutral-300 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 cursor-pointer"
              >
                Save Days
              </button>
            </div>
          </form>

          {/* User Reports */}
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-neutral-900">User Reports</h2>
            <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Reporter</th>
                    <th className="py-3 px-4 font-semibold">Donor Profile</th>
                    <th className="py-3 px-4 font-semibold">Reason</th>
                    <th className="py-3 px-4 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {overview.reports.map((rep) => (
                    <tr key={rep.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-neutral-900">{rep.reporter_name}</div>
                        <div className="text-xs font-mono text-neutral-500">{rep.reporter_phone}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-neutral-700">
                        {rep.donor_name || 'General'} {rep.donor_city ? `(${rep.donor_city})` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs text-neutral-700 max-w-md">{rep.reason}</td>
                      <td className="py-3 px-4 text-right">
                        <select
                          value={rep.status}
                          onChange={(e) => handleUpdateReportStatus(rep.id, e.target.value)}
                          className="px-2.5 py-1.5 text-xs border border-neutral-300 rounded-md bg-white"
                        >
                          <option value="Open">Open</option>
                          <option value="Reviewed">Reviewed</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Admin Audit Logs */}
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-neutral-900">Admin Action Log</h2>
            <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                    <th className="py-2.5 px-4 font-semibold">Action</th>
                    <th className="py-2.5 px-4 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {overview.logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-neutral-500 whitespace-nowrap">
                        {log.created_at}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-red-700">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-neutral-700">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Donor History Modal */}
      {historyDonor && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-neutral-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-xl w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-neutral-900">
                  Donation History: {historyDonor.full_name}
                </h3>
                <p className="text-xs text-neutral-500">
                  {historyDonor.blood_group} · {historyDonor.city} · {historyDonor.phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryDonor(null)}
                className="p-1 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {donorHistoryItems.length === 0 ? (
              <p className="text-sm text-neutral-500 py-4">
                No uploaded donation receipts recorded for this donor.
              </p>
            ) : (
              <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl">
                {donorHistoryItems.map((item) => (
                  <div key={item.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-neutral-900">{item.blood_bank_name}</p>
                      <p className="font-mono text-neutral-500 tabular-nums">
                        {item.donation_date} · {item.verification_status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleViewReceipt(
                          item.id,
                          `${item.donor_name} (${item.donation_date})`,
                          item.receipt_mime,
                        )
                      }
                      className="text-red-700 font-semibold hover:underline cursor-pointer"
                    >
                      View Receipt
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Private Receipt Preview Modal */}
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
