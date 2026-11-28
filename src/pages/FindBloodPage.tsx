import { useState } from 'react';
import { AlertCircle, CheckCircle2, Search } from 'lucide-react';
import { DonorCard, type PublicDonor } from '../components/DonorCard.tsx';
import {
  BLOOD_GROUPS,
  getCitiesForDistrict,
  getDistrictsForState,
  getStates,
  type BloodGroup,
} from '../lib/compatibility.ts';

interface SearchResponse {
  city: string;
  bloodGroup: BloodGroup;
  exactMatches: PublicDonor[];
  compatibleMatches: PublicDonor[];
  cooldownHiddenCount: number;
  requestId: string | null;
  medicalNotice: string;
}

export function FindBloodPage() {
  const states = getStates();
  const [stateVal, setStateVal] = useState(states[0] || 'Karnataka');
  const districts = getDistrictsForState(stateVal);
  const [districtVal, setDistrictVal] = useState('Dakshina Kannada');
  const cities = getCitiesForDistrict(stateVal, districtVal);
  const [cityVal, setCityVal] = useState('Mangalore');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>('B-');
  const [unitsRequired, setUnitsRequired] = useState('1');
  const [hospitalName, setHospitalName] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [contactNumber, setContactNumber] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<SearchResponse | null>(null);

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

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!cityVal.trim()) {
      setError('City selection is compulsory for blood search.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/blood/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state: stateVal,
          district: districtVal,
          city: cityVal,
          bloodGroup,
          unitsRequired: Number(unitsRequired) || 1,
          hospitalName,
          requesterName: requesterName || 'Hospital / Patient Requester',
          contactNumber,
          recordRequest: Boolean(contactNumber.trim()),
        }),
      });
      const data = (await res.json()) as SearchResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not complete blood donor search.');
        setResults(null);
      } else {
        setResults(data);
      }
    } catch {
      setError('Network error while searching donors.');
    } finally {
      setLoading(false);
    }
  };

  const totalMatches = results
    ? results.exactMatches.length + results.compatibleMatches.length
    : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="space-y-2 max-w-3xl">
        <p className="text-xs font-semibold text-red-700">
          Strict City-Based & RBC Compatibility Search
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-900">
          Find Compatible Blood Donors
        </h1>
        <p className="text-sm sm:text-base text-neutral-600">
          Results are strictly restricted to your selected city. Exact blood group matches appear first, followed by medically compatible donors in the same city.
        </p>
      </div>

      {/* Search Form */}
      <form
        onSubmit={handleSearch}
        className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div>
            <label htmlFor="fb-state" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              State *
            </label>
            <select
              id="fb-state"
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
            <label htmlFor="fb-district" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              District *
            </label>
            <select
              id="fb-district"
              value={districtVal}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
            >
              <option value="">All Districts in {stateVal}</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fb-city" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              City (Compulsory) *
            </label>
            <select
              id="fb-city"
              required
              value={cityVal}
              onChange={(e) => setCityVal(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
            >
              <option value="">Select City</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fb-bg" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Required Blood Group *
            </label>
            <select
              id="fb-bg"
              required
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
            <label htmlFor="fb-units" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Blood Units Required *
            </label>
            <input
              id="fb-units"
              type="number"
              min={1}
              max={20}
              required
              value={unitsRequired}
              onChange={(e) => setUnitsRequired(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label htmlFor="fb-hospital" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Hospital Name (Optional)
            </label>
            <input
              id="fb-hospital"
              type="text"
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
              placeholder="e.g. KMC Hospital, Mangalore"
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label htmlFor="fb-requester" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Requester Name
            </label>
            <input
              id="fb-requester"
              type="text"
              value={requesterName}
              onChange={(e) => setRequesterName(e.target.value)}
              placeholder="Patient relative or coordinator"
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label htmlFor="fb-phone" className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Contact Number
            </label>
            <input
              id="fb-phone"
              type="tel"
              value={contactNumber}
              onChange={(e) => setContactNumber(e.target.value)}
              placeholder="10-digit mobile (logs request)"
              className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>
        </div>

        {error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-neutral-100">
          <p className="text-xs text-neutral-500">
            Providing a contact number records your blood request in the hospital coordination log for admin follow-up.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-red-600 text-white text-sm font-bold tracking-wide rounded-lg hover:bg-red-700 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Searching City Directory...' : 'SEARCH DONORS'}
          </button>
        </div>
      </form>

      {/* Search Results */}
      {results && (
        <div className="space-y-10">
          <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-sm text-neutral-800">
              <CheckCircle2 className="w-5 h-5 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Showing available compatible donors registered strictly in{' '}
                <strong className="font-semibold">{results.city}</strong> for recipient blood group{' '}
                <strong className="font-mono text-red-700">{results.bloodGroup}</strong> ({totalMatches}{' '}
                eligible found
                {results.cooldownHiddenCount > 0
                  ? ` · ${results.cooldownHiddenCount} hidden in 90-day recovery/unavailable`
                  : ''}
                ).
              </span>
            </div>
            {results.requestId && (
              <span className="text-xs font-mono text-emerald-700 shrink-0">
                Request logged
              </span>
            )}
          </div>

          {totalMatches === 0 ? (
            <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center space-y-2">
              <h2 className="font-display text-xl font-bold text-neutral-900">
                No Matching Available Donors in {results.city}
              </h2>
              <p className="text-sm text-neutral-600 max-w-lg mx-auto">
                No eligible donors matching {results.bloodGroup} compatibility are currently available in {results.city}. Per strict city filtering, donors from other cities are not mixed into this result.
              </p>
            </div>
          ) : (
            <>
              {/* SECTION 1: Exact Blood Group Matches */}
              <section className="space-y-4">
                <div className="flex items-baseline justify-between border-b border-neutral-200 pb-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-neutral-900">
                      Section 1: Exact Blood Group Matches ({results.bloodGroup})
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Donors in {results.city} with exact {results.bloodGroup} blood group
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-red-700 tabular-nums">
                    {results.exactMatches.length} available
                  </span>
                </div>

                {results.exactMatches.length === 0 ? (
                  <p className="text-sm text-neutral-500 py-4">
                    No exact {results.bloodGroup} donors currently available in {results.city}. See compatible donors below.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {results.exactMatches.map((donor) => (
                      <DonorCard key={donor.id} donor={donor} matchLabel="Exact Match" />
                    ))}
                  </div>
                )}
              </section>

              {/* SECTION 2: Other Compatible Donors */}
              <section className="space-y-4">
                <div className="flex items-baseline justify-between border-b border-neutral-200 pb-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-neutral-900">
                      Section 2: Other Compatible Donors
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Medically compatible RBC donors registered strictly in {results.city}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-neutral-700 tabular-nums">
                    {results.compatibleMatches.length} available
                  </span>
                </div>

                {results.compatibleMatches.length === 0 ? (
                  <p className="text-sm text-neutral-500 py-4">
                    No additional compatible blood groups currently available in {results.city}.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {results.compatibleMatches.map((donor) => (
                      <DonorCard
                        key={donor.id}
                        donor={donor}
                        matchLabel={`Compatible (${donor.blood_group} -> ${results.bloodGroup})`}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          <p className="text-xs text-neutral-600 bg-red-50 border border-red-200 rounded-xl p-4">
            <strong>Medical Confirmation Required:</strong> {results.medicalNotice}
          </p>
        </div>
      )}
    </div>
  );
}
