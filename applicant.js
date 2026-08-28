const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { q, db, audit } = require('../db');
const { requireAuth } = require('../auth');
const { notify } = require('../notify');
const { JOB_SELECT, jobExtras } = require('./public');
const { applicantFacts, scoreJob } = require('../matching');

const UP = path.join(__dirname, '..', '..', 'uploads');
const cvMax = () => (+q.get("SELECT value FROM fee_settings WHERE key='cv_max_mb'")?.value || 5) * 1024 * 1024;
const cvUpload = multer({
  storage: multer.diskStorage({ destination: path.join(UP, 'cvs'), filename: (req, f, cb) => cb(null, `u${req.user.id}-${Date.now()}.pdf`) }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, f, cb) => cb(f.mimetype === 'application/pdf' ? null : new Error('Only PDF files are accepted.'), f.mimetype === 'application/pdf'),
});
const avatarUpload = multer({
  storage: multer.diskStorage({ destination: path.join(UP, 'avatars'), filename: (req, f, cb) => cb(null, `u${req.user.id}${path.extname(f.originalname).toLowerCase()}`) }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(null, /^image\/(png|jpeg|webp)$/.test(f.mimetype)),
});

router.use(requireAuth('applicant'));

function fullProfile(uid) {
  const p = q.get('SELECT p.*, u.email, u.mobile, u.email_verified, u.mobile_verified, u.whatsapp_consent, l.value_en AS location_name FROM applicant_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN master_data l ON l.id=p.location_id WHERE p.user_id=?', uid);
  if (!p) return null;
  p.experience = q.all('SELECT e.*, t.value_en AS job_title_name, f.value_en AS field_name FROM applicant_experience e LEFT JOIN master_data t ON t.id=e.job_title_id LEFT JOIN master_data f ON f.id=e.experience_field_id WHERE e.user_id=? ORDER BY e.start_date DESC', uid);
  p.qualifications = q.all('SELECT qq.*, lv.value_en AS level_name, m.value_en AS major_name FROM applicant_qualifications qq LEFT JOIN master_data lv ON lv.id=qq.level_id LEFT JOIN master_data m ON m.id=qq.major_id WHERE qq.user_id=? ORDER BY graduation_year DESC', uid);
  p.skills = q.all('SELECT skill FROM applicant_skills WHERE user_id=?', uid).map(r => r.skill);
  p.interests = q.all('SELECT i.kind, i.master_id, i.company_id, m.value_en AS name, c.name AS company_name FROM applicant_interests i LEFT JOIN master_data m ON m.id=i.master_id LEFT JOIN companies c ON c.id=i.company_id WHERE i.user_id=?', uid);
  p.documents = q.all('SELECT id, kind, file_name, size_bytes, version, is_primary, scan_status, uploaded_at FROM applicant_documents WHERE user_id=? ORDER BY uploaded_at DESC', uid);
  p.prefs = q.get('SELECT * FROM notification_preferences WHERE user_id=?', uid);
  p.follows = q.all('SELECT cf.company_id, cf.mode, c.name FROM company_follows cf JOIN companies c ON c.id=cf.company_id WHERE cf.user_id=?', uid);
  p.premium = !!q.get("SELECT 1 FROM subscriptions WHERE user_id=? AND status='active'", uid);
  // Completeness check
  const gaps = [];
  if (!p.experience.length) gaps.push('Add at least one experience entry');
  if (!p.qualifications.length) gaps.push('Add your qualification');
  if (!p.expected_salary) gaps.push('Set your expected salary');
  if (!p.location_id) gaps.push('Set your work location');
  if (!p.documents.some(d => d.kind === 'cv' && d.is_primary)) gaps.push('Upload a primary PDF CV');
  if (!p.interests.length) gaps.push('Choose your career interests');
  if (!p.email_verified) gaps.push('Verify your email');
  p.gaps = gaps;
  p.completeness = Math.round(100 * (7 - gaps.length) / 7);
  return p;
}

router.get('/profile', (req, res) => res.json({ profile: fullProfile(req.user.id) }));

router.put('/profile', (req, res) => {
  const b = req.body;
  const allowed = ['full_name', 'headline', 'bio', 'date_of_birth', 'location_id', 'work_authorization', 'expected_salary', 'current_salary', 'referral_source', 'referrer_name', 'open_to_work'];
  const sets = [], vals = [];
  allowed.forEach(k => { if (k in b) { sets.push(`${k}=?`); vals.push(b[k] === '' ? null : b[k]); } });
  if (sets.length) q.run(`UPDATE applicant_profiles SET ${sets.join(',')}, updated_at=datetime('now') WHERE user_id=?`, ...vals, req.user.id);
  if ('mobile' in b) q.run("UPDATE users SET mobile=?, mobile_verified=CASE WHEN mobile=? THEN mobile_verified ELSE 0 END WHERE id=?", b.mobile, b.mobile, req.user.id);
  if ('whatsapp_consent' in b) q.run('UPDATE users SET whatsapp_consent=? WHERE id=?', b.whatsapp_consent ? 1 : 0, req.user.id);
  if (Array.isArray(b.skills)) {
    q.run('DELETE FROM applicant_skills WHERE user_id=?', req.user.id);
    b.skills.map(s => String(s).trim()).filter(Boolean).slice(0, 30).forEach(s => q.run('INSERT OR IGNORE INTO applicant_skills VALUES (?,?)', req.user.id, s));
  }
  if (Array.isArray(b.interests)) {
    q.run('DELETE FROM applicant_interests WHERE user_id=?', req.user.id);
    b.interests.forEach(i => q.run('INSERT OR IGNORE INTO applicant_interests (user_id,kind,master_id,company_id) VALUES (?,?,?,?)', req.user.id, i.kind, i.master_id || null, i.company_id || null));
  }
  audit(req.user.id, 'profile_update', 'applicant_profile', req.user.id, { fields: Object.keys(b) }, req.ip);
  res.json({ profile: fullProfile(req.user.id) });
});

function recalcExperience(uid) {
  const rows = q.all('SELECT start_date, end_date FROM applicant_experience WHERE user_id=?', uid);
  let months = 0;
  rows.forEach(r => { const s = new Date(r.start_date), e = r.end_date ? new Date(r.end_date) : new Date(); months += Math.max(0, (e - s) / (30.44 * 86400000)); });
  q.run('UPDATE applicant_profiles SET total_experience_months=? WHERE user_id=?', Math.round(months), uid);
}

router.post('/experience', (req, res) => {
  const { employer, job_title_id, experience_field_id, start_date, end_date, description } = req.body;
  if (!employer || !start_date) return res.status(400).json({ error: 'Employer and start date are required.' });
  q.run('INSERT INTO applicant_experience (user_id,employer,job_title_id,experience_field_id,start_date,end_date,description) VALUES (?,?,?,?,?,?,?)', req.user.id, employer, job_title_id || null, experience_field_id || null, start_date, end_date || null, description || null);
  recalcExperience(req.user.id);
  res.json({ profile: fullProfile(req.user.id) });
});
router.delete('/experience/:id', (req, res) => {
  q.run('DELETE FROM applicant_experience WHERE id=? AND user_id=?', req.params.id, req.user.id);
  recalcExperience(req.user.id);
  res.json({ profile: fullProfile(req.user.id) });
});
router.post('/qualifications', (req, res) => {
  const { level_id, degree_title, major_id, institution, graduation_year } = req.body;
  if (!level_id) return res.status(400).json({ error: 'Qualification level is required.' });
  q.run('INSERT INTO applicant_qualifications (user_id,level_id,degree_title,major_id,institution,graduation_year) VALUES (?,?,?,?,?,?)', req.user.id, level_id, degree_title || null, major_id || null, institution || null, graduation_year || null);
  res.json({ profile: fullProfile(req.user.id) });
});
router.delete('/qualifications/:id', (req, res) => {
  q.run('DELETE FROM applicant_qualifications WHERE id=? AND user_id=?', req.params.id, req.user.id);
  res.json({ profile: fullProfile(req.user.id) });
});

// CV upload (PDF only, size limit from settings, versioned, becomes primary)
router.post('/cv', (req, res) => {
  cvUpload.single('cv')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'Choose a PDF file.' });
    if (req.file.size > cvMax()) { fs.unlinkSync(req.file.path); return res.status(400).json({ error: `CV must be under ${cvMax() / 1048576} MB.` }); }
    const prev = q.get("SELECT MAX(version) v FROM applicant_documents WHERE user_id=? AND kind='cv'", req.user.id).v || 0;
    const premium = !!q.get("SELECT 1 FROM subscriptions WHERE user_id=? AND status='active'", req.user.id);
    const tx = db.transaction(() => {
      q.run("UPDATE applicant_documents SET is_primary=0 WHERE user_id=? AND kind='cv'", req.user.id);
      // Free plan keeps only the latest CV (history retained in DB for applications already submitted)
      const r = q.run("INSERT INTO applicant_documents (user_id,kind,file_name,stored_path,mime_type,size_bytes,version,is_primary,scan_status) VALUES (?,'cv',?,?,?,?,?,1,'clean')",
        req.user.id, req.file.originalname, req.file.path, req.file.mimetype, req.file.size, prev + 1);
      if (!premium) {
        const old = q.all("SELECT id, stored_path FROM applicant_documents WHERE user_id=? AND kind='cv' AND is_primary=0 AND id NOT IN (SELECT cv_document_id FROM applications WHERE cv_document_id IS NOT NULL)", req.user.id);
        old.forEach(o => { try { fs.unlinkSync(o.stored_path); } catch {} q.run('DELETE FROM applicant_documents WHERE id=?', o.id); });
      }
      return r.lastInsertRowid;
    });
    const id = tx();
    audit(req.user.id, 'cv_upload', 'applicant_document', id, { version: prev + 1 }, req.ip);
    res.json({ profile: fullProfile(req.user.id) });
  });
});
router.get('/cv/:id', (req, res) => {
  const d = q.get('SELECT * FROM applicant_documents WHERE id=? AND user_id=?', req.params.id, req.user.id);
  if (!d) return res.status(404).json({ error: 'Not found.' });
  res.download(d.stored_path, d.file_name);
});
router.post('/avatar', (req, res) => {
  avatarUpload.single('avatar')(req, res, err => {
    if (err || !req.file) return res.status(400).json({ error: 'Choose a PNG, JPG or WebP image under 2 MB.' });
    const rel = '/uploads/avatars/' + req.file.filename;
    q.run('UPDATE applicant_profiles SET avatar_path=? WHERE user_id=?', rel, req.user.id);
    res.json({ avatar: rel });
  });
});

router.put('/preferences', (req, res) => {
  const { email_enabled, whatsapp_enabled, inapp_enabled, frequency } = req.body;
  q.run('INSERT INTO notification_preferences (user_id,email_enabled,whatsapp_enabled,inapp_enabled,frequency) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET email_enabled=excluded.email_enabled, whatsapp_enabled=excluded.whatsapp_enabled, inapp_enabled=excluded.inapp_enabled, frequency=excluded.frequency',
    req.user.id, email_enabled ? 1 : 0, whatsapp_enabled ? 1 : 0, inapp_enabled ? 1 : 0, frequency || 'instant');
  res.json({ ok: true });
});

// Save / follow / mute
router.post('/jobs/:id/save', (req, res) => {
  const ex = q.get('SELECT 1 FROM saved_jobs WHERE user_id=? AND job_id=?', req.user.id, req.params.id);
  if (ex) q.run('DELETE FROM saved_jobs WHERE user_id=? AND job_id=?', req.user.id, req.params.id);
  else q.run('INSERT INTO saved_jobs (user_id,job_id) VALUES (?,?)', req.user.id, req.params.id);
  res.json({ saved: !ex });
});
router.get('/saved', (req, res) => {
  const jobs = q.all(`${JOB_SELECT} JOIN saved_jobs s ON s.job_id=j.id WHERE s.user_id=? ORDER BY s.saved_at DESC`, req.user.id).map(jobExtras);
  res.json({ jobs });
});
router.post('/companies/:id/follow', (req, res) => {
  const mode = req.body.mode; // follow | mute | null
  q.run('DELETE FROM company_follows WHERE user_id=? AND company_id=?', req.user.id, req.params.id);
  if (mode === 'follow' || mode === 'mute') q.run('INSERT INTO company_follows VALUES (?,?,?)', req.user.id, req.params.id, mode);
  res.json({ mode: mode || null });
});

// Recommended jobs
router.get('/recommended', (req, res) => {
  const facts = applicantFacts(req.user.id);
  const applied = new Set(q.all('SELECT job_id FROM applications WHERE applicant_id=?', req.user.id).map(r => r.job_id));
  const jobs = q.all(`${JOB_SELECT} WHERE j.status='published' AND NOT EXISTS (SELECT 1 FROM company_follows cf WHERE cf.user_id=? AND cf.company_id=j.company_id AND cf.mode='mute')`, req.user.id)
    .map(jobExtras).map(j => ({ ...j, match: scoreJob(j, facts), applied: applied.has(j.id) }))
    .filter(j => j.match.score >= 30).sort((a, b) => b.match.score - a.match.score).slice(0, 10);
  res.json({ jobs });
});

// Apply
router.post('/jobs/:id/apply', (req, res) => {
  const job = q.get("SELECT j.*, c.name AS company_name FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=? AND j.status='published'", req.params.id);
  if (!job) return res.status(404).json({ error: 'This announcement is not accepting applications.' });
  if (new Date(job.closes_at) < new Date()) return res.status(400).json({ error: 'This announcement has closed.' });
  if (q.get('SELECT 1 FROM applications WHERE job_id=? AND applicant_id=?', job.id, req.user.id)) return res.status(409).json({ error: 'You have already applied to this announcement.' });
  if (!req.body.privacy_accepted) return res.status(400).json({ error: 'Please accept the privacy notice to submit.' });
  const p = fullProfile(req.user.id);
  const cv = p.documents.find(d => d.kind === 'cv' && d.is_primary);
  if (!cv) return res.status(400).json({ error: 'Upload a PDF CV before applying.' });
  const hardGaps = p.gaps.filter(g => !/Verify|referral/i.test(g));
  if (hardGaps.length && !req.body.acknowledge_gaps) return res.status(400).json({ error: 'Your profile has gaps.', gaps: hardGaps, needs_acknowledgement: true });
  const questions = JSON.parse(job.application_questions || '[]');
  const answers = (req.body.answers || []).slice(0, questions.length);
  const snapshot = { full_name: p.full_name, headline: p.headline, email: p.email, mobile: p.mobile, location: p.location_name, expected_salary: p.expected_salary,
    total_experience_months: p.total_experience_months, experience: p.experience, qualifications: p.qualifications, skills: p.skills, cv_version: cv.version };
  const r = q.run("INSERT INTO applications (job_id,company_id,applicant_id,cv_document_id,profile_snapshot,answers,stage,privacy_accepted_at) VALUES (?,?,?,?,?,?,'new',datetime('now'))",
    job.id, job.company_id, req.user.id, cv.id, JSON.stringify(snapshot), JSON.stringify(questions.map((qn, i) => ({ question: qn, answer: answers[i] || '' }))));
  q.run("INSERT INTO application_events (application_id,actor_id,to_stage,message) VALUES (?,?,'new','Application submitted')", r.lastInsertRowid, req.user.id);
  audit(req.user.id, 'apply', 'application', r.lastInsertRowid, { job_id: job.id, cv_version: cv.version }, req.ip);
  notify(req.user.id, 'application_confirmed', `Application sent to ${job.company_name}`, `Your application for ${job.title} was submitted. You can track its status under My applications.`, '#/applications');
  const owners = q.all('SELECT user_id FROM company_users WHERE company_id=?', job.company_id);
  owners.forEach(o => notify(o.user_id, 'system', `New applicant for ${job.title}`, `${p.full_name} applied to your announcement.`, `#/company/jobs/${job.id}/applicants`));
  res.json({ application_id: r.lastInsertRowid });
});

router.get('/applications', (req, res) => {
  const rows = q.all(`SELECT a.id, a.stage, a.submitted_at, a.updated_at, a.rejection_reason, j.id AS job_id, j.title, j.closes_at, j.status AS job_status, c.name AS company_name, c.logo_path AS company_logo
    FROM applications a JOIN jobs j ON j.id=a.job_id JOIN companies c ON c.id=a.company_id WHERE a.applicant_id=? ORDER BY a.submitted_at DESC`, req.user.id);
  rows.forEach(r => { r.timeline = q.all('SELECT to_stage, message, created_at FROM application_events WHERE application_id=? ORDER BY created_at', r.id); });
  res.json({ applications: rows });
});
router.post('/applications/:id/withdraw', (req, res) => {
  const a = q.get("SELECT a.*, j.closes_at FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.id=? AND a.applicant_id=?", req.params.id, req.user.id);
  if (!a) return res.status(404).json({ error: 'Application not found.' });
  if (['accepted', 'rejected', 'withdrawn'].includes(a.stage)) return res.status(400).json({ error: 'This application can no longer be withdrawn.' });
  q.run("UPDATE applications SET stage='withdrawn', updated_at=datetime('now') WHERE id=?", a.id);
  q.run("INSERT INTO application_events (application_id,actor_id,from_stage,to_stage,message) VALUES (?,?,?,'withdrawn','Withdrawn by applicant')", a.id, req.user.id, a.stage);
  audit(req.user.id, 'withdraw', 'application', a.id, null, req.ip);
  res.json({ ok: true });
});

// Notifications (shared handler style, scoped here for applicants; company/admin use /api/notifications)
// Premium subscription (simulated payment)
router.post('/premium/subscribe', (req, res) => {
  const price = +q.get("SELECT value FROM fee_settings WHERE key='applicant_premium_monthly'").value;
  const tx = db.transaction(() => {
    const p = q.run("INSERT INTO payments (payer_user_id,kind,amount,status,paid_at,invoice_no,provider) VALUES (?,'applicant_premium',?,'paid',datetime('now'),?,'demo')", req.user.id, price, 'INV-AP-' + Date.now());
    q.run("UPDATE subscriptions SET status='cancelled' WHERE user_id=? AND status='active'", req.user.id);
    q.run("INSERT INTO subscriptions (user_id,plan,billing,ends_at) VALUES (?,'applicant_premium','monthly',datetime('now','+1 month'))", req.user.id);
    return p.lastInsertRowid;
  });
  const pid = tx();
  audit(req.user.id, 'subscribe', 'subscription', pid, { plan: 'applicant_premium' }, req.ip);
  res.json({ ok: true, premium: true });
});
router.post('/premium/cancel', (req, res) => {
  q.run("UPDATE subscriptions SET status='cancelled' WHERE user_id=? AND status='active'", req.user.id);
  res.json({ ok: true, premium: false });
});

// Premium: match explanation for a job (basic version returned for everyone; premium gets missing criteria)
router.get('/jobs/:id/match', (req, res) => {
  const j = q.get('SELECT * FROM jobs WHERE id=?', req.params.id);
  if (!j) return res.status(404).json({ error: 'Not found.' });
  const m = scoreJob(j, applicantFacts(req.user.id));
  const premium = !!q.get("SELECT 1 FROM subscriptions WHERE user_id=? AND status='active'", req.user.id);
  res.json({ score: m.score, reasons: m.reasons, missing: premium ? m.missing : undefined, premium });
});

module.exports = router;
