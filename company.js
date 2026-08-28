const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const { q, db, audit } = require('../db');
const { requireAuth, requireVerifiedCompany } = require('../auth');
const { notify } = require('../notify');
const { JOB_SELECT, jobExtras } = require('./public');
const { applicantFacts, scoreJob } = require('../matching');

const UP = path.join(__dirname, '..', '..', 'uploads');
const docUpload = multer({
  storage: multer.diskStorage({ destination: path.join(UP, 'company'), filename: (req, f, cb) => cb(null, `c${req.company.id}-${Date.now()}${path.extname(f.originalname).toLowerCase()}`) }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(null, /^(application\/pdf|image\/(png|jpeg))$/.test(f.mimetype)),
});
const logoUpload = multer({
  storage: multer.diskStorage({ destination: path.join(UP, 'avatars'), filename: (req, f, cb) => cb(null, `c${req.company.id}${path.extname(f.originalname).toLowerCase()}`) }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(null, /^image\/(png|jpeg|webp|svg\+xml)$/.test(f.mimetype)),
});

const setting = k => { const v = q.get('SELECT value FROM fee_settings WHERE key=?', k)?.value; try { return JSON.parse(v); } catch { return v; } };

router.use(requireAuth('company'));

// ---- Dashboard & verification ----
router.get('/dashboard', (req, res) => {
  const c = req.company;
  const docs = q.all('SELECT id, kind, file_name, uploaded_at FROM company_documents WHERE company_id=?', c.id);
  const payments = q.all('SELECT * FROM payments WHERE company_id=? ORDER BY created_at DESC', c.id);
  const jobs = q.all(`${JOB_SELECT} WHERE j.company_id=? ORDER BY j.created_at DESC`, c.id).map(jobExtras);
  const stats = {
    active: jobs.filter(j => j.status === 'published').length,
    applicants: q.get('SELECT COUNT(*) c FROM applications WHERE company_id=?', c.id).c,
    new: q.get("SELECT COUNT(*) c FROM applications WHERE company_id=? AND stage='new'", c.id).c,
    shortlisted: q.get("SELECT COUNT(*) c FROM applications WHERE company_id=? AND stage IN ('shortlisted','interview')", c.id).c,
  };
  const premium = c.premium_plan === 'premium';
  const analytics = premium ? {
    funnel: q.all('SELECT stage, COUNT(*) n FROM applications WHERE company_id=? GROUP BY stage', c.id),
    avg_review_hours: q.get("SELECT AVG((julianday(e.created_at)-julianday(a.submitted_at))*24) h FROM applications a JOIN application_events e ON e.application_id=a.id AND e.to_stage='under_review' WHERE a.company_id=?", c.id)?.h,
  } : null;
  res.json({ company: c, documents: docs, payments, jobs, stats, analytics, fees: { activation: setting('activation_fee'), durations: setting('posting_duration_options'), extensions: setting('extension_duration_options'), featured: setting('featured_addon_fee'), premium_monthly: setting('company_premium_monthly'), premium_discount_pct: setting('company_premium_discount_pct'), currency: setting('currency') } });
});

router.put('/profile', (req, res) => {
  if (req.company.member_role !== 'admin') return res.status(403).json({ error: 'Only company administrators can edit the profile.' });
  const b = req.body, allowed = ['name', 'legal_name', 'registration_no', 'sector_id', 'location_id', 'website', 'description', 'size'];
  const sets = [], vals = [];
  allowed.forEach(k => { if (k in b) { sets.push(`${k}=?`); vals.push(b[k] || null); } });
  if (sets.length) q.run(`UPDATE companies SET ${sets.join(',')} WHERE id=?`, ...vals, req.company.id);
  audit(req.user.id, 'company_update', 'company', req.company.id, { fields: Object.keys(b) }, req.ip);
  res.json({ ok: true });
});
router.post('/logo', (req, res) => {
  logoUpload.single('logo')(req, res, err => {
    if (err || !req.file) return res.status(400).json({ error: 'Choose an image under 2 MB.' });
    const rel = '/uploads/avatars/' + req.file.filename;
    q.run('UPDATE companies SET logo_path=? WHERE id=?', rel, req.company.id);
    res.json({ logo: rel });
  });
});

// Activation form (generated per company; in production render a PDF with the company details)
router.get('/verification/form', (req, res) => {
  const c = req.company;
  const text = `RALLYUP COMPANY ACTIVATION FORM\n\nCompany: ${c.name}\nLegal name: ${c.legal_name || ''}\nRegistration no.: ${c.registration_no || ''}\nRegistered email: ${req.user.email}\nForm reference: ACT-${c.id}-${new Date().getFullYear()}\n\nI confirm that the person named below is authorized to represent the company on RallyUp and that the information provided is accurate.\n\nAuthorized signatory: ____________________\nPosition: ____________________\nDate: ____________________\n\nCOMPANY STAMP:\n\n\n\nReturn this form stamped and signed through the RallyUp verification page together with a current commercial registration.`;
  res.setHeader('Content-Disposition', `attachment; filename="RallyUp-Activation-Form-${c.id}.txt"`);
  res.type('text/plain').send(text);
});

router.post('/verification/documents', (req, res) => {
  docUpload.single('file')(req, res, err => {
    if (err || !req.file) return res.status(400).json({ error: 'Upload a PDF, PNG or JPG under 10 MB.' });
    const kind = ['activation_form', 'commercial_registration', 'authorization_letter'].includes(req.body.kind) ? req.body.kind : 'activation_form';
    q.run('INSERT INTO company_documents (company_id,kind,file_name,stored_path,mime_type,size_bytes,uploaded_by) VALUES (?,?,?,?,?,?,?)', req.company.id, kind, req.file.originalname, req.file.path, req.file.mimetype, req.file.size, req.user.id);
    if (['form_sent', 'needs_correction'].includes(req.company.verification_status)) q.run("UPDATE companies SET verification_status='submitted' WHERE id=?", req.company.id);
    audit(req.user.id, 'verification_doc_upload', 'company', req.company.id, { kind }, req.ip);
    res.json({ ok: true });
  });
});

// Pay activation fee (simulated gateway) -> status 'paid' -> admin review
router.post('/verification/pay', (req, res) => {
  const c = req.company;
  if (c.activation_fee_paid) return res.status(400).json({ error: 'Activation fee already paid.' });
  const hasForm = q.get("SELECT 1 FROM company_documents WHERE company_id=? AND kind='activation_form'", c.id);
  if (!hasForm) return res.status(400).json({ error: 'Upload the stamped activation form before paying.' });
  const amount = +setting('activation_fee');
  const tx = db.transaction(() => {
    q.run("INSERT INTO payments (payer_user_id,company_id,kind,amount,status,paid_at,invoice_no,provider) VALUES (?,?,'activation',?,'paid',datetime('now'),?,'demo')", req.user.id, c.id, amount, 'INV-ACT-' + Date.now());
    q.run("UPDATE companies SET activation_fee_paid=1, verification_status='paid' WHERE id=?", c.id);
  });
  tx();
  audit(req.user.id, 'activation_paid', 'company', c.id, { amount }, req.ip);
  q.all("SELECT id FROM users WHERE role='admin'").forEach(a => notify(a.id, 'verification', `Verification request: ${c.name}`, 'Documents and activation payment received. Review in the admin console.', '#/admin/companies'));
  notify(req.user.id, 'verification', 'Verification submitted', 'Our team will review your documents within 2 business days.', '#/company/verification');
  res.json({ ok: true });
});

// ---- Jobs ----
function priceFor(days, featured, company) {
  const opt = setting('posting_duration_options').find(o => o.days === +days);
  if (!opt) return null;
  let fee = opt.fee + (featured ? +setting('featured_addon_fee') : 0);
  let discount = 0;
  if (company.premium_plan === 'premium') { discount = +(fee * +setting('company_premium_discount_pct') / 100).toFixed(3); fee -= discount; }
  return { base: opt.fee, featured: featured ? +setting('featured_addon_fee') : 0, discount, total: +fee.toFixed(3), currency: setting('currency') };
}
router.get('/jobs/quote', requireVerifiedCompany, (req, res) => {
  const p = priceFor(req.query.days, req.query.featured === '1', req.company);
  if (!p) return res.status(400).json({ error: 'Choose a valid duration.' });
  res.json(p);
});

router.post('/jobs', requireVerifiedCompany, (req, res) => {
  const b = req.body;
  if (!b.title || !b.description || !b.duration_days) return res.status(400).json({ error: 'Title, description and duration are required.' });
  const price = priceFor(b.duration_days, !!b.is_featured, req.company);
  if (!price) return res.status(400).json({ error: 'Choose a valid duration.' });
  const tx = db.transaction(() => {
    const r = q.run(`INSERT INTO jobs (company_id,created_by,title,job_title_id,vacancies,department,location_id,employment_type_id,work_mode,description,experience_range_id,qualification_level_id,degree_title,min_age,max_age,salary_min,salary_max,salary_disclosed,skills,application_questions,duration_days,fee_amount,is_featured,status)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending_payment')`,
      req.company.id, req.user.id, b.title, b.job_title_id || null, +b.vacancies || 1, b.department || null, b.location_id || null, b.employment_type_id || null, b.work_mode || 'on-site', b.description,
      b.experience_range_id || null, b.qualification_level_id || null, b.degree_title || null, b.min_age || null, b.max_age || null, b.salary_min || null, b.salary_max || null, b.salary_disclosed ? 1 : 0,
      (b.skills || []).join ? (b.skills || []).join(', ') : (b.skills || ''), JSON.stringify((b.application_questions || []).filter(Boolean)), +b.duration_days, price.total, b.is_featured ? 1 : 0);
    (b.major_ids || []).forEach(m => q.run('INSERT OR IGNORE INTO job_majors VALUES (?,?)', r.lastInsertRowid, m));
    (b.experience_field_ids || []).forEach(m => q.run('INSERT OR IGNORE INTO job_experience_fields VALUES (?,?)', r.lastInsertRowid, m));
    const p = q.run("INSERT INTO payments (payer_user_id,company_id,kind,reference_id,amount,status,provider) VALUES (?,?,'posting',?,?,'pending','demo')", req.user.id, req.company.id, r.lastInsertRowid, price.total);
    return { job_id: r.lastInsertRowid, payment_id: p.lastInsertRowid };
  });
  const out = tx();
  audit(req.user.id, 'job_create', 'job', out.job_id, { price }, req.ip);
  res.json({ ...out, price });
});

// Checkout: confirm payment -> publish (simulated gateway callback)
router.post('/jobs/:id/pay', requireVerifiedCompany, (req, res) => {
  const j = q.get("SELECT * FROM jobs WHERE id=? AND company_id=? AND status='pending_payment'", req.params.id, req.company.id);
  if (!j) return res.status(404).json({ error: 'No announcement awaiting payment.' });
  const closes = new Date(Date.now() + j.duration_days * 86400000).toISOString();
  const tx = db.transaction(() => {
    q.run("UPDATE payments SET status='paid', paid_at=datetime('now'), invoice_no=? WHERE kind='posting' AND reference_id=? AND status='pending'", 'INV-POST-' + Date.now(), j.id);
    q.run("UPDATE jobs SET status='published', published_at=datetime('now'), closes_at=? WHERE id=?", closes, j.id);
  });
  tx();
  audit(req.user.id, 'job_publish', 'job', j.id, { closes_at: closes, fee: j.fee_amount }, req.ip);
  // Notify matching applicants (respecting follow/mute and preferences)
  const job = q.get('SELECT * FROM jobs WHERE id=?', j.id);
  const applicants = q.all("SELECT id FROM users WHERE role='applicant' AND is_active=1 AND id NOT IN (SELECT user_id FROM company_follows WHERE company_id=? AND mode='mute')", req.company.id);
  let sent = 0;
  for (const a of applicants) {
    const m = scoreJob(job, applicantFacts(a.id));
    const follows = q.get("SELECT 1 FROM company_follows WHERE user_id=? AND company_id=? AND mode='follow'", a.id, req.company.id);
    if (m.score >= 50 || follows) { notify(a.id, 'job_match', `New opportunity: ${job.title} at ${req.company.name}`, m.reasons.join(' · ') || 'From a company you follow', `#/jobs/${job.id}`); sent++; }
  }
  res.json({ ok: true, closes_at: closes, notified: sent });
});

router.get('/jobs/:id', (req, res) => {
  const j = q.get(`${JOB_SELECT} WHERE j.id=? AND j.company_id=?`, req.params.id, req.company.id);
  if (!j) return res.status(404).json({ error: 'Announcement not found.' });
  res.json({ job: jobExtras(j) });
});

router.post('/jobs/:id/close', (req, res) => {
  const j = q.get("SELECT * FROM jobs WHERE id=? AND company_id=? AND status IN ('published','expired_grace')", req.params.id, req.company.id);
  if (!j) return res.status(404).json({ error: 'Announcement not found or already closed.' });
  q.run("UPDATE jobs SET status='closed', closed_at=datetime('now') WHERE id=?", j.id);
  audit(req.user.id, 'job_close', 'job', j.id, null, req.ip);
  q.all("SELECT applicant_id FROM applications WHERE job_id=? AND stage NOT IN ('accepted','rejected','withdrawn')", j.id)
    .forEach(a => notify(a.applicant_id, 'status_update', `Recruitment closed: ${j.title}`, `${req.company.name} has closed this announcement.`, '#/applications'));
  res.json({ ok: true });
});

router.post('/jobs/:id/extend', requireVerifiedCompany, (req, res) => {
  const j = q.get("SELECT * FROM jobs WHERE id=? AND company_id=? AND status IN ('published','expired_grace')", req.params.id, req.company.id);
  if (!j) return res.status(404).json({ error: 'Announcement cannot be extended.' });
  const opt = setting('extension_duration_options').find(o => o.days === +req.body.days);
  if (!opt) return res.status(400).json({ error: 'Choose a valid extension duration.' });
  let fee = opt.fee;
  if (req.company.premium_plan === 'premium') fee = +(fee * (1 - +setting('company_premium_discount_pct') / 100)).toFixed(3);
  const base = new Date(Math.max(Date.now(), new Date(j.closes_at).getTime()));
  const closes = new Date(base.getTime() + opt.days * 86400000).toISOString();
  const tx = db.transaction(() => {
    q.run("INSERT INTO payments (payer_user_id,company_id,kind,reference_id,amount,status,paid_at,invoice_no,provider) VALUES (?,?,'extension',?,?,'paid',datetime('now'),?,'demo')", req.user.id, req.company.id, j.id, fee, 'INV-EXT-' + Date.now());
    q.run("UPDATE jobs SET status='published', closes_at=? WHERE id=?", closes, j.id);
  });
  tx();
  audit(req.user.id, 'job_extend', 'job', j.id, { days: opt.days, fee, closes_at: closes }, req.ip);
  res.json({ ok: true, closes_at: closes, fee });
});

// ---- Applicants (only for this company's own announcements) ----
router.get('/jobs/:id/applicants', (req, res) => {
  const j = q.get('SELECT * FROM jobs WHERE id=? AND company_id=?', req.params.id, req.company.id);
  if (!j) return res.status(404).json({ error: 'Announcement not found.' });
  const f = req.query;
  const where = ['a.job_id=?', "a.stage<>'withdrawn'"], params = [j.id];
  if (f.stage) { where.push('a.stage=?'); params.push(f.stage); }
  let rows = q.all(`SELECT a.id, a.stage, a.submitted_at, a.updated_at, a.profile_snapshot, a.answers, a.rejection_reason, a.company_note, a.cv_document_id, a.applicant_id,
    p.full_name, p.headline, p.avatar_path, p.expected_salary, p.total_experience_months, l.value_en AS location
    FROM applications a JOIN applicant_profiles p ON p.user_id=a.applicant_id LEFT JOIN master_data l ON l.id=p.location_id WHERE ${where.join(' AND ')} ORDER BY a.submitted_at DESC`, ...params);
  rows = rows.map(r => {
    const snap = JSON.parse(r.profile_snapshot); delete r.profile_snapshot;
    const out = { ...r, snapshot: snap, answers: JSON.parse(r.answers || '[]'), match: scoreJob(j, applicantFacts(r.applicant_id)) };
    out.qualification = snap.qualifications?.[0]?.level_name; out.major = snap.qualifications?.[0]?.major_name;
    out.experience_field = snap.experience?.[0]?.field_name; out.job_title = snap.experience?.[0]?.job_title_name;
    return out;
  });
  if (f.qualification) rows = rows.filter(r => r.qualification === f.qualification);
  if (f.major) rows = rows.filter(r => r.major === f.major);
  if (f.experience_field) rows = rows.filter(r => r.experience_field === f.experience_field);
  if (f.min_months) rows = rows.filter(r => (r.total_experience_months || 0) >= +f.min_months);
  if (f.max_salary) rows = rows.filter(r => !r.expected_salary || r.expected_salary <= +f.max_salary);
  const sort = f.sort || 'submitted';
  if (sort === 'match') rows.sort((a, b) => b.match.score - a.match.score);
  else if (sort === 'experience') rows.sort((a, b) => (b.total_experience_months || 0) - (a.total_experience_months || 0));
  else if (sort === 'salary') rows.sort((a, b) => (a.expected_salary || 0) - (b.expected_salary || 0));
  res.json({ job: jobExtras(q.get(`${JOB_SELECT} WHERE j.id=?`, j.id)), applicants: rows });
});

router.get('/applications/:id/cv', (req, res) => {
  const a = q.get('SELECT a.cv_document_id, d.stored_path, d.file_name FROM applications a JOIN applicant_documents d ON d.id=a.cv_document_id WHERE a.id=? AND a.company_id=? AND a.stage<>\'withdrawn\'', req.params.id, req.company.id);
  if (!a) return res.status(404).json({ error: 'CV not available.' });
  audit(req.user.id, 'cv_view', 'application', req.params.id, null, req.ip);
  res.download(a.stored_path, a.file_name);
});

// Bulk stage update with message (acceptance / rejection / next steps)
const STAGES = ['new', 'under_review', 'shortlisted', 'interview', 'accepted', 'rejected'];
router.post('/applications/stage', (req, res) => {
  const { ids, stage, message, rejection_reason } = req.body;
  if (!Array.isArray(ids) || !ids.length || !STAGES.includes(stage)) return res.status(400).json({ error: 'Choose applicants and a valid stage.' });
  const LABEL = { under_review: 'is under review', shortlisted: 'has been shortlisted', interview: 'moved to interview stage', accepted: 'Congratulations — you have been selected', rejected: 'was not successful this time', new: 'was reset to New' };
  let updated = 0;
  const tx = db.transaction(() => {
    for (const id of ids) {
      const a = q.get("SELECT a.*, j.title FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.id=? AND a.company_id=? AND a.stage<>'withdrawn'", id, req.company.id);
      if (!a || a.stage === stage) continue;
      q.run("UPDATE applications SET stage=?, rejection_reason=?, updated_at=datetime('now') WHERE id=?", stage, stage === 'rejected' ? rejection_reason || null : null, id);
      q.run('INSERT INTO application_events (application_id,actor_id,from_stage,to_stage,message) VALUES (?,?,?,?,?)', id, req.user.id, a.stage, stage, message || null);
      audit(req.user.id, 'stage_change', 'application', id, { from: a.stage, to: stage }, req.ip);
      const title = stage === 'accepted' ? `${LABEL.accepted}: ${a.title}` : `Your application for ${a.title} ${LABEL[stage]}`;
      notify(a.applicant_id, 'status_update', title, message || `${req.company.name} updated your application status.`, '#/applications');
      updated++;
    }
  });
  tx();
  res.json({ updated });
});
router.put('/applications/:id/note', (req, res) => {
  q.run("UPDATE applications SET company_note=? WHERE id=? AND company_id=?", req.body.note || null, req.params.id, req.company.id);
  res.json({ ok: true });
});

// ---- Premium ----
router.post('/premium/subscribe', (req, res) => {
  const price = +setting('company_premium_monthly');
  const tx = db.transaction(() => {
    q.run("INSERT INTO payments (payer_user_id,company_id,kind,amount,status,paid_at,invoice_no,provider) VALUES (?,?,'company_premium',?,'paid',datetime('now'),?,'demo')", req.user.id, req.company.id, price, 'INV-CP-' + Date.now());
    q.run("INSERT INTO subscriptions (company_id,plan,billing,ends_at) VALUES (?,'company_premium','monthly',datetime('now','+1 month'))", req.company.id);
    q.run("UPDATE companies SET premium_plan='premium' WHERE id=?", req.company.id);
  });
  tx();
  audit(req.user.id, 'subscribe', 'company', req.company.id, { plan: 'company_premium' }, req.ip);
  res.json({ ok: true });
});
router.post('/premium/cancel', (req, res) => {
  q.run("UPDATE subscriptions SET status='cancelled' WHERE company_id=? AND status='active'", req.company.id);
  q.run("UPDATE companies SET premium_plan='standard' WHERE id=?", req.company.id);
  res.json({ ok: true });
});

// Team seats (premium)
router.get('/team', (req, res) => res.json({ team: q.all('SELECT cu.user_id, cu.role, cu.full_name, u.email FROM company_users cu JOIN users u ON u.id=cu.user_id WHERE cu.company_id=?', req.company.id) }));
router.post('/team', (req, res) => {
  if (req.company.premium_plan !== 'premium') return res.status(403).json({ error: 'Team seats are a premium feature.' });
  if (req.company.member_role !== 'admin') return res.status(403).json({ error: 'Only administrators can add team members.' });
  const { email, full_name, role, password } = req.body;
  if (!email || !password || password.length < 8) return res.status(400).json({ error: 'Email and a password of 8+ characters are required.' });
  if (q.get('SELECT 1 FROM users WHERE email=?', email.toLowerCase())) return res.status(409).json({ error: 'That email is already registered.' });
  const bcrypt = require('bcryptjs');
  const u = q.run("INSERT INTO users (role,email,password_hash,email_verified,privacy_accepted_at) VALUES ('company',?,?,1,datetime('now'))", email.toLowerCase(), bcrypt.hashSync(password, 10));
  q.run('INSERT INTO company_users (user_id,company_id,role,full_name) VALUES (?,?,?,?)', u.lastInsertRowid, req.company.id, role === 'admin' ? 'admin' : 'reviewer', full_name || null);
  res.json({ ok: true });
});

module.exports = router;
