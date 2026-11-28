import { useState } from 'react';
import { CheckCircle2, Eye, FileText, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { type AppRoute } from '../components/Navbar.tsx';

interface UploadReceiptPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function UploadReceiptPage({ onNavigate }: UploadReceiptPageProps) {
  const { token, account, refreshProfile } = useAuth();

  const [donationDate, setDonationDate] = useState(new Date().toISOString().slice(0, 10));
  const [bloodBankName, setBloodBankName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');

  if (!token || !account || !account.profile) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-neutral-900">
            UPLOAD DONATION RECEIPT
          </h1>
          <p className="text-sm text-neutral-600">
            Sign in with your verified mobile number to upload a hospital or blood bank donation receipt to private storage.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="px-6 py-3 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 cursor-pointer"
          >
            Verify Mobile & Sign In
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!file) {
      setError('Please select a JPG, JPEG, PNG, or PDF donation receipt.');
      return;
    }

    const formData = new FormData();
    formData.append('donationDate', donationDate);
    formData.append('bloodBankName', bloodBankName);
    formData.append('receipt', file);

    setSubmitting(true);
    try {
      const res = await fetch('/api/donations/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Receipt upload failed.');
        return;
      }
      setSuccessMsg(
        data.message ||
          'Receipt uploaded successfully. Verification status is Pending; your availability remains active until an administrator approves this donation.',
      );
      setBloodBankName('');
      setFile(null);
      await refreshProfile();
    } catch {
      setError('Network error uploading receipt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewReceipt = async (recordId: string, label: string, mime: string) => {
    if (!token) return;
    const res = await fetch(`/api/receipts/${encodeURIComponent(recordId)}/file`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    setPreviewTitle(label);
    setPreviewMime(mime || blob.type);
    setPreviewUrl(url);
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="space-y-2">
        <p className="text-xs font-semibold text-red-700">
          Private Receipt Verification · Admin-Approved 90-Day Cooldown
        </p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-900">
          UPLOAD DONATION RECEIPT
        </h1>
        <p className="text-sm text-neutral-600">
          Submit proof of blood donation from a hospital or authorized blood bank. Uploading a receipt sets status to Pending and does not block your donor availability until verified by an administrator.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-neutral-100">
          <div>
            <label className="block text-xs font-semibold text-neutral-500 mb-1">
              Donor Name
            </label>
            <input
              type="text"
              readOnly
              value={account.user.full_name}
              className="w-full px-3.5 py-2 text-sm bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-500 mb-1">
              Mobile Number
            </label>
            <input
              type="text"
              readOnly
              value={account.user.phone}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-500 mb-1">
              Blood Group
            </label>
            <input
              type="text"
              readOnly
              value={account.profile.blood_group}
              className="w-full px-3.5 py-2 text-sm font-mono font-bold bg-neutral-50 border border-neutral-200 rounded-lg text-red-700"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="rec-date" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Donation Date *
            </label>
            <input
              id="rec-date"
              type="date"
              required
              max={new Date().toISOString().slice(0, 10)}
              value={donationDate}
              onChange={(e) => setDonationDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label htmlFor="rec-bank" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Hospital / Blood Bank Name *
            </label>
            <input
              id="rec-bank"
              type="text"
              required
              value={bloodBankName}
              onChange={(e) => setBloodBankName(e.target.value)}
              placeholder="e.g. Wenlock District Hospital Blood Bank"
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="rec-file" className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Upload Donation Receipt or Certificate (JPG, JPEG, PNG, PDF · Max 5 MB) *
          </label>
          <input
            id="rec-file"
            type="file"
            required
            accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-neutral-50 file:mr-4 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-red-50 file:text-red-700 hover:file:bg-red-100"
          />
          {file && (
            <p className="text-xs text-neutral-600 mt-1.5 font-mono">
              Selected: {file.name} ({Math.round(file.size / 1024)} KB)
            </p>
          )}
        </div>

        {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

        {successMsg && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-red-600 text-white text-sm font-bold tracking-wide rounded-lg hover:bg-red-700 disabled:opacity-60 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          {submitting ? 'Uploading to Private Storage...' : 'UPLOAD RECEIPT'}
        </button>
      </form>

      {/* Submission Status Table */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-neutral-900">
          Your Submitted Donation Receipts
        </h2>
        {account.donations.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-xl p-8 text-center text-sm text-neutral-500">
            You have not uploaded any donation receipts yet.
          </div>
        ) : (
          <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Donation Date</th>
                  <th className="py-3 px-4 font-semibold">Hospital / Blood Bank</th>
                  <th className="py-3 px-4 font-semibold">Verification Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Private File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {account.donations.map((rec) => {
                  const statusClass =
                    rec.verification_status === 'Approved'
                      ? 'text-emerald-700'
                      : rec.verification_status === 'Rejected'
                        ? 'text-red-700'
                        : 'text-amber-700';
                  return (
                    <tr key={rec.id} className="hover:bg-neutral-50/60">
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-neutral-800">
                        {rec.donation_date}
                      </td>
                      <td className="py-3 px-4 text-neutral-800">
                        <div>{rec.blood_bank_name}</div>
                        {rec.rejection_reason && (
                          <div className="text-xs text-red-600 mt-0.5">
                            Note: {rec.rejection_reason}
                          </div>
                        )}
                      </td>
                      <td className={`py-3 px-4 text-xs font-semibold ${statusClass}`}>
                        {rec.verification_status}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            handleViewReceipt(rec.id, `${rec.blood_bank_name} (${rec.donation_date})`, rec.receipt_mime)
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-900 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Receipt
                        </button>
                      </td>
                    </tr>
                  );
                })}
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
            <div className="flex items-center justify-between gap-4 border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-neutral-900">
                <FileText className="w-4 h-4 text-red-600" />
                <span>{previewTitle}</span>
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto bg-neutral-50 rounded-xl border border-neutral-200 p-2 flex items-center justify-center">
              {previewMime === 'application/pdf' ? (
                <iframe
                  src={previewUrl}
                  title={previewTitle}
                  className="w-full h-[60vh] rounded"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt={previewTitle}
                  className="max-w-full max-h-[62vh] object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
