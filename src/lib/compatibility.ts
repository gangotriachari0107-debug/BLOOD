export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export const BLOOD_GROUPS: BloodGroup[] = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
];

/**
 * Medically accurate Red Blood Cell (RBC) recipient compatibility map.
 * Key = Recipient Blood Group
 * Value = Compatible Donor Blood Groups (exact match always listed first)
 */
export const RBC_COMPATIBILITY_MAP: Record<BloodGroup, BloodGroup[]> = {
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'A-': ['A-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'O+': ['O+', 'O-'],
  'O-': ['O-'],
};

export function isValidBloodGroup(value: string): value is BloodGroup {
  return BLOOD_GROUPS.includes(value as BloodGroup);
}

export function getCompatibleDonorGroups(recipientGroup: BloodGroup): {
  exact: BloodGroup;
  otherCompatible: BloodGroup[];
  allCompatible: BloodGroup[];
} {
  const allCompatible = RBC_COMPATIBILITY_MAP[recipientGroup] ?? [];
  return {
    exact: recipientGroup,
    otherCompatible: allCompatible.filter((bg) => bg !== recipientGroup),
    allCompatible,
  };
}

export interface LocationHierarchy {
  state: string;
  districts: {
    district: string;
    cities: string[];
  }[];
}

export const KARNATAKA_LOCATIONS: LocationHierarchy[] = [
  {
    state: 'Karnataka',
    districts: [
      {
        district: 'Dakshina Kannada',
        cities: ['Mangalore', 'Bantwal', 'Puttur', 'Sullia', 'Belthangady'],
      },
      {
        district: 'Bengaluru Urban',
        cities: ['Bangalore', 'Yelahanka', 'Kengeri', 'Anekal'],
      },
      {
        district: 'Uttara Kannada',
        cities: ['Sirsi', 'Karwar', 'Kumta', 'Bhatkal', 'Dandeli'],
      },
      {
        district: 'Mysuru',
        cities: ['Mysore', 'Nanjangud', 'Hunsur', 'T. Narasipura'],
      },
      {
        district: 'Udupi',
        cities: ['Udupi', 'Manipal', 'Kundapura', 'Karkala'],
      },
      {
        district: 'Dharwad',
        cities: ['Hubballi', 'Dharwad', 'Kalghatgi'],
      },
      {
        district: 'Belagavi',
        cities: ['Belagavi', 'Gokak', 'Athani'],
      },
    ],
  },
];

export function getStates(): string[] {
  return KARNATAKA_LOCATIONS.map((s) => s.state);
}

export function getDistrictsForState(state: string): string[] {
  const found = KARNATAKA_LOCATIONS.find(
    (s) => s.state.toLowerCase() === state.trim().toLowerCase(),
  );
  return found ? found.districts.map((d) => d.district) : [];
}

export function getCitiesForDistrict(state: string, district: string): string[] {
  const foundState = KARNATAKA_LOCATIONS.find(
    (s) => s.state.toLowerCase() === state.trim().toLowerCase(),
  );
  if (!foundState) return [];
  if (!district) {
    return foundState.districts.flatMap((d) => d.cities);
  }
  const foundDist = foundState.districts.find(
    (d) => d.district.toLowerCase() === district.trim().toLowerCase(),
  );
  return foundDist ? foundDist.cities : [];
}

export function getAllCitiesForState(state: string): { district: string; city: string }[] {
  const foundState = KARNATAKA_LOCATIONS.find(
    (s) => s.state.toLowerCase() === state.trim().toLowerCase(),
  );
  if (!foundState) return [];
  return foundState.districts.flatMap((d) =>
    d.cities.map((city) => ({ district: d.district, city })),
  );
}
