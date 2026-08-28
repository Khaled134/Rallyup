-- RallyUp database schema (SQLite dialect; portable to PostgreSQL/MySQL with minor edits)
PRAGMA foreign_keys = ON;

-- ---------- Accounts ----------
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK (role IN ('applicant','company','admin')),
  email TEXT NOT NULL UNIQUE,
  mobile TEXT,
  password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  mobile_verified INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  privacy_accepted_at TEXT,
  whatsapp_consent INTEGER NOT NULL DEFAULT 0,
  marketing_consent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Master data (controlled drop-down lists) ----------
CREATE TABLE IF NOT EXISTS master_data (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,        -- qualification_level, major, job_family, job_title, experience_field, experience_range, sector, location, employment_type, application_stage, rejection_reason
  value_en TEXT NOT NULL,
  value_ar TEXT,
  parent_id INTEGER REFERENCES master_data(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (category, value_en)
);

-- ---------- Applicants ----------
CREATE TABLE IF NOT EXISTS applicant_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  headline TEXT,
  bio TEXT,
  date_of_birth TEXT,
  location_id INTEGER REFERENCES master_data(id),
  work_authorization TEXT,
  expected_salary REAL,
  current_salary REAL,            -- optional, sensitive
  referral_source TEXT,
  referrer_name TEXT,
  total_experience_months INTEGER DEFAULT 0,
  avatar_path TEXT,
  open_to_work INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS applicant_experience (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employer TEXT NOT NULL,
  job_title_id INTEGER REFERENCES master_data(id),
  experience_field_id INTEGER REFERENCES master_data(id),
  start_date TEXT NOT NULL,
  end_date TEXT,                  -- NULL = current
  description TEXT
);

CREATE TABLE IF NOT EXISTS applicant_qualifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level_id INTEGER REFERENCES master_data(id),
  degree_title TEXT,
  major_id INTEGER REFERENCES master_data(id),
  institution TEXT,
  graduation_year INTEGER
);

CREATE TABLE IF NOT EXISTS applicant_skills (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  PRIMARY KEY (user_id, skill)
);

-- Career interests: job titles, majors, sectors, preferred companies
CREATE TABLE IF NOT EXISTS applicant_interests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('job_title','major','sector','company')),
  master_id INTEGER REFERENCES master_data(id),
  company_id INTEGER REFERENCES companies(id),
  UNIQUE (user_id, kind, master_id, company_id)
);

CREATE TABLE IF NOT EXISTS applicant_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'cv',       -- cv, cover_letter, other
  file_name TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  is_primary INTEGER NOT NULL DEFAULT 0,
  scan_status TEXT NOT NULL DEFAULT 'pending', -- pending, clean, infected
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_enabled INTEGER NOT NULL DEFAULT 1,
  whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
  inapp_enabled INTEGER NOT NULL DEFAULT 1,
  frequency TEXT NOT NULL DEFAULT 'instant' -- instant, daily, weekly
);

CREATE TABLE IF NOT EXISTS company_follows (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('follow','mute')),
  PRIMARY KEY (user_id, company_id)
);

CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  saved_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, job_id)
);

-- ---------- Companies ----------
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  legal_name TEXT,
  registration_no TEXT,
  sector_id INTEGER REFERENCES master_data(id),
  location_id INTEGER REFERENCES master_data(id),
  website TEXT,
  description TEXT,
  logo_path TEXT,
  size TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending'
      CHECK (verification_status IN ('pending','form_sent','submitted','paid','needs_correction','verified','rejected','suspended')),
  verification_note TEXT,
  activation_fee_paid INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  premium_plan TEXT NOT NULL DEFAULT 'standard',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS company_users (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'admin',   -- admin, reviewer
  full_name TEXT,
  job_title TEXT,
  PRIMARY KEY (user_id, company_id)
);

CREATE TABLE IF NOT EXISTS company_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,   -- activation_form, commercial_registration, authorization_letter
  file_name TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Jobs (recruitment announcements) ----------
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users(id),
  title TEXT NOT NULL,
  job_title_id INTEGER REFERENCES master_data(id),
  vacancies INTEGER NOT NULL DEFAULT 1,
  department TEXT,
  location_id INTEGER REFERENCES master_data(id),
  employment_type_id INTEGER REFERENCES master_data(id),
  work_mode TEXT DEFAULT 'on-site',      -- on-site, hybrid, remote
  description TEXT NOT NULL,
  experience_range_id INTEGER REFERENCES master_data(id),
  min_experience_months INTEGER DEFAULT 0,
  qualification_level_id INTEGER REFERENCES master_data(id),
  degree_title TEXT,
  min_age INTEGER, max_age INTEGER,
  salary_min REAL, salary_max REAL, salary_disclosed INTEGER NOT NULL DEFAULT 0,
  skills TEXT,                            -- comma separated
  application_questions TEXT,             -- JSON array of strings
  duration_days INTEGER NOT NULL,
  fee_amount REAL NOT NULL DEFAULT 0,
  is_featured INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft'
      CHECK (status IN ('draft','pending_payment','published','expired_grace','closed','rejected')),
  published_at TEXT,
  closes_at TEXT,
  closed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS job_experience_fields (
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  master_id INTEGER NOT NULL REFERENCES master_data(id),
  PRIMARY KEY (job_id, master_id)
);
CREATE TABLE IF NOT EXISTS job_majors (
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  master_id INTEGER NOT NULL REFERENCES master_data(id),
  PRIMARY KEY (job_id, master_id)
);

-- ---------- Applications ----------
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  applicant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cv_document_id INTEGER REFERENCES applicant_documents(id),
  profile_snapshot TEXT NOT NULL,        -- JSON copy of profile at submission time
  answers TEXT,                          -- JSON
  stage TEXT NOT NULL DEFAULT 'new'
      CHECK (stage IN ('new','under_review','shortlisted','interview','accepted','rejected','withdrawn')),
  rejection_reason TEXT,
  company_note TEXT,
  privacy_accepted_at TEXT NOT NULL,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (job_id, applicant_id)
);

CREATE TABLE IF NOT EXISTS application_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  actor_id INTEGER REFERENCES users(id),
  from_stage TEXT, to_stage TEXT,
  message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Payments / fees ----------
CREATE TABLE IF NOT EXISTS fee_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payer_user_id INTEGER NOT NULL REFERENCES users(id),
  company_id INTEGER REFERENCES companies(id),
  kind TEXT NOT NULL CHECK (kind IN ('activation','posting','extension','company_premium','applicant_premium')),
  reference_id INTEGER,                 -- job id / subscription id
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'KWD',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','refunded')),
  provider TEXT DEFAULT 'manual',
  provider_ref TEXT,
  invoice_no TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  company_id INTEGER REFERENCES companies(id),
  plan TEXT NOT NULL,                    -- applicant_premium, company_premium
  billing TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL DEFAULT 'active',
  starts_at TEXT NOT NULL DEFAULT (datetime('now')),
  ends_at TEXT
);

-- ---------- Notifications ----------
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                   -- job_match, application_confirmed, status_update, verification, expiry, system
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email','whatsapp','inapp')),
  status TEXT NOT NULL DEFAULT 'queued', -- queued, sent, failed
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  sent_at TEXT
);

-- ---------- Audit ----------
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT, entity_id INTEGER,
  details TEXT,
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, closes_at);
CREATE INDEX IF NOT EXISTS idx_apps_job ON applications(job_id, stage);
CREATE INDEX IF NOT EXISTS idx_apps_applicant ON applications(applicant_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_master_cat ON master_data(category, is_active);
