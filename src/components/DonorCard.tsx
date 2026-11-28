import { useState } from 'react';
import { Phone, ShieldCheck, Flag, X, Check } from 'lucide-react';
import type { BloodGroup } from '../lib/compatibility.ts';

export interface PublicDonor {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  age: number;
  gender: string;
  blood_group: BloodGroup;
  weight: number;
  state: string;
  district: string;
  city: string;
  last_donation_date: string | null;
  availability_status: 'Available' | 'Temporarily Unavailable' | 'Pending Verification';
  mobile_verified: boolean;
  is_demo: boolean;
  next_eligible_date: string | null;
  cooldown_status: string;
  days_remaining: number;
}

interface DonorCardProps {
  donor: PublicDonor;
  matchLabel?: string;
}

export function DonorCard({ donor, matchLabel }: DonorCardProps) {
  const [contactOpen, setContactOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reporterName, setReporterName] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [reason, setReason] = useState('');
  const [reportStatus, setReportStatus] = useState<'idle' | 'submitting' | 'done' | 'error'>('idle');
  const [reportError, setReportError] = useState('');

  const isAvailable = donor.availability_status === 'Available';
  const statusColor =
    donor.availability_status === 'Available'
      ? 'text-emerald-700'
      : donor.availability_status === 'Temporarily Unavailable'
        ? 'text-amber-700'
        : 'text-neutral-600';

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportStatus('submitting');
    setReportError('');
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          donorId: donor.id,
          reporterName,
          reporterPhone,
          reason,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setReportStatus('error');
        setReportError(data.error || 'Failed to submit report.');
        return;
      }
      setReportStatus('done');
    } catch {
      setReportStatus('error');
      setReportError('Network error submitting report.');
    }
  };

  return (
    <>
      <article className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-red-300 transition-colors">
        <div className="space-y-3">
          {/* Header row: Donor Name + Blood Group focal mark */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-neutral-900 truncate">
                {donor.full_name}
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                {donor.city}, {donor.district}
                {donor.is_demo ? ' · Demo Profile' : ''}
              </p>
            </div>
            <div className="shrink-0 w-11 h-11 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center">
              <span className="font-mono text-sm font-bold text-red-700 tabular-nums">
                {donor.blood_group}
              </span>
            </div>
          </div>

          {/* Unboxed clean metadata line */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600">
            <span className={`font-semibold ${statusColor}`}>{donor.availability_status}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-neutral-700">
              <ShieldCheck className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
              {donor.mobile_verified ? 'Verified Mobile' : 'Unverified'}
            </span>
            {matchLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-red-700 font-medium">{matchLabel}</span>
              </>
            )}
          </div>

          <div className="pt-2 border-t border-neutral-100 grid grid-cols-2 gap-2 text-xs text-neutral-600">
            <div>
              <span className="text-neutral-400 block">Age / Gender</span>
              <span className="font-medium text-neutral-800 tabular-nums">
                {donor.age} yrs · {donor.gender}
              </span>
            </div>
            <div>
              <span className="text-neutral-400 block">Last Donation</span>
              <span className="font-medium text-neutral-800 tabular-nums">
                {donor.last_donation_date || 'No record'}
              </span>
            </div>
          </div>

          {donor.days_remaining > 0 && donor.next_eligible_date && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 tabular-nums">
              90-day cooldown active · Eligible {donor.next_eligible_date} ({donor.days_remaining}d left)
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={!isAvailable}
            onClick={() => setContactOpen(true)}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              isAvailable
                ? 'bg-red-600 text-white hover:bg-red-700 cursor-pointer'
                : 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
            }`}
          >
            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
            {isAvailable ? 'Contact Donor' : 'Unavailable'}
          </button>

          <button
            type="button"
            onClick={() => {
              setReportStatus('idle');
              setReportError('');
              setReportOpen(true);
            }}
            aria-label={`Report issue with ${donor.full_name}`}
            title="Report issue"
            className="p-2 text-neutral-500 hover:text-red-700 border border-neutral-200 rounded-lg hover:border-red-200 transition-colors cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
          </button>
        </div>
      </article>

      {/* Contact Donor Modal */}
      {contactOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`contact-title-${donor.id}`}
          className="fixed inset-0 z-50 bg-neutral-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4
                  id={`contact-title-${donor.id}`}
                  className="font-display text-lg font-bold text-neutral-900"
                >
                  Contact {donor.full_name}
                </h4>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Blood Group {donor.blood_group} · Registered in {donor.city}, {donor.district}
                  {donor.is_demo ? ' · Demo Profile' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContactOpen(false)}
                aria-label="Close contact dialog"
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-2">
              <span className="text-xs text-neutral-500 block">Verified Donor Mobile</span>
              <p className="font-mono text-lg font-bold text-neutral-900 tabular-nums">
                {donor.phone}
              </p>
              <p className="text-xs text-neutral-600">
                Private street address is protected and never shared publicly. Please coordinate at a licensed hospital blood bank.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <a
                href={`tel:${donor.phone}`}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white text-sm font-semibold rounded-lg hover:bg-red-700 transition-colors"
              >
                <Phone className="w-4 h-4" />
                Call Mobile Number
              </a>
              <button
                type="button"
                onClick={() => setContactOpen(false)}
                className="px-4 py-2.5 border border-neutral-200 text-neutral-700 text-sm font-medium rounded-lg hover:bg-neutral-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Donor Modal */}
      {reportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`report-title-${donor.id}`}
          className="fixed inset-0 z-50 bg-neutral-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4
                  id={`report-title-${donor.id}`}
                  className="font-display text-lg font-bold text-neutral-900"
                >
                  Report Profile Issue
                </h4>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Profile: {donor.full_name} ({donor.city})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                aria-label="Close report dialog"
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportStatus === 'done' ? (
              <div className="space-y-4">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <p className="text-sm text-emerald-900">
                    Your report has been logged for administrator review.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="w-full px-4 py-2.5 bg-neutral-900 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    placeholder="Hospital coordinator or requester name"
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Your Mobile Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={reporterPhone}
                    onChange={(e) => setReporterPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Issue Description
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Describe unreachable phone, incorrect city, or suspicious activity..."
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
                {reportError && <p className="text-xs text-red-600">{reportError}</p>}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={reportStatus === 'submitting'}
                    className="flex-1 px-4 py-2.5 bg-red-600 text-white text-sm font-semibold rounded-lg hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                  >
                    {reportStatus === 'submitting' ? 'Submitting...' : 'Submit Report'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="px-4 py-2.5 border border-neutral-200 text-neutral-700 text-sm font-medium rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
