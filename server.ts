import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { isValidBloodGroup, type BloodGroup } from './src/lib/compatibility.ts';
import {
  UPLOADS_DIR,
  addDaysToIsoDate,
  claimFirstAdminPasscode,
  db,
  daysBetweenIsoDates,
  ensureAdminUserRecord,
  getAdminAuthStatus,
  getConfiguredCooldownDays,
  getDonorFullProfileByUserId,
  getPublicSampleDirectory,
  getPublicStats,
  getSupabaseAdmin,
  hashSecret,
  isSupabaseEnabled,
  normalizePhone,
  searchCompatibleDonorsByCity,
  setConfiguredCooldownDays,
  signSessionToken,
  syncExpiredCooldowns,
  todayIsoDate,
  verifyAdminPasscode,
  verifySecretHash,
  verifySessionToken,
  type AuthTokenPayload,
} from './src/server/store.ts';

interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

function getBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const payload = verifySessionToken(getBearerToken(req));
  if (!payload) {
    res.status(401).json({ error: 'Authentication required. Please verify your mobile number.' });
    return;
  }
  if (payload.role === 'donor') {
    const userRow = db
      .prepare('SELECT is_suspended, mobile_verified FROM users WHERE id = ?')
      .get(payload.userId) as { is_suspended: number; mobile_verified: number } | undefined;
    if (!userRow || userRow.is_suspended) {
      res.status(403).json({ error: 'Account is suspended or unavailable.' });
      return;
    }
    if (!userRow.mobile_verified) {
      res.status(403).json({ error: 'Mobile verification required.' });
      return;
    }
  }
  req.auth = payload;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const payload = verifySessionToken(getBearerToken(req));
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  req.auth = payload;
  next();
}

const allowedReceiptMimes = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/pdf',
]);

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.pdf'].includes(ext) ? ext : '.bin';
    cb(null, `receipt_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!allowedReceiptMimes.has(file.mimetype)) {
      cb(new Error('Only JPG, JPEG, PNG, and PDF files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function resolveSafeUploadPath(filename: string): string | null {
  const baseName = path.basename(filename);
  if (!baseName || baseName !== filename) return null;
  const resolved = path.resolve(UPLOADS_DIR, baseName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  return resolved;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Public stats & sample directory
  app.get('/api/stats', (_req, res) => {
    res.json(getPublicStats());
  });

  app.get('/api/donors/sample', (req, res) => {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const donors = getPublicSampleDirectory(city);
    res.json({ donors });
  });

  // Strict city-based + RBC compatibility search + blood request logging
  app.post('/api/blood/search', async (req, res) => {
    try {
      const {
        state = 'Karnataka',
        district = '',
        city = '',
        bloodGroup = '',
        unitsRequired = 1,
        hospitalName = '',
        contactNumber = '',
        requesterName = 'Emergency Requester',
        recordRequest = false,
      } = req.body ?? {};

      const cityClean = String(city).trim();
      if (!cityClean) {
        res.status(400).json({ error: 'City selection is compulsory for blood search.' });
        return;
      }
      if (!isValidBloodGroup(String(bloodGroup))) {
        res.status(400).json({ error: 'Please select a valid blood group.' });
        return;
      }

      const result = await searchCompatibleDonorsByCity({
        state: String(state),
        district: String(district),
        city: cityClean,
        bloodGroup: String(bloodGroup) as BloodGroup,
      });

      let createdRequestId: string | null = null;
      const phoneNormalized = normalizePhone(String(contactNumber || ''));
      if (recordRequest && phoneNormalized) {
        createdRequestId = crypto.randomUUID();
        const units = Math.max(1, Math.min(20, Math.round(Number(unitsRequired) || 1)));
        const reqStatus =
          result.exactMatches.length + result.compatibleMatches.length > 0 ? 'Matched' : 'Open';
        db.prepare(
          `INSERT INTO blood_requests (
            id, requester_name, contact_number, state, district, city,
            blood_group, units_required, hospital_name, request_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          createdRequestId,
          String(requesterName).trim().slice(0, 80) || 'Emergency Requester',
          phoneNormalized,
          String(state).trim() || 'Karnataka',
          String(district).trim(),
          cityClean,
          String(bloodGroup),
          units,
          String(hospitalName || '').trim().slice(0, 120) || null,
          reqStatus,
        );
      }

      res.json({
        city: cityClean,
        bloodGroup,
        exactMatches: result.exactMatches,
        compatibleMatches: result.compatibleMatches,
        cooldownHiddenCount: result.cooldownHiddenCount,
        requestId: createdRequestId,
        medicalNotice: 'Final transfusion compatibility must always be confirmed by a hospital blood bank.',
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Search failed.' });
    }
  });

  // Public user report submission
  app.post('/api/reports', (req, res) => {
    const { donorId, reporterName, reporterPhone, reason } = req.body ?? {};
    const nameClean = String(reporterName || '').trim();
    const phoneClean = normalizePhone(String(reporterPhone || ''));
    const reasonClean = String(reason || '').trim();
    if (!nameClean || !phoneClean || reasonClean.length < 5) {
      res.status(400).json({ error: 'Please provide your name, valid mobile number, and reason.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO user_reports (id, donor_id, reporter_name, reporter_phone, reason, status)
       VALUES (?, ?, ?, ?, ?, 'Open')`,
    ).run(id, donorId ? String(donorId) : null, nameClean.slice(0, 80), phoneClean, reasonClean.slice(0, 400));
    res.status(201).json({ id, message: 'Report submitted for administrator review.' });
  });

  // Mobile OTP Send
  app.post('/api/auth/send-otp', async (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    if (!phone) {
      res.status(400).json({ error: 'Enter a valid 10-digit mobile number or +91 format.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    if (supabase && isSupabaseEnabled && process.env.SUPABASE_PHONE_SMS_ENABLED === 'true') {
      const { error } = await supabase.auth.signInWithOtp({ phone });
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({
        phone,
        provider: 'supabase',
        message: 'OTP sent via Supabase Phone Authentication.',
      });
      return;
    }

    // Cryptographic 6-digit OTP stored hashed in DB for immediate verification
    const code = String(crypto.randomInt(100000, 999999));
    const { hash, salt } = hashSecret(code);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO otp_verifications (phone, otp_hash, salt, expires_at, attempts, verified, verified_token)
       VALUES (?, ?, ?, ?, 0, 0, NULL)
       ON CONFLICT(phone) DO UPDATE SET
         otp_hash = excluded.otp_hash,
         salt = excluded.salt,
         expires_at = excluded.expires_at,
         attempts = 0,
         verified = 0,
         verified_token = NULL`,
    ).run(phone, hash, salt, expiresAt);

    const existingUser = db
      .prepare('SELECT id, full_name FROM users WHERE phone = ?')
      .get(phone) as { id: string; full_name: string } | undefined;

    res.json({
      phone,
      provider: isSupabaseEnabled ? 'supabase-fallback' : 'local-otp',
      existingUser: Boolean(existingUser),
      previewOtp: code,
      message: 'OTP generated for mobile verification.',
    });
  });

  // Mobile OTP Verify
  app.post('/api/auth/verify-otp', async (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    const otp = String(req.body?.otp || '').trim();
    if (!phone || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Valid mobile number and 6-digit OTP are required.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    if (supabase && isSupabaseEnabled && process.env.SUPABASE_PHONE_SMS_ENABLED === 'true') {
      const { data, error } = await supabase.auth.verifyOtp({
        phone,
        token: otp,
        type: 'sms',
      });
      if (error || !data.user) {
        res.status(401).json({ error: error?.message || 'Invalid OTP code.' });
        return;
      }
    } else {
      const record = db
        .prepare('SELECT * FROM otp_verifications WHERE phone = ?')
        .get(phone) as
        | {
            phone: string;
            otp_hash: string;
            salt: string;
            expires_at: string;
            attempts: number;
          }
        | undefined;

      if (!record) {
        res.status(400).json({ error: 'Please request a new OTP first.' });
        return;
      }
      if (record.attempts >= 5) {
        res.status(429).json({ error: 'Too many invalid attempts. Please request a new OTP.' });
        return;
      }
      if (new Date(record.expires_at).getTime() < Date.now()) {
        res.status(400).json({ error: 'OTP expired. Please request a new code.' });
        return;
      }
      const valid = verifySecretHash(otp, record.otp_hash, record.salt);
      if (!valid) {
        db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE phone = ?').run(phone);
        res.status(401).json({ error: 'Incorrect OTP code. Please check and try again.' });
        return;
      }
    }

    const existingUser = db
      .prepare('SELECT id, full_name, phone, role, is_suspended FROM users WHERE phone = ?')
      .get(phone) as
      | { id: string; full_name: string; phone: string; role: 'donor' | 'admin'; is_suspended: number }
      | undefined;

    if (existingUser) {
      if (existingUser.is_suspended) {
        res.status(403).json({ error: 'This account has been suspended by an administrator.' });
        return;
      }
      db.prepare('UPDATE users SET mobile_verified = 1 WHERE id = ?').run(existingUser.id);
      db.prepare('DELETE FROM otp_verifications WHERE phone = ?').run(phone);
      const token = signSessionToken({
        userId: existingUser.id,
        phone: existingUser.phone,
        role: existingUser.role,
      });
      const account = getDonorFullProfileByUserId(existingUser.id);
      res.json({
        verified: true,
        existingUser: true,
        token,
        account,
      });
      return;
    }

    // New user: issue one-time registration token proving mobile OTP succeeded
    const registrationToken = crypto.randomBytes(24).toString('hex');
    db.prepare(
      `INSERT INTO otp_verifications (phone, otp_hash, salt, expires_at, attempts, verified, verified_token)
       VALUES (?, 'verified', 'verified', ?, 0, 1, ?)
       ON CONFLICT(phone) DO UPDATE SET verified = 1, verified_token = excluded.verified_token, expires_at = excluded.expires_at`,
    ).run(phone, new Date(Date.now() + 20 * 60 * 1000).toISOString(), registrationToken);

    res.json({
      verified: true,
      existingUser: false,
      phone,
      registrationToken,
    });
  });

  // Complete Donor Registration (only after mobile OTP verification)
  app.post('/api/auth/register', (req, res) => {
    const {
      phone: rawPhone,
      registrationToken,
      fullName,
      age,
      gender,
      bloodGroup,
      weight,
      state,
      district,
      city,
      address,
      lastDonationDate,
    } = req.body ?? {};

    const phone = normalizePhone(String(rawPhone || ''));
    if (!phone || !registrationToken) {
      res.status(400).json({ error: 'Verified mobile number and verification token are required.' });
      return;
    }

    const otpRow = db
      .prepare('SELECT verified, verified_token, expires_at FROM otp_verifications WHERE phone = ?')
      .get(phone) as { verified: number; verified_token: string | null; expires_at: string } | undefined;

    if (
      !otpRow ||
      !otpRow.verified ||
      otpRow.verified_token !== String(registrationToken) ||
      new Date(otpRow.expires_at).getTime() < Date.now()
    ) {
      res.status(403).json({ error: 'Mobile OTP verification has expired or is invalid.' });
      return;
    }

    const nameClean = String(fullName || '').trim();
    const ageNum = Number(age);
    const weightNum = Number(weight);
    const genderClean = String(gender || '').trim();
    const bgClean = String(bloodGroup || '').trim();
    const stateClean = String(state || '').trim();
    const districtClean = String(district || '').trim();
    const cityClean = String(city || '').trim();
    const addressClean = String(address || '').trim();
    const lastDonClean = lastDonationDate ? String(lastDonationDate).trim() : null;

    if (!nameClean || nameClean.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!Number.isFinite(ageNum) || ageNum < 18 || ageNum > 65) {
      res.status(400).json({ error: 'Donor age must be between 18 and 65 years.' });
      return;
    }
    if (!['Male', 'Female', 'Other'].includes(genderClean)) {
      res.status(400).json({ error: 'Please select a valid gender.' });
      return;
    }
    if (!isValidBloodGroup(bgClean)) {
      res.status(400).json({ error: 'Please select a valid blood group.' });
      return;
    }
    if (!Number.isFinite(weightNum) || weightNum < 45) {
      res.status(400).json({ error: 'Donor weight must be at least 45 kg.' });
      return;
    }
    if (!stateClean || !districtClean || !cityClean || !addressClean) {
      res.status(400).json({ error: 'State, district, city, and address are required.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
    if (existing) {
      res.status(409).json({ error: 'A donor account with this mobile number already exists.' });
      return;
    }

    const userId = crypto.randomUUID();
    const donorId = crypto.randomUUID();
    const cooldownDays = getConfiguredCooldownDays();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, full_name, phone, role, mobile_verified, is_suspended)
         VALUES (?, ?, ?, 'donor', 1, 0)`,
      ).run(userId, nameClean.slice(0, 80), phone);

      db.prepare(
        `INSERT INTO donor_profiles (
          id, user_id, age, gender, blood_group, weight, state, district, city, address,
          last_donation_date, availability_status, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', 0)`,
      ).run(
        donorId,
        userId,
        Math.round(ageNum),
        genderClean,
        bgClean,
        weightNum,
        stateClean,
        districtClean,
        cityClean,
        addressClean.slice(0, 250),
        lastDonClean || null,
      );

      db.prepare(
        `INSERT INTO donor_eligibility (
          id, donor_id, last_verified_donation_date, next_eligible_date, cooldown_status, cooldown_days
        ) VALUES (?, ?, NULL, NULL, 'Eligible', ?)`,
      ).run(crypto.randomUUID(), donorId, cooldownDays);

      db.prepare('DELETE FROM otp_verifications WHERE phone = ?').run(phone);
    });

    tx();

    const token = signSessionToken({ userId, phone, role: 'donor' });
    const account = getDonorFullProfileByUserId(userId);
    res.status(201).json({ token, account });
  });

  // Authenticated Donor Profile
  app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const account = getDonorFullProfileByUserId(req.auth!.userId);
    if (!account) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    res.json({ account });
  });

  app.patch('/api/me', requireAuth, (req: AuthenticatedRequest, res) => {
    syncExpiredCooldowns();
    const current = getDonorFullProfileByUserId(req.auth!.userId);
    if (!current || !current.profile) {
      res.status(404).json({ error: 'Donor profile not found.' });
      return;
    }

    const {
      fullName,
      age,
      weight,
      state,
      district,
      city,
      address,
      lastDonationDate,
      availabilityStatus,
    } = req.body ?? {};

    const today = todayIsoDate();
    const inActiveCooldown =
      current.eligibility.cooldown_status === 'Cooldown Active' &&
      current.eligibility.next_eligible_date !== null &&
      current.eligibility.next_eligible_date > today;

    if (availabilityStatus === 'Available' && inActiveCooldown) {
      res.status(400).json({
        error: `Cannot mark Available during active cooldown. Next eligible date is ${current.eligibility.next_eligible_date} (${current.eligibility.days_remaining} days remaining).`,
      });
      return;
    }

    const nextName = fullName !== undefined ? String(fullName).trim() : current.user.full_name;
    const nextAge = age !== undefined ? Number(age) : current.profile.age;
    const nextWeight = weight !== undefined ? Number(weight) : current.profile.weight;
    const nextState = state !== undefined ? String(state).trim() : current.profile.state;
    const nextDistrict = district !== undefined ? String(district).trim() : current.profile.district;
    const nextCity = city !== undefined ? String(city).trim() : current.profile.city;
    const nextAddress = address !== undefined ? String(address).trim() : current.profile.address;
    const nextLastDonation =
      lastDonationDate !== undefined
        ? lastDonationDate
          ? String(lastDonationDate).trim()
          : null
        : current.profile.last_donation_date;

    const allowedAvailabilities = ['Available', 'Temporarily Unavailable'];
    const nextAvailability =
      availabilityStatus !== undefined && allowedAvailabilities.includes(String(availabilityStatus))
        ? String(availabilityStatus)
        : current.profile.availability_status;

    if (!nextName || nextAge < 18 || nextAge > 65 || nextWeight < 45 || !nextCity || !nextAddress) {
      res.status(400).json({ error: 'Please check age (18–65), weight (>=45 kg), city, and address.' });
      return;
    }

    db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(nextName.slice(0, 80), req.auth!.userId);
    db.prepare(
      `UPDATE donor_profiles
       SET age = ?, weight = ?, state = ?, district = ?, city = ?, address = ?,
           last_donation_date = ?, availability_status = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      Math.round(nextAge),
      nextWeight,
      nextState,
      nextDistrict,
      nextCity,
      nextAddress.slice(0, 250),
      nextLastDonation,
      nextAvailability,
      current.profile.id,
    );

    const updated = getDonorFullProfileByUserId(req.auth!.userId);
    res.json({ account: updated });
  });

  // Upload Donation Receipt (never auto-blocks donor; sets Pending)
  app.post(
    '/api/donations/upload',
    requireAuth,
    upload.single('receipt'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const account = getDonorFullProfileByUserId(req.auth!.userId);
        if (!account || !account.profile) {
          if (req.file) fs.unlinkSync(req.file.path);
          res.status(404).json({ error: 'Donor profile required before uploading receipts.' });
          return;
        }

        const donationDate = String(req.body?.donationDate || '').trim();
        const bloodBankName = String(req.body?.bloodBankName || '').trim();

        if (!/^\d{4}-\d{2}-\d{2}$/.test(donationDate)) {
          if (req.file) fs.unlinkSync(req.file.path);
          res.status(400).json({ error: 'Valid donation date (YYYY-MM-DD) is required.' });
          return;
        }
        if (donationDate > todayIsoDate()) {
          if (req.file) fs.unlinkSync(req.file.path);
          res.status(400).json({ error: 'Donation date cannot be in the future.' });
          return;
        }
        if (bloodBankName.length < 3) {
          if (req.file) fs.unlinkSync(req.file.path);
          res.status(400).json({ error: 'Hospital or Blood Bank name is required.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'Receipt file (JPG, JPEG, PNG, or PDF) is required.' });
          return;
        }

        const recordId = crypto.randomUUID();
        let storedPath = req.file.filename;

        // If Supabase Storage is configured, also upload to private 'donation-receipts' bucket
        const supabase = getSupabaseAdmin();
        if (supabase && isSupabaseEnabled) {
          const buffer = fs.readFileSync(req.file.path);
          const remotePath = `${account.profile.id}/${req.file.filename}`;
          const { error: storageErr } = await supabase.storage
            .from('donation-receipts')
            .upload(remotePath, buffer, {
              contentType: req.file.mimetype,
              upsert: false,
            });
          if (!storageErr) {
            storedPath = `supabase:${remotePath}`;
          }
        }

        db.prepare(
          `INSERT INTO donation_records (
            id, donor_id, donation_date, blood_bank_name, receipt_url, receipt_mime, verification_status
          ) VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
        ).run(
          recordId,
          account.profile.id,
          donationDate,
          bloodBankName.slice(0, 140),
          storedPath,
          req.file.mimetype,
        );

        res.status(201).json({
          recordId,
          verification_status: 'Pending',
          message:
            'Receipt uploaded to private storage and queued for admin approval. Your donor status remains active until verified.',
        });
      } catch (err) {
        if (req.file && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
      }
    },
  );

  // Private receipt viewer (only owner donor or authenticated Admin)
  app.get('/api/receipts/:id/file', requireAuth, async (req: AuthenticatedRequest, res) => {
    const row = db
      .prepare(
        `SELECT dr.id, dr.receipt_url, dr.receipt_mime, dp.user_id
         FROM donation_records dr
         JOIN donor_profiles dp ON dp.id = dr.donor_id
         WHERE dr.id = ?`,
      )
      .get(String(req.params.id)) as
      | { id: string; receipt_url: string; receipt_mime: string; user_id: string }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }

    const isOwner = row.user_id === req.auth!.userId;
    const isAdmin = req.auth!.role === 'admin';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'Unauthorized to view this private receipt.' });
      return;
    }

    if (row.receipt_url.startsWith('supabase:') && isSupabaseEnabled) {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const objectPath = row.receipt_url.replace('supabase:', '');
        const { data, error } = await supabase.storage
          .from('donation-receipts')
          .download(objectPath);
        if (!error && data) {
          const buf = Buffer.from(await data.arrayBuffer());
          res.setHeader('Content-Type', row.receipt_mime);
          res.send(buf);
          return;
        }
      }
    }

    const safePath = resolveSafeUploadPath(row.receipt_url);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Receipt file missing on server.' });
      return;
    }

    res.setHeader('Content-Type', row.receipt_mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(safePath);
  });

  // Admin auth status, first-run claim, and login
  app.get('/api/admin/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  app.post('/api/admin/claim', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Choose an admin passcode of at least 6 characters.' });
      return;
    }
    const claimed = claimFirstAdminPasscode(passcode);
    if (!claimed) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }
    const adminId = ensureAdminUserRecord();
    db.prepare(
      `INSERT INTO admin_logs (id, admin_id, action, target_id, details)
       VALUES (?, ?, 'CLAIM_ADMIN_ACCESS', ?, 'Initial administrator passcode configured')`,
    ).run(crypto.randomUUID(), adminId, adminId);

    const token = signSessionToken({ userId: adminId, phone: '+910000000000', role: 'admin' });
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    if (!passcode || !verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }
    const adminId = ensureAdminUserRecord();
    const token = signSessionToken({ userId: adminId, phone: '+910000000000', role: 'admin' });
    res.json({ token });
  });

  // Admin Overview & Management APIs
  app.get('/api/admin/overview', requireAdmin, (req, res) => {
    syncExpiredCooldowns();
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const city = typeof req.query.city === 'string' ? req.query.city.trim().toLowerCase() : '';
    const bloodGroup = typeof req.query.bloodGroup === 'string' ? req.query.bloodGroup.trim() : '';

    const allDonorsRaw = db
      .prepare(
        `SELECT dp.id, dp.user_id, dp.age, dp.gender, dp.blood_group, dp.weight,
                dp.state, dp.district, dp.city, dp.address, dp.last_donation_date,
                dp.availability_status, dp.is_demo, dp.created_at,
                u.full_name, u.phone, u.mobile_verified, u.is_suspended,
                de.last_verified_donation_date, de.next_eligible_date, de.cooldown_status, de.cooldown_days
         FROM donor_profiles dp
         JOIN users u ON u.id = dp.user_id
         LEFT JOIN donor_eligibility de ON de.donor_id = dp.id
         ORDER BY dp.is_demo ASC, dp.created_at DESC`,
      )
      .all() as Record<string, unknown>[];

    const today = todayIsoDate();
    const allDonors = allDonorsRaw.map((r) => {
      const nextElig = (r.next_eligible_date as string | null) ?? null;
      const cdStatus = (r.cooldown_status as string | null) ?? 'Eligible';
      return {
        ...r,
        mobile_verified: Boolean(r.mobile_verified),
        is_demo: Boolean(r.is_demo),
        is_suspended: Boolean(r.is_suspended),
        days_remaining:
          cdStatus === 'Cooldown Active' && nextElig && nextElig > today
            ? daysBetweenIsoDates(today, nextElig)
            : 0,
      };
    });

    const filteredDonors = allDonors.filter((d: Record<string, unknown>) => {
      if (q) {
        const nameMatch = String(d.full_name).toLowerCase().includes(q);
        const phoneMatch = String(d.phone).toLowerCase().includes(q);
        if (!nameMatch && !phoneMatch) return false;
      }
      if (city && String(d.city).toLowerCase() !== city) return false;
      if (bloodGroup && String(d.blood_group) !== bloodGroup) return false;
      return true;
    });

    const donations = db
      .prepare(
        `SELECT dr.*, u.full_name as donor_name, u.phone as donor_phone,
                dp.blood_group as donor_blood_group, dp.city as donor_city
         FROM donation_records dr
         JOIN donor_profiles dp ON dp.id = dr.donor_id
         JOIN users u ON u.id = dp.user_id
         ORDER BY CASE dr.verification_status WHEN 'Pending' THEN 1 WHEN 'Approved' THEN 2 ELSE 3 END, dr.created_at DESC`,
      )
      .all();

    const bloodRequests = db
      .prepare('SELECT * FROM blood_requests ORDER BY created_at DESC')
      .all();

    const reports = db
      .prepare(
        `SELECT ur.*, u.full_name as donor_name, dp.city as donor_city
         FROM user_reports ur
         LEFT JOIN donor_profiles dp ON dp.id = ur.donor_id
         LEFT JOIN users u ON u.id = dp.user_id
         ORDER BY ur.created_at DESC`,
      )
      .all();

    const logs = db
      .prepare('SELECT * FROM admin_logs ORDER BY created_at DESC LIMIT 80')
      .all();

    const stats = {
      totalDonors: allDonors.length,
      availableDonors: allDonors.filter(
        (d: Record<string, unknown>) =>
          !d.is_suspended && d.availability_status === 'Available' && d.cooldown_status !== 'Cooldown Active',
      ).length,
      temporarilyUnavailableDonors: allDonors.filter(
        (d: Record<string, unknown>) =>
          d.availability_status === 'Temporarily Unavailable' || d.cooldown_status === 'Cooldown Active',
      ).length,
      totalBloodRequests: bloodRequests.length,
      pendingReceipts: (donations as { verification_status: string }[]).filter(
        (d) => d.verification_status === 'Pending',
      ).length,
      approvedDonations: (donations as { verification_status: string }[]).filter(
        (d) => d.verification_status === 'Approved',
      ).length,
      rejectedReceipts: (donations as { verification_status: string }[]).filter(
        (d) => d.verification_status === 'Rejected',
      ).length,
    };

    res.json({
      stats,
      cooldownDays: getConfiguredCooldownDays(),
      donors: filteredDonors,
      donations,
      bloodRequests,
      reports,
      logs,
    });
  });

  // Admin: Approve donation receipt & trigger configurable 90-day cooldown
  app.post('/api/admin/donations/:id/approve', requireAdmin, (req: AuthenticatedRequest, res) => {
    const recordId = String(req.params.id);
    const record = db
      .prepare('SELECT id, donor_id, donation_date, verification_status FROM donation_records WHERE id = ?')
      .get(recordId) as
      | { id: string; donor_id: string; donation_date: string; verification_status: string }
      | undefined;

    if (!record) {
      res.status(404).json({ error: 'Donation record not found.' });
      return;
    }

    const cooldownDays = getConfiguredCooldownDays();
    const nextEligibleDate = addDaysToIsoDate(record.donation_date, cooldownDays);
    const today = todayIsoDate();
    const isCooldownActive = today < nextEligibleDate;
    const cooldownStatus = isCooldownActive ? 'Cooldown Active' : 'Eligible';

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE donation_records
         SET verification_status = 'Approved', rejection_reason = NULL, approved_by = ?
         WHERE id = ?`,
      ).run(req.auth!.userId, recordId);

      db.prepare(
        `INSERT INTO donor_eligibility (
          id, donor_id, last_verified_donation_date, next_eligible_date, cooldown_status, cooldown_days, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(donor_id) DO UPDATE SET
          last_verified_donation_date = excluded.last_verified_donation_date,
          next_eligible_date = excluded.next_eligible_date,
          cooldown_status = excluded.cooldown_status,
          cooldown_days = excluded.cooldown_days,
          updated_at = datetime('now')`,
      ).run(crypto.randomUUID(), record.donor_id, record.donation_date, nextEligibleDate, cooldownStatus, cooldownDays);

      db.prepare(
        `UPDATE donor_profiles
         SET last_donation_date = ?,
             availability_status = CASE WHEN ? = 1 THEN 'Temporarily Unavailable' ELSE availability_status END,
             updated_at = datetime('now')
         WHERE id = ?`,
      ).run(record.donation_date, isCooldownActive ? 1 : 0, record.donor_id);

      db.prepare(
        `INSERT INTO admin_logs (id, admin_id, action, target_id, details)
         VALUES (?, ?, 'APPROVE_RECEIPT', ?, ?)`,
      ).run(
        crypto.randomUUID(),
        req.auth!.userId,
        recordId,
        `Approved donation (${record.donation_date}); ${cooldownDays}-day cooldown until ${nextEligibleDate}`,
      );
    });

    tx();
    res.json({
      approved: true,
      nextEligibleDate,
      cooldownStatus,
      cooldownDays,
    });
  });

  // Admin: Reject donation receipt
  app.post('/api/admin/donations/:id/reject', requireAdmin, (req: AuthenticatedRequest, res) => {
    const recordId = String(req.params.id);
    const reason = String(req.body?.reason || 'Receipt details could not be verified').trim().slice(0, 240);
    const existing = db.prepare('SELECT id FROM donation_records WHERE id = ?').get(recordId);
    if (!existing) {
      res.status(404).json({ error: 'Donation record not found.' });
      return;
    }

    db.prepare(
      `UPDATE donation_records
       SET verification_status = 'Rejected', rejection_reason = ?, approved_by = ?
       WHERE id = ?`,
    ).run(reason, req.auth!.userId, recordId);

    db.prepare(
      `INSERT INTO admin_logs (id, admin_id, action, target_id, details)
       VALUES (?, ?, 'REJECT_RECEIPT', ?, ?)`,
    ).run(crypto.randomUUID(), req.auth!.userId, recordId, `Rejected receipt: ${reason}`);

    res.json({ rejected: true });
  });

  // Admin: Suspend or unsuspend account
  app.patch('/api/admin/users/:userId/suspend', requireAdmin, (req: AuthenticatedRequest, res) => {
    const userId = String(req.params.userId);
    const suspend = Boolean(req.body?.suspend);
    const user = db.prepare('SELECT id, full_name FROM users WHERE id = ? AND role = ?').get(userId, 'donor') as
      | { id: string; full_name: string }
      | undefined;
    if (!user) {
      res.status(404).json({ error: 'Donor account not found.' });
      return;
    }

    db.prepare('UPDATE users SET is_suspended = ? WHERE id = ?').run(suspend ? 1 : 0, userId);
    db.prepare(
      `INSERT INTO admin_logs (id, admin_id, action, target_id, details)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      req.auth!.userId,
      suspend ? 'SUSPEND_DONOR' : 'REACTIVATE_DONOR',
      userId,
      `${suspend ? 'Suspended' : 'Reactivated'} donor account (${user.full_name})`,
    );
    res.json({ userId, is_suspended: suspend });
  });

  // Admin: Update blood request status
  app.patch('/api/admin/requests/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const reqId = String(req.params.id);
    const status = String(req.body?.status || '');
    if (!['Open', 'Matched', 'Fulfilled', 'Cancelled'].includes(status)) {
      res.status(400).json({ error: 'Invalid request status.' });
      return;
    }
    db.prepare('UPDATE blood_requests SET request_status = ? WHERE id = ?').run(status, reqId);
    db.prepare(
      `INSERT INTO admin_logs (id, admin_id, action, target_id, details)
       VALUES (?, ?, 'UPDATE_BLOOD_REQUEST', ?, ?)`,
    ).run(crypto.randomUUID(), req.auth!.userId, reqId, `Updated blood request status to ${status}`);
    res.json({ id: reqId, request_status: status });
  });

  // Admin: Update report status
  app.patch('/api/admin/reports/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const reportId = String(req.params.id);
    const status = String(req.body?.status || '');
    if (!['Open', 'Reviewed', 'Resolved'].includes(status)) {
      res.status(400).json({ error: 'Invalid report status.' });
      return;
    }
    db.prepare('UPDATE user_reports SET status = ? WHERE id = ?').run(status, reportId);
    db.prepare(
      `INSERT INTO admin_logs (id, admin_id, action, target_id, details)
       VALUES (?, ?, 'UPDATE_REPORT', ?, ?)`,
    ).run(crypto.randomUUID(), req.auth!.userId, reportId, `Marked user report as ${status}`);
    res.json({ id: reportId, status });
  });

  // Admin: Configure cooldown interval (prototype rule defaults to 90 days)
  app.patch('/api/admin/settings/cooldown', requireAdmin, (req: AuthenticatedRequest, res) => {
    const days = Number(req.body?.cooldownDays);
    if (!Number.isFinite(days) || days < 1 || days > 365) {
      res.status(400).json({ error: 'Cooldown days must be between 1 and 365.' });
      return;
    }
    const saved = setConfiguredCooldownDays(days);
    db.prepare(
      `INSERT INTO admin_logs (id, admin_id, action, target_id, details)
       VALUES (?, ?, 'UPDATE_COOLDOWN_DAYS', 'cooldown_days', ?)`,
    ).run(crypto.randomUUID(), req.auth!.userId, `Set configurable donation cooldown to ${saved} days`);
    res.json({ cooldownDays: saved });
  });

  // Multer / error handler for API routes
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Request error';
    res.status(400).json({ error: msg });
  });

  // Mount Vite dev middleware or static dist assets
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BLOOD LINK server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start BLOOD LINK server:', err);
  process.exit(1);
});
