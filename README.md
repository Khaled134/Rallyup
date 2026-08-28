# RallyUp — Where talent meets opportunity

A two-sided recruitment platform (applicants · verified companies · administrators) built from the
*RallyUp Functional & Business Requirements* specification. Node.js + Express API, SQLite database
(portable to PostgreSQL/MySQL), and a responsive single-page front end.

## Quick start (local)

```bash
npm install
cp .env.example .env        # edit JWT_SECRET
npm start                   # http://localhost:3000
```

The first start creates `data/rallyup.db`, loads the master data (drop-down lists, fees) and seeds
demo accounts (password for all: `Password123!`):

| Role | Email | What to try |
|---|---|---|
| Applicant | sulaiman@demo.kw | Dashboard, profile, apply, track, premium |
| Company (verified) | hr@kfh.demo | Post a job → checkout → review applicants → bulk decisions |
| Company (pending) | hr@newco.demo | Verification flow (form, documents, activation fee) |
| Admin | admin@rallyup.kw | Verify companies, fees, master data, payments, audit |

Set `SEED_DEMO=false` in `.env` before first start for a clean production database
(you must then create the first admin: `node scripts/create-admin.js you@company.com Password`).

## What is implemented (mapped to the specification)

**Applicant** — registration with privacy acceptance and WhatsApp consent; email/mobile verification
hooks; structured profile (experience, qualifications, salary, eligibility, referral, interests, skills)
using the shared master-data lists; PDF-only CV upload with size limit, versioning and primary flag;
filters (company, sector, title, major, experience, qualification, location, salary, date, work mode);
follow/mute companies; saved jobs; explainable match score; application journey with gap warning,
snapshot of profile + CV version, privacy confirmation, duplicate prevention, timeline and withdrawal;
notification preferences (in-app / email / WhatsApp, instant/daily/weekly); premium subscription with
the free-vs-premium feature table; data export and account deletion.

**Company** — registration with business email; activation form download; secure document upload
(stamped form, commercial registration, authorization letter); activation fee payment; admin review
→ verified; announcement creation with controlled criteria, duration-based pricing, featured add-on and
premium discount shown before checkout; pay-before-publish; matching applicants notified on publish;
applicant list restricted to the company's own announcements with sort/filter (match, experience,
salary, qualification, major, field, stage); CV download (audited); stages New → Under review →
Shortlisted → Interview → Accepted / Rejected with bulk update, message preview and rejection reason;
close, extend (paid), 7-day/24-hour reminders, expiry grace period and automatic closure (scheduler);
premium plan (discounts, analytics funnel, team seats with roles, enhanced page); billing history.

**Administrator** — dashboard (registrations, verified companies, active announcements, applications,
delivery status, revenue by stream); verification decisions (activate, request correction, reject,
suspend, reinstate) with notes; announcement moderation; user suspension; fee/plan configuration;
master data with Arabic labels, job-family hierarchy and retire/restore; payments with refund marking;
full audit log.

**Platform rules** — role-based access on every API route; applicants never see other applicants;
companies never see other companies' data or applicants outside their campaigns; CVs and verification
documents are stored outside the public web root and served only through authorized endpoints;
passwords hashed (bcrypt); HttpOnly JWT cookie sessions; rate limiting on auth; security headers;
audit entries for registrations, logins, profile/CV changes, payments, publication, stage changes,
verification decisions and settings changes.

## Project layout

```
server.js                 Express app, static hosting, security middleware
src/schema.sql            Database schema (all tables described below)
src/db.js                 DB connection, master data + demo seed
src/auth.js               JWT session + role guards
src/matching.js           Structured job ↔ applicant matching (score + reasons + missing)
src/notify.js             In-app notifications, email/WhatsApp delivery queue + retry
src/scheduler.js          Expiry reminders, grace period, auto-close, delivery retries
src/routes/auth.js        Register / login / verification / data rights
src/routes/public.js      Master data, settings, job search, companies, talent spotlight
src/routes/applicant.js   Profile, CV, apply, applications, saved, follows, premium
src/routes/company.js     Verification, jobs, checkout, applicants, stages, extensions, team
src/routes/admin.js       Console: companies, jobs, users, fees, master data, payments, audit
src/routes/notifications.js
public/                   Front end (index.html, styles.css, app.js + views-*.js)
uploads/cvs               Applicant CVs (private)
uploads/company           Verification documents (private)
uploads/avatars           Public logos/avatars
data/                     SQLite database (created on first run)
```

### Database tables
`users`, `applicant_profiles`, `applicant_experience`, `applicant_qualifications`, `applicant_skills`,
`applicant_interests`, `applicant_documents`, `notification_preferences`, `company_follows`, `saved_jobs`,
`companies`, `company_users`, `company_documents`, `jobs`, `job_majors`, `job_experience_fields`,
`applications`, `application_events`, `fee_settings`, `payments`, `subscriptions`, `notifications`,
`notification_deliveries`, `master_data`, `audit_log`.

### Files stored on the server
| What | Where | Access |
|---|---|---|
| Applicant CVs (PDF, versioned) | `uploads/cvs/` | Owner + companies the applicant applied to |
| Stamped activation forms, CR licences, authorization letters | `uploads/company/` | Company + administrators |
| Company logos / applicant photos | `uploads/avatars/` | Public |
| Database | `data/rallyup.db` | Server only — back up nightly |

## Hosting on a server (Ubuntu example)

```bash
# 1. Install Node.js 20+
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs

# 2. Copy the project to /var/www/rallyup and install
cd /var/www/rallyup && npm install --omit=dev
cp .env.example .env && nano .env      # set JWT_SECRET (long random string), NODE_ENV=production, SEED_DEMO=false

# 3. Run with PM2 so it restarts on reboot
sudo npm i -g pm2 && pm2 start server.js --name rallyup && pm2 save && pm2 startup

# 4. Nginx reverse proxy + HTTPS
sudo apt install -y nginx certbot python3-certbot-nginx
```

`/etc/nginx/sites-available/rallyup`:
```nginx
server {
  server_name rallyup.kw www.rallyup.kw;
  client_max_body_size 12M;
  location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $remote_addr; proxy_set_header X-Forwarded-Proto $scheme; }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/rallyup /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d rallyup.kw -d www.rallyup.kw
```

Backups: copy `data/` and `uploads/` nightly (e.g. `rsync` or a cron `sqlite3 data/rallyup.db ".backup /backups/rallyup-$(date +%F).db"`).

### Moving to PostgreSQL / MySQL
The schema in `src/schema.sql` uses standard SQL. To migrate: replace `AUTOINCREMENT` with
`SERIAL`/`AUTO_INCREMENT`, `datetime('now')` with `NOW()`, and swap `better-sqlite3` in `src/db.js`
for `pg` or `mysql2`. The `q.get / q.all / q.run` helpers are the only DB touch-points.

## Integrations to connect before launch
The platform runs end-to-end with **demo** providers so every flow can be tested. Replace them in:

| Feature | File | Replace with |
|---|---|---|
| Card payments (activation, posting, extension, premium) | `src/routes/company.js`, `src/routes/applicant.js` (`provider:'demo'`) | MyFatoorah / KNET / Tap / Stripe checkout + webhook that calls the same `pay` logic |
| Email | `src/notify.js → sendEmail` | SMTP (nodemailer) or SendGrid/SES |
| WhatsApp | `src/notify.js → sendWhatsApp` | Meta WhatsApp Business API or Twilio (opt-in only) |
| Email/mobile OTP | `src/routes/auth.js → /verify/:channel` | SMS/email OTP provider |
| Malware scanning of uploads | `src/routes/applicant.js` (`scan_status`) | ClamAV (`clamdscan`) before setting `clean` |
| Activation form PDF | `src/routes/company.js → /verification/form` | PDF generation (pdfkit) with company details |

## Open decisions from the specification (configurable in Admin → Fees & plans)
Activation fee, posting durations & fees, featured add-on, extension fees, premium prices and discount,
grace period, CV size limit and currency are all runtime settings — no code change needed.
Master data (qualification levels, majors, job families/titles, experience fields and ranges, sectors,
locations, employment types, rejection reasons) is managed in Admin → Master data with Arabic labels.
