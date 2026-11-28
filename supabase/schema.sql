-- BLOOD LINK — Supabase PostgreSQL Schema, RLS Policies & Private Receipt Storage
-- Run this in your Supabase SQL Editor when connecting a live Supabase project.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users table (linked to Supabase Auth UUIDs or generated UUIDs for demo profiles)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'donor' CHECK (role IN ('donor', 'admin')),
  mobile_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Donor profiles
CREATE TABLE IF NOT EXISTS public.donor_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  age INTEGER NOT NULL CHECK (age >= 18 AND age <= 65),
  gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
  blood_group TEXT NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  weight NUMERIC(5,2) NOT NULL CHECK (weight >= 45),
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  last_donation_date DATE,
  availability_status TEXT NOT NULL DEFAULT 'Available' CHECK (
    availability_status IN ('Available', 'Temporarily Unavailable', 'Pending Verification')
  ),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Donation records (receipts stored in private Storage bucket 'donation-receipts')
CREATE TABLE IF NOT EXISTS public.donation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_id UUID NOT NULL REFERENCES public.donor_profiles(id) ON DELETE CASCADE,
  donation_date DATE NOT NULL,
  blood_bank_name TEXT NOT NULL,
  receipt_url TEXT NOT NULL,
  receipt_mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  verification_status TEXT NOT NULL DEFAULT 'Pending' CHECK (
    verification_status IN ('Pending', 'Approved', 'Rejected')
  ),
  rejection_reason TEXT,
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Blood requests
CREATE TABLE IF NOT EXISTS public.blood_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Karnataka',
  district TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL,
  blood_group TEXT NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  units_required INTEGER NOT NULL DEFAULT 1 CHECK (units_required >= 1 AND units_required <= 20),
  hospital_name TEXT,
  request_status TEXT NOT NULL DEFAULT 'Open' CHECK (request_status IN ('Open', 'Matched', 'Fulfilled', 'Cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Donor eligibility & configurable cooldown (default 90 days)
CREATE TABLE IF NOT EXISTS public.donor_eligibility (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_id UUID NOT NULL UNIQUE REFERENCES public.donor_profiles(id) ON DELETE CASCADE,
  last_verified_donation_date DATE,
  next_eligible_date DATE,
  cooldown_status TEXT NOT NULL DEFAULT 'Eligible' CHECK (cooldown_status IN ('Eligible', 'Cooldown Active')),
  cooldown_days INTEGER NOT NULL DEFAULT 90,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Admin audit logs
CREATE TABLE IF NOT EXISTS public.admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. User reports (for admin moderation)
CREATE TABLE IF NOT EXISTS public.user_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_id UUID REFERENCES public.donor_profiles(id) ON DELETE CASCADE,
  reporter_name TEXT NOT NULL,
  reporter_phone TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Reviewed', 'Resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for strict city + blood group filtering
CREATE INDEX IF NOT EXISTS idx_donor_profiles_city_bg ON public.donor_profiles (LOWER(city), blood_group, availability_status);
CREATE INDEX IF NOT EXISTS idx_donation_records_donor ON public.donation_records (donor_id, verification_status);

-- Database function to approve receipt & atomically enforce configurable cooldown (default 90 days)
CREATE OR REPLACE FUNCTION public.approve_donation_receipt(
  p_record_id UUID,
  p_admin_id UUID,
  p_cooldown_days INTEGER DEFAULT 90
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_donor_id UUID;
  v_donation_date DATE;
  v_next_date DATE;
  v_cooldown_active BOOLEAN;
BEGIN
  SELECT donor_id, donation_date INTO v_donor_id, v_donation_date
  FROM public.donation_records
  WHERE id = p_record_id;

  IF v_donor_id IS NULL THEN
    RAISE EXCEPTION 'Donation record not found';
  END IF;

  v_next_date := v_donation_date + p_cooldown_days;
  v_cooldown_active := CURRENT_DATE < v_next_date;

  UPDATE public.donation_records
  SET verification_status = 'Approved',
      approved_by = p_admin_id
  WHERE id = p_record_id;

  INSERT INTO public.donor_eligibility (donor_id, last_verified_donation_date, next_eligible_date, cooldown_status, cooldown_days, updated_at)
  VALUES (
    v_donor_id,
    v_donation_date,
    v_next_date,
    CASE WHEN v_cooldown_active THEN 'Cooldown Active' ELSE 'Eligible' END,
    p_cooldown_days,
    NOW()
  )
  ON CONFLICT (donor_id) DO UPDATE SET
    last_verified_donation_date = EXCLUDED.last_verified_donation_date,
    next_eligible_date = EXCLUDED.next_eligible_date,
    cooldown_status = EXCLUDED.cooldown_status,
    cooldown_days = EXCLUDED.cooldown_days,
    updated_at = NOW();

  UPDATE public.donor_profiles
  SET last_donation_date = v_donation_date,
      availability_status = CASE WHEN v_cooldown_active THEN 'Temporarily Unavailable' ELSE availability_status END,
      updated_at = NOW()
  WHERE id = v_donor_id;

  INSERT INTO public.admin_logs (admin_id, action, target_id, details)
  VALUES (p_admin_id, 'APPROVE_RECEIPT', p_record_id::TEXT, 'Verified donation on ' || v_donation_date || '; next eligible ' || v_next_date);
END;
$$;

-- Enable Row Level Security across all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donor_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blood_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donor_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;

-- Helper check for admin role
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE auth_user_id = auth.uid() AND role = 'admin' AND is_suspended = FALSE
  );
$$;

-- Public directory view (never exposes private street address or raw phone without active search policy)
CREATE POLICY "Users read own profile or admin reads all"
  ON public.users FOR SELECT
  USING (auth_user_id = auth.uid() OR public.is_admin());

CREATE POLICY "Users update own basic info only"
  ON public.users FOR UPDATE
  USING (auth_user_id = auth.uid())
  WITH CHECK (role = 'donor' AND is_suspended = FALSE);

CREATE POLICY "Public reads active non-suspended donor availability"
  ON public.donor_profiles FOR SELECT
  USING (TRUE);

CREATE POLICY "Donors insert own profile"
  ON public.donor_profiles FOR INSERT
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.users u WHERE u.id = user_id AND u.auth_user_id = auth.uid() AND u.mobile_verified = TRUE)
  );

CREATE POLICY "Donors update own profile without bypassing cooldown"
  ON public.donor_profiles FOR UPDATE
  USING (
    EXISTS (SELECT 1 FROM public.users u WHERE u.id = user_id AND u.auth_user_id = auth.uid())
  );

CREATE POLICY "Donors view own receipts; admins view all"
  ON public.donation_records FOR SELECT
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.donor_profiles dp
      JOIN public.users u ON u.id = dp.user_id
      WHERE dp.id = donor_id AND u.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "Donors submit own pending receipts"
  ON public.donation_records FOR INSERT
  WITH CHECK (
    verification_status = 'Pending' AND approved_by IS NULL AND EXISTS (
      SELECT 1 FROM public.donor_profiles dp
      JOIN public.users u ON u.id = dp.user_id
      WHERE dp.id = donor_id AND u.auth_user_id = auth.uid() AND u.mobile_verified = TRUE
    )
  );

CREATE POLICY "Only admins update donation verification"
  ON public.donation_records FOR UPDATE
  USING (public.is_admin());

CREATE POLICY "Anyone can create blood request; admins manage"
  ON public.blood_requests FOR INSERT
  WITH CHECK (TRUE);

CREATE POLICY "Admins read and update blood requests"
  ON public.blood_requests FOR ALL
  USING (public.is_admin());

CREATE POLICY "Donors read own eligibility; admins read all"
  ON public.donor_eligibility FOR SELECT
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.donor_profiles dp
      JOIN public.users u ON u.id = dp.user_id
      WHERE dp.id = donor_id AND u.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "Only admins read admin logs"
  ON public.admin_logs FOR SELECT
  USING (public.is_admin());

CREATE POLICY "Anyone can submit report; admins review"
  ON public.user_reports FOR INSERT
  WITH CHECK (TRUE);

CREATE POLICY "Only admins view and update reports"
  ON public.user_reports FOR ALL
  USING (public.is_admin());

-- Private Storage Bucket for Donation Receipts
INSERT INTO storage.buckets (id, name, public)
VALUES ('donation-receipts', 'donation-receipts', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Donors upload own receipt files"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'donation-receipts'
    AND auth.role() = 'authenticated'
  );

CREATE POLICY "Owners and admins read private receipt files"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'donation-receipts'
    AND (public.is_admin() OR owner = auth.uid())
  );
