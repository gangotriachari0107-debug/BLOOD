import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  getCompatibleDonorGroups,
  isValidBloodGroup,
  type BloodGroup,
} from '../lib/compatibility.ts';

export interface PublicDonorCard {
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
  is_suspended: boolean;
  next_eligible_date: string | null;
  cooldown_status: string;
  days_remaining: number;
}

export interface DonationRecordItem {
  id: string;
  donor_id: string;
  donor_name?: string;
  donor_phone?: string;
  donor_blood_group?: string;
  donor_city?: string;
  donation_date: string;
  blood_bank_name: string;
  receipt_url: string;
  receipt_mime: string;
  verification_status: 'Pending' | 'Approved' | 'Rejected';
  rejection_reason: string | null;
  approved_by: string | null;
  created_at: string;
}

export interface BloodRequestItem {
  id: string;
  requester_name: string;
  contact_number: string;
  state: string;
  district: string;
  city: string;
  blood_group: BloodGroup;
  units_required: number;
  hospital_name: string | null;
  request_status: 'Open' | 'Matched' | 'Fulfilled' | 'Cancelled';
  created_at: string;
}

export interface AdminLogItem {
  id: string;
  admin_id: string | null;
  action: string;
  target_id: string | null;
  details: string | null;
  created_at: string;
}

export interface UserReportItem {
  id: string;
  donor_id: string | null;
  donor_name?: string;
  donor_city?: string;
  reporter_name: string;
  reporter_phone: string;
  reason: string;
  status: 'Open' | 'Reviewed' | 'Resolved';
  created_at: string;
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DB_PATH = path.join(DATA_DIR, 'bloodlink.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SUPABASE_URL = process.env.SUPABASE_URL?.trim() || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY?.trim() || '';

export const isSupabaseEnabled = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);

let supabaseAdmin: SupabaseClient | null = null;
if (isSupabaseEnabled) {
  supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getSupabaseAdmin(): SupabaseClient | null {
  return supabaseAdmin;
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'donor' CHECK (role IN ('donor', 'admin')),
      mobile_verified INTEGER NOT NULL DEFAULT 0,
      is_suspended INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS donor_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL,
      blood_group TEXT NOT NULL,
      weight REAL NOT NULL,
      state TEXT NOT NULL,
      district TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      last_donation_date TEXT,
      availability_status TEXT NOT NULL DEFAULT 'Available',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS donation_records (
      id TEXT PRIMARY KEY,
      donor_id TEXT NOT NULL REFERENCES donor_profiles(id) ON DELETE CASCADE,
      donation_date TEXT NOT NULL,
      blood_bank_name TEXT NOT NULL,
      receipt_url TEXT NOT NULL,
      receipt_mime TEXT NOT NULL DEFAULT 'image/svg+xml',
      verification_status TEXT NOT NULL DEFAULT 'Pending',
      rejection_reason TEXT,
      approved_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blood_requests (
      id TEXT PRIMARY KEY,
      requester_name TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'Karnataka',
      district TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      blood_group TEXT NOT NULL,
      units_required INTEGER NOT NULL DEFAULT 1,
      hospital_name TEXT,
      request_status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS donor_eligibility (
      id TEXT PRIMARY KEY,
      donor_id TEXT NOT NULL UNIQUE REFERENCES donor_profiles(id) ON DELETE CASCADE,
      last_verified_donation_date TEXT,
      next_eligible_date TEXT,
      cooldown_status TEXT NOT NULL DEFAULT 'Eligible',
      cooldown_days INTEGER NOT NULL DEFAULT 90,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT,
      action TEXT NOT NULL,
      target_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_reports (
      id TEXT PRIMARY KEY,
      donor_id TEXT REFERENCES donor_profiles(id) ON DELETE CASCADE,
      reporter_name TEXT NOT NULL,
      reporter_phone TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      phone TEXT PRIMARY KEY,
      otp_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 0,
      verified_token TEXT
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export function normalizePhone(raw: string): string {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  if (/^\d{10}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91\d{10}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+\d{10,15}$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.max(0, Math.ceil((b - a) / (1000 * 60 * 60 * 24)));
}

export function getConfiguredCooldownDays(): number {
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('cooldown_days') as { value: string } | undefined;
  if (row) {
    const parsed = Number(row.value);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 365) {
      return Math.round(parsed);
    }
  }
  const envVal = Number(process.env.DONATION_COOLDOWN_DAYS);
  if (Number.isFinite(envVal) && envVal >= 1 && envVal <= 365) {
    return Math.round(envVal);
  }
  return 90;
}

export function setConfiguredCooldownDays(days: number): number {
  const clamped = Math.max(1, Math.min(365, Math.round(days)));
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run('cooldown_days', String(clamped));
  return clamped;
}

/**
 * Automatically evaluates and lifts expired cooldowns in the database.
 * Actual donation intervals depend on medical guidelines; cooldown_days is configurable.
 */
export function syncExpiredCooldowns(): void {
  const today = todayIsoDate();
  const expired = db
    .prepare(
      `SELECT donor_id FROM donor_eligibility
       WHERE cooldown_status = 'Cooldown Active' AND next_eligible_date <= ?`,
    )
    .all(today) as { donor_id: string }[];

  if (expired.length === 0) return;

  const updateElig = db.prepare(
    `UPDATE donor_eligibility
     SET cooldown_status = 'Eligible', updated_at = datetime('now')
     WHERE donor_id = ?`,
  );
  const tx = db.transaction((rows: { donor_id: string }[]) => {
    for (const r of rows) {
      updateElig.run(r.donor_id);
    }
  });
  tx(expired);
}

function seedDemoReceiptFile(filename: string, donorName: string, bloodBank: string, date: string, bloodGroup: string) {
  const fullPath = path.resolve(UPLOADS_DIR, filename);
  if (fs.existsSync(fullPath)) return;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="480" viewBox="0 0 760 480">
    <rect width="760" height="480" fill="#ffffff" stroke="#e5e7eb" stroke-width="2"/>
    <rect width="760" height="72" fill="#991b1b"/>
    <text x="36" y="44" font-family="sans-serif" font-size="22" font-weight="bold" fill="#ffffff">${escapeXml(bloodBank)} — Donation Certificate</text>
    <text x="36" y="124" font-family="sans-serif" font-size="14" fill="#6b7280">DEMO RECEIPT RECORD FOR VERIFICATION TESTING</text>
    <line x1="36" y1="142" x2="724" y2="142" stroke="#e5e7eb" stroke-width="1"/>
    <text x="36" y="190" font-family="sans-serif" font-size="18" font-weight="bold" fill="#111827">Donor Name: ${escapeXml(donorName)}</text>
    <text x="36" y="230" font-family="sans-serif" font-size="18" fill="#111827">Blood Group: ${escapeXml(bloodGroup)}</text>
    <text x="36" y="270" font-family="sans-serif" font-size="18" fill="#111827">Donation Date: ${escapeXml(date)}</text>
    <text x="36" y="310" font-family="sans-serif" font-size="18" fill="#111827">Collected Volume: 350 ml Whole Blood</text>
    <rect x="36" y="355" width="230" height="64" rx="6" fill="#fef2f2" stroke="#fecaca"/>
    <text x="52" y="394" font-family="sans-serif" font-size="16" font-weight="bold" fill="#991b1b">Authorized Blood Bank Stamp</text>
  </svg>`;
  fs.writeFileSync(fullPath, svg, 'utf8');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function seedDemoData() {
  const existingCount = (
    db.prepare('SELECT COUNT(*) as c FROM donor_profiles WHERE is_demo = 1').get() as { c: number }
  ).c;
  if (existingCount >= 15) return;

  interface SeedDonor {
    name: string;
    phone: string;
    age: number;
    gender: string;
    bg: BloodGroup;
    weight: number;
    district: string;
    city: string;
    lastDonation: string | null;
    status: 'Available' | 'Temporarily Unavailable' | 'Pending Verification';
    cooldownUntil?: string;
  }

  // Includes all 15 named sample donors + extra Mangalore demo profiles (16 in Mangalore alone)
  const sampleDonors: SeedDonor[] = [
    // MANGALORE (16 Demo Profiles — exceeds 15 in one city as requested)
    { name: 'Rahul Sharma', phone: '+919000010001', age: 26, gender: 'Male', bg: 'B-', weight: 68, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-04-12', status: 'Available' },
    { name: 'Ananya Rao', phone: '+919000010002', age: 24, gender: 'Female', bg: 'B-', weight: 56, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-05-03', status: 'Available' },
    { name: 'Kiran Shetty', phone: '+919000010003', age: 29, gender: 'Male', bg: 'O-', weight: 74, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-03-19', status: 'Available' },
    { name: 'Sneha Kamath', phone: '+919000010004', age: 23, gender: 'Female', bg: 'A+', weight: 54, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-06-15', status: 'Available' },
    { name: 'Arjun Hegde', phone: '+919000010005', age: 31, gender: 'Male', bg: 'O+', weight: 78, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-02-10', status: 'Available' },
    { name: 'Priya Alva', phone: '+919000010006', age: 27, gender: 'Female', bg: 'AB-', weight: 58, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: null, status: 'Available' },
    { name: 'Rohan Dsouza', phone: '+919000010007', age: 28, gender: 'Male', bg: 'B+', weight: 71, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-05-28', status: 'Available' },
    { name: 'Meera Nayak', phone: '+919000010008', age: 25, gender: 'Female', bg: 'O-', weight: 55, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-04-22', status: 'Available' },
    { name: 'Vikram Pai', phone: '+919000010009', age: 34, gender: 'Male', bg: 'A-', weight: 76, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-06-01', status: 'Available' },
    { name: 'Neha Pinto', phone: '+919000010010', age: 22, gender: 'Female', bg: 'AB+', weight: 52, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: null, status: 'Available' },
    { name: 'Siddharth Bhat', phone: '+919000010011', age: 30, gender: 'Male', bg: 'O+', weight: 72, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-07-04', status: 'Available' },
    { name: 'Aditi Prabhu', phone: '+919000010012', age: 26, gender: 'Female', bg: 'A+', weight: 57, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-06-18', status: 'Available' },
    { name: 'Harish Shenoy', phone: '+919000010013', age: 35, gender: 'Male', bg: 'B+', weight: 80, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-01-25', status: 'Available' },
    { name: 'Swati Mendon', phone: '+919000010014', age: 29, gender: 'Female', bg: 'A-', weight: 59, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-05-14', status: 'Available' },
    { name: 'Pranav Kudva', phone: '+919000010015', age: 24, gender: 'Male', bg: 'B-', weight: 67, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-11-01', status: 'Temporarily Unavailable', cooldownUntil: '2027-01-30' },
    { name: 'Ishita Bangera', phone: '+919000010016', age: 27, gender: 'Female', bg: 'O+', weight: 55, district: 'Dakshina Kannada', city: 'Mangalore', lastDonation: '2026-07-20', status: 'Available' },

    // BANGALORE
    { name: 'Akash Gowda', phone: '+919000020001', age: 28, gender: 'Male', bg: 'B-', weight: 70, district: 'Bengaluru Urban', city: 'Bangalore', lastDonation: '2026-04-08', status: 'Available' },
    { name: 'Divya Menon', phone: '+919000020002', age: 25, gender: 'Female', bg: 'O-', weight: 54, district: 'Bengaluru Urban', city: 'Bangalore', lastDonation: '2026-05-19', status: 'Available' },
    { name: 'Naveen Kulkarni', phone: '+919000020003', age: 32, gender: 'Male', bg: 'A+', weight: 75, district: 'Bengaluru Urban', city: 'Bangalore', lastDonation: '2026-06-11', status: 'Available' },

    // SIRSI
    { name: 'Pooja Naik', phone: '+919000030001', age: 24, gender: 'Female', bg: 'B-', weight: 53, district: 'Uttara Kannada', city: 'Sirsi', lastDonation: '2026-05-01', status: 'Available' },
    { name: 'Sanjay Hegde', phone: '+919000030002', age: 33, gender: 'Male', bg: 'O+', weight: 73, district: 'Uttara Kannada', city: 'Sirsi', lastDonation: '2026-03-30', status: 'Available' },

    // MYSORE
    { name: 'Kavya Urs', phone: '+919000040001', age: 26, gender: 'Female', bg: 'B-', weight: 57, district: 'Mysuru', city: 'Mysore', lastDonation: '2026-04-25', status: 'Available' },
    { name: 'Manoj Gowda', phone: '+919000040002', age: 29, gender: 'Male', bg: 'AB+', weight: 76, district: 'Mysuru', city: 'Mysore', lastDonation: '2026-06-05', status: 'Available' },

    // UDUPI
    { name: 'Nikhil Acharya', phone: '+919000050001', age: 27, gender: 'Male', bg: 'O-', weight: 69, district: 'Udupi', city: 'Udupi', lastDonation: '2026-05-12', status: 'Available' },
  ];

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, full_name, phone, role, mobile_verified, is_suspended)
    VALUES (?, ?, ?, 'donor', 1, 0)
  `);
  const insertProfile = db.prepare(`
    INSERT OR IGNORE INTO donor_profiles (
      id, user_id, age, gender, blood_group, weight, state, district, city, address,
      last_donation_date, availability_status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, 'Karnataka', ?, ?, ?, ?, ?, 1)
  `);
  const insertEligibility = db.prepare(`
    INSERT OR IGNORE INTO donor_eligibility (
      id, donor_id, last_verified_donation_date, next_eligible_date, cooldown_status, cooldown_days
    ) VALUES (?, ?, ?, ?, ?, 90)
  `);

  let pranavProfileId = '';
  let rahulProfileId = '';

  const tx = db.transaction(() => {
    for (const d of sampleDonors) {
      const userId = crypto.randomUUID();
      const profileId = crypto.randomUUID();
      insertUser.run(userId, d.name, d.phone);
      insertProfile.run(
        profileId,
        userId,
        d.age,
        d.gender,
        d.bg,
        d.weight,
        d.district,
        d.city,
        `Demo Residential Sector, ${d.city}, Karnataka (Private)`,
        d.lastDonation,
        d.status,
      );
      if (d.cooldownUntil && d.lastDonation) {
        insertEligibility.run(
          crypto.randomUUID(),
          profileId,
          d.lastDonation,
          d.cooldownUntil,
          'Cooldown Active',
        );
      } else {
        insertEligibility.run(
          crypto.randomUUID(),
          profileId,
          d.lastDonation,
          null,
          'Eligible',
        );
      }
      if (d.name.startsWith('Pranav')) pranavProfileId = profileId;
      if (d.name.startsWith('Rahul')) rahulProfileId = profileId;
    }

    // Seed 2 realistic donation records (1 Approved with 90-day cooldown, 1 Pending for Admin testing)
    if (pranavProfileId) {
      const f1 = 'demo_receipt_pranav.svg';
      seedDemoReceiptFile(f1, 'Pranav Kudva', 'KMC Hospital Blood Bank, Mangalore', '2026-11-01', 'B-');
      db.prepare(`
        INSERT OR IGNORE INTO donation_records (
          id, donor_id, donation_date, blood_bank_name, receipt_url, receipt_mime, verification_status
        ) VALUES (?, ?, '2026-11-01', 'KMC Hospital Blood Bank, Mangalore', ?, 'image/svg+xml', 'Approved')
      `).run(crypto.randomUUID(), pranavProfileId, f1);
    }

    if (rahulProfileId) {
      const f2 = 'demo_receipt_rahul.svg';
      seedDemoReceiptFile(f2, 'Rahul Sharma', 'Wenlock District Hospital Blood Bank, Mangalore', '2026-11-22', 'B-');
      db.prepare(`
        INSERT OR IGNORE INTO donation_records (
          id, donor_id, donation_date, blood_bank_name, receipt_url, receipt_mime, verification_status
        ) VALUES (?, ?, '2026-11-22', 'Wenlock District Hospital Blood Bank, Mangalore', ?, 'image/svg+xml', 'Pending')
      `).run(crypto.randomUUID(), rahulProfileId, f2);
    }

    // Seed sample blood request & user report for admin panel testing
    const reqCount = (db.prepare('SELECT COUNT(*) as c FROM blood_requests').get() as { c: number }).c;
    if (reqCount === 0) {
      db.prepare(`
        INSERT INTO blood_requests (id, requester_name, contact_number, state, district, city, blood_group, units_required, hospital_name, request_status)
        VALUES
          (?, 'Karthik Pai', '+919845011223', 'Karnataka', 'Dakshina Kannada', 'Mangalore', 'B-', 2, 'Father Muller Medical College Hospital', 'Open'),
          (?, 'Suresh Kumar', '+919880044556', 'Karnataka', 'Bengaluru Urban', 'Bangalore', 'O-', 1, 'Manipal Hospital Old Airport Road', 'Matched')
      `).run(crypto.randomUUID(), crypto.randomUUID());
    }

    const repCount = (db.prepare('SELECT COUNT(*) as c FROM user_reports').get() as { c: number }).c;
    if (repCount === 0 && rahulProfileId) {
      db.prepare(`
        INSERT INTO user_reports (id, donor_id, reporter_name, reporter_phone, reason, status)
        VALUES (?, ?, 'Hospital Coordinator', '+919845099887', 'Requested confirmation of donor availability slot for morning transfusion.', 'Open')
      `).run(crypto.randomUUID(), rahulProfileId);
    }
  });

  tx();
}

initSchema();
seedDemoData();
syncExpiredCooldowns();

export interface AuthTokenPayload {
  userId: string;
  phone: string;
  role: 'donor' | 'admin';
  exp: number;
}

export function signSessionToken(payload: Omit<AuthTokenPayload, 'exp'>): string {
  const fullPayload: AuthTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): AuthTokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthTokenPayload;
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function hashSecret(secret: string, salt?: string): { hash: string; salt: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, s, 64).toString('hex');
  return { hash: derived, salt: s };
}

export function verifySecretHash(secret: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function getAdminAuthStatus(): { envConfigured: boolean; claimed: boolean } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('admin_passcode_hash') as { value: string } | undefined;
  return {
    envConfigured: Boolean(envPass),
    claimed: Boolean(row),
  };
}

export function claimFirstAdminPasscode(passcode: string): boolean {
  if (process.env.ADMIN_PASSCODE?.trim()) return false;
  const existing = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('admin_passcode_hash') as { value: string } | undefined;
  if (existing) return false;

  const { hash, salt } = hashSecret(passcode);
  const result = db
    .prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)')
    .run('admin_passcode_hash', JSON.stringify({ hash, salt }));
  return result.changes > 0;
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('admin_passcode_hash') as { value: string } | undefined;
  if (!row) return false;
  try {
    const parsed = JSON.parse(row.value) as { hash: string; salt: string };
    return verifySecretHash(passcode, parsed.hash, parsed.salt);
  } catch {
    return false;
  }
}

export function ensureAdminUserRecord(): string {
  const adminPhone = '+910000000000';
  const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(adminPhone) as
    | { id: string }
    | undefined;
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO users (id, full_name, phone, role, mobile_verified, is_suspended)
     VALUES (?, 'Blood Link Administrator', ?, 'admin', 1, 0)`,
  ).run(id, adminPhone);
  return id;
}

function mapDonorRow(row: Record<string, unknown>): PublicDonorCard {
  const today = todayIsoDate();
  const nextEligible = (row.next_eligible_date as string | null) ?? null;
  const cooldownStatus = (row.cooldown_status as string | null) ?? 'Eligible';
  const daysRemaining =
    cooldownStatus === 'Cooldown Active' && nextEligible && nextEligible > today
      ? daysBetweenIsoDates(today, nextEligible)
      : 0;

  return {
    id: String(row.id),
    user_id: String(row.user_id),
    full_name: String(row.full_name),
    phone: String(row.phone),
    age: Number(row.age),
    gender: String(row.gender),
    blood_group: String(row.blood_group) as BloodGroup,
    weight: Number(row.weight),
    state: String(row.state),
    district: String(row.district),
    city: String(row.city),
    last_donation_date: (row.last_donation_date as string | null) ?? null,
    availability_status: String(row.availability_status) as PublicDonorCard['availability_status'],
    mobile_verified: Boolean(row.mobile_verified),
    is_demo: Boolean(row.is_demo),
    is_suspended: Boolean(row.is_suspended),
    next_eligible_date: nextEligible,
    cooldown_status: cooldownStatus,
    days_remaining: daysRemaining,
  };
}

export async function searchCompatibleDonorsByCity(params: {
  state?: string;
  district?: string;
  city: string;
  bloodGroup: BloodGroup;
}): Promise<{
  exactMatches: PublicDonorCard[];
  compatibleMatches: PublicDonorCard[];
  cooldownHiddenCount: number;
}> {
  syncExpiredCooldowns();

  const cityClean = params.city.trim();
  if (!cityClean) {
    throw new Error('City selection is compulsory.');
  }
  if (!isValidBloodGroup(params.bloodGroup)) {
    throw new Error('Invalid blood group.');
  }

  const { exact, otherCompatible, allCompatible } = getCompatibleDonorGroups(params.bloodGroup);

  if (supabaseAdmin) {
    // Live Supabase path with strict city equality and compatibility filtering
    const { data, error } = await supabaseAdmin
      .from('donor_profiles')
      .select(`
        id, user_id, age, gender, blood_group, weight, state, district, city,
        last_donation_date, availability_status, is_demo,
        users!inner(full_name, phone, mobile_verified, is_suspended),
        donor_eligibility(next_eligible_date, cooldown_status)
      `)
      .ilike('city', cityClean)
      .in('blood_group', allCompatible);

    if (!error && data) {
      const today = todayIsoDate();
      const exactMatches: PublicDonorCard[] = [];
      const compatibleMatches: PublicDonorCard[] = [];
      let cooldownHiddenCount = 0;

      for (const item of data as Record<string, unknown>[]) {
        const user = (Array.isArray(item.users) ? item.users[0] : item.users) as Record<string, unknown>;
        const eligRaw = item.donor_eligibility;
        const elig = (Array.isArray(eligRaw) ? eligRaw[0] : eligRaw) as Record<string, unknown> | undefined;
        if (!user || user.is_suspended || !user.mobile_verified) continue;
        // Strict case-insensitive city equality check (prevents partial ilike matches)
        if (String(item.city).trim().toLowerCase() !== cityClean.toLowerCase()) continue;

        const nextEligible = (elig?.next_eligible_date as string | null) ?? null;
        const inCooldown =
          elig?.cooldown_status === 'Cooldown Active' && nextEligible !== null && nextEligible > today;

        if (item.availability_status !== 'Available' || inCooldown) {
          if (inCooldown || item.availability_status === 'Temporarily Unavailable') {
            cooldownHiddenCount++;
          }
          continue;
        }

        const mapped = mapDonorRow({
          ...item,
          full_name: user.full_name,
          phone: user.phone,
          mobile_verified: user.mobile_verified,
          is_suspended: user.is_suspended,
          next_eligible_date: nextEligible,
          cooldown_status: elig?.cooldown_status ?? 'Eligible',
        });

        if (mapped.blood_group === exact) {
          exactMatches.push(mapped);
        } else if (otherCompatible.includes(mapped.blood_group)) {
          compatibleMatches.push(mapped);
        }
      }

      return { exactMatches, compatibleMatches, cooldownHiddenCount };
    }
  }

  // SQLite query (strict LOWER(city) = LOWER(?) and strict IN compatibility list)
  const placeholders = allCompatible.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT dp.id, dp.user_id, dp.age, dp.gender, dp.blood_group, dp.weight,
              dp.state, dp.district, dp.city, dp.last_donation_date,
              dp.availability_status, dp.is_demo,
              u.full_name, u.phone, u.mobile_verified, u.is_suspended,
              de.next_eligible_date, de.cooldown_status
       FROM donor_profiles dp
       JOIN users u ON u.id = dp.user_id
       LEFT JOIN donor_eligibility de ON de.donor_id = dp.id
       WHERE LOWER(TRIM(dp.city)) = LOWER(TRIM(?))
         AND dp.blood_group IN (${placeholders})
         AND u.is_suspended = 0
         AND u.mobile_verified = 1`,
    )
    .all(cityClean, ...allCompatible) as Record<string, unknown>[];

  const today = todayIsoDate();
  const exactMatches: PublicDonorCard[] = [];
  const compatibleMatches: PublicDonorCard[] = [];
  let cooldownHiddenCount = 0;

  for (const row of rows) {
    const mapped = mapDonorRow(row);
    const inCooldown =
      mapped.cooldown_status === 'Cooldown Active' &&
      mapped.next_eligible_date !== null &&
      mapped.next_eligible_date > today;

    if (mapped.availability_status !== 'Available' || inCooldown) {
      if (inCooldown || mapped.availability_status === 'Temporarily Unavailable') {
        cooldownHiddenCount++;
      }
      continue;
    }

    if (mapped.blood_group === exact) {
      exactMatches.push(mapped);
    } else if (otherCompatible.includes(mapped.blood_group)) {
      compatibleMatches.push(mapped);
    }
  }

  // Keep order of compatibility preference in section 2
  compatibleMatches.sort(
    (a, b) => otherCompatible.indexOf(a.blood_group) - otherCompatible.indexOf(b.blood_group),
  );

  return { exactMatches, compatibleMatches, cooldownHiddenCount };
}

export function getPublicSampleDirectory(cityFilter?: string): PublicDonorCard[] {
  syncExpiredCooldowns();
  const rows = cityFilter?.trim()
    ? (db
        .prepare(
          `SELECT dp.id, dp.user_id, dp.age, dp.gender, dp.blood_group, dp.weight,
                  dp.state, dp.district, dp.city, dp.last_donation_date,
                  dp.availability_status, dp.is_demo,
                  u.full_name, u.phone, u.mobile_verified, u.is_suspended,
                  de.next_eligible_date, de.cooldown_status
           FROM donor_profiles dp
           JOIN users u ON u.id = dp.user_id
           LEFT JOIN donor_eligibility de ON de.donor_id = dp.id
           WHERE LOWER(TRIM(dp.city)) = LOWER(TRIM(?)) AND u.is_suspended = 0
           ORDER BY dp.is_demo DESC, dp.availability_status ASC, u.full_name ASC`,
        )
        .all(cityFilter.trim()) as Record<string, unknown>[])
    : (db
        .prepare(
          `SELECT dp.id, dp.user_id, dp.age, dp.gender, dp.blood_group, dp.weight,
                  dp.state, dp.district, dp.city, dp.last_donation_date,
                  dp.availability_status, dp.is_demo,
                  u.full_name, u.phone, u.mobile_verified, u.is_suspended,
                  de.next_eligible_date, de.cooldown_status
           FROM donor_profiles dp
           JOIN users u ON u.id = dp.user_id
           LEFT JOIN donor_eligibility de ON de.donor_id = dp.id
           WHERE u.is_suspended = 0
           ORDER BY CASE dp.city WHEN 'Mangalore' THEN 1 WHEN 'Bangalore' THEN 2 WHEN 'Sirsi' THEN 3 WHEN 'Mysore' THEN 4 WHEN 'Udupi' THEN 5 ELSE 6 END, u.full_name ASC`,
        )
        .all() as Record<string, unknown>[]);

  return rows.map(mapDonorRow);
}

export function getPublicStats() {
  syncExpiredCooldowns();
  const totalDonors = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM donor_profiles dp JOIN users u ON u.id = dp.user_id WHERE u.is_suspended = 0`,
      )
      .get() as { c: number }
  ).c;
  const availableDonors = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM donor_profiles dp
         JOIN users u ON u.id = dp.user_id
         LEFT JOIN donor_eligibility de ON de.donor_id = dp.id
         WHERE u.is_suspended = 0
           AND dp.availability_status = 'Available'
           AND (de.cooldown_status IS NULL OR de.cooldown_status != 'Cooldown Active')`,
      )
      .get() as { c: number }
  ).c;
  const citiesCovered = (
    db.prepare(`SELECT COUNT(DISTINCT city) as c FROM donor_profiles`).get() as { c: number }
  ).c;
  const verifiedDonations = (
    db
      .prepare(`SELECT COUNT(*) as c FROM donation_records WHERE verification_status = 'Approved'`)
      .get() as { c: number }
  ).c;

  const cityCounts = db
    .prepare(
      `SELECT city, COUNT(*) as count FROM donor_profiles dp
       JOIN users u ON u.id = dp.user_id WHERE u.is_suspended = 0
       GROUP BY city ORDER BY count DESC`,
    )
    .all() as { city: string; count: number }[];

  return {
    totalDonors,
    availableDonors,
    citiesCovered,
    verifiedDonations,
    cityCounts,
    cooldownDays: getConfiguredCooldownDays(),
    supabaseConnected: isSupabaseEnabled,
    supabaseAnonKeyConfigured: Boolean(SUPABASE_ANON_KEY),
  };
}

export function getDonorFullProfileByUserId(userId: string) {
  syncExpiredCooldowns();
  const row = db
    .prepare(
      `SELECT u.id as user_id, u.full_name, u.phone, u.role, u.mobile_verified, u.is_suspended, u.created_at,
              dp.id as donor_id, dp.age, dp.gender, dp.blood_group, dp.weight,
              dp.state, dp.district, dp.city, dp.address, dp.last_donation_date,
              dp.availability_status, dp.is_demo,
              de.last_verified_donation_date, de.next_eligible_date, de.cooldown_status, de.cooldown_days
       FROM users u
       LEFT JOIN donor_profiles dp ON dp.user_id = u.id
       LEFT JOIN donor_eligibility de ON de.donor_id = dp.id
       WHERE u.id = ?`,
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) return null;

  const today = todayIsoDate();
  const nextEligible = (row.next_eligible_date as string | null) ?? null;
  const cooldownStatus = (row.cooldown_status as string | null) ?? 'Eligible';
  const daysRemaining =
    cooldownStatus === 'Cooldown Active' && nextEligible && nextEligible > today
      ? daysBetweenIsoDates(today, nextEligible)
      : 0;

  const donations = row.donor_id
    ? (db
        .prepare(
          `SELECT id, donor_id, donation_date, blood_bank_name, receipt_url, receipt_mime,
                  verification_status, rejection_reason, approved_by, created_at
           FROM donation_records
           WHERE donor_id = ?
           ORDER BY donation_date DESC, created_at DESC`,
        )
        .all(String(row.donor_id)) as DonationRecordItem[])
    : [];

  return {
    user: {
      id: String(row.user_id),
      full_name: String(row.full_name),
      phone: String(row.phone),
      role: String(row.role),
      mobile_verified: Boolean(row.mobile_verified),
      is_suspended: Boolean(row.is_suspended),
      created_at: String(row.created_at),
    },
    profile: row.donor_id
      ? {
          id: String(row.donor_id),
          user_id: String(row.user_id),
          age: Number(row.age),
          gender: String(row.gender),
          blood_group: String(row.blood_group) as BloodGroup,
          weight: Number(row.weight),
          state: String(row.state),
          district: String(row.district),
          city: String(row.city),
          address: String(row.address),
          last_donation_date: (row.last_donation_date as string | null) ?? null,
          availability_status: String(row.availability_status),
          is_demo: Boolean(row.is_demo),
        }
      : null,
    eligibility: {
      last_verified_donation_date: (row.last_verified_donation_date as string | null) ?? null,
      next_eligible_date: nextEligible,
      cooldown_status: cooldownStatus,
      cooldown_days: Number(row.cooldown_days ?? getConfiguredCooldownDays()),
      days_remaining: daysRemaining,
    },
    donations,
  };
}
