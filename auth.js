const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { q, db, audit } = require('../db');
const { sign, requireAuth } = require('../auth');
const { notify } = require('../notify');

const COOKIE = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 86400000 };

function publicUser(u, req) {
  const out = { id: u.id, role: u.role, email: u.email, mobile: u.mobile, email_verified: !!u.email_verified, mobile_verified: !!u.mobile_verified };
  if (u.role === 'applicant') {
    const p = q.get('SELECT full_name, headline, avatar_path FROM applicant_profiles WHERE user_id=?', u.id);
    out.name = p?.full_name; out.headline = p?.headline; out.avatar = p?.avatar_path;
    out.premium = !!q.get("SELECT 1 FROM subscriptions WHERE user_id=? AND status='active'", u.id);
  } else if (u.role === 'company') {
    const c = q.get('SELECT c.id, c.name, c.verification_status, c.premium_plan, c.logo_path, cu.full_name FROM company_users cu JOIN companies c ON c.id=cu.company_id WHERE cu.user_id=?', u.id);
    out.name = c?.full_name || c?.name; out.company = c;
  } else out.name = 'Administrator';
  out.unread = q.get('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0', u.id).c;
  return out;
}

// Applicant registration
router.post('/register/applicant', (req, res) => {
  const { full_name, email, mobile, password, privacy_accepted, whatsapp_consent } = req.body;
  if (!full_name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required.' });
  if (!privacy_accepted) return res.status(400).json({ error: 'You must accept the privacy policy.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (q.get('SELECT 1 FROM users WHERE email=?', email.toLowerCase())) return res.status(409).json({ error: 'An account with this email already exists.' });
  const tx = db.transaction(() => {
    const r = q.run("INSERT INTO users (role,email,mobile,password_hash,privacy_accepted_at,whatsapp_consent) VALUES ('applicant',?,?,?,datetime('now'),?)",
      email.toLowerCase(), mobile || null, bcrypt.hashSync(password, 10), whatsapp_consent ? 1 : 0);
    q.run('INSERT INTO applicant_profiles (user_id, full_name) VALUES (?,?)', r.lastInsertRowid, full_name);
    q.run('INSERT INTO notification_preferences (user_id, whatsapp_enabled) VALUES (?,?)', r.lastInsertRowid, whatsapp_consent ? 1 : 0);
    return r.lastInsertRowid;
  });
  const id = tx();
  const u = q.get('SELECT * FROM users WHERE id=?', id);
  audit(id, 'register', 'user', id, { role: 'applicant' }, req.ip);
  notify(id, 'system', 'Welcome to RallyUp', 'Complete your profile and upload a PDF CV so you can apply to opportunities.', '#/profile');
  res.cookie('token', sign(u), COOKIE).json({ user: publicUser(u, req) });
});

// Company registration
router.post('/register/company', (req, res) => {
  const { company_name, legal_name, registration_no, sector_id, location_id, website, contact_name, email, mobile, password, privacy_accepted } = req.body;
  if (!company_name || !email || !password || !contact_name) return res.status(400).json({ error: 'Company name, contact name, email and password are required.' });
  if (!privacy_accepted) return res.status(400).json({ error: 'You must accept the terms and privacy policy.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  const domain = email.split('@')[1] || '';
  if (/gmail|yahoo|hotmail|outlook|icloud/i.test(domain)) return res.status(400).json({ error: 'Please use an official business email address.' });
  if (q.get('SELECT 1 FROM users WHERE email=?', email.toLowerCase())) return res.status(409).json({ error: 'An account with this email already exists.' });
  const tx = db.transaction(() => {
    const c = q.run("INSERT INTO companies (name,legal_name,registration_no,sector_id,location_id,website,verification_status) VALUES (?,?,?,?,?,?,'form_sent')",
      company_name, legal_name || company_name, registration_no || null, sector_id || null, location_id || null, website || null);
    const u = q.run("INSERT INTO users (role,email,mobile,password_hash,privacy_accepted_at) VALUES ('company',?,?,?,datetime('now'))", email.toLowerCase(), mobile || null, bcrypt.hashSync(password, 10));
    q.run("INSERT INTO company_users (user_id,company_id,role,full_name) VALUES (?,?,'admin',?)", u.lastInsertRowid, c.lastInsertRowid, contact_name);
    q.run('INSERT INTO notification_preferences (user_id) VALUES (?)', u.lastInsertRowid);
    return u.lastInsertRowid;
  });
  const id = tx();
  const u = q.get('SELECT * FROM users WHERE id=?', id);
  audit(id, 'register', 'user', id, { role: 'company' }, req.ip);
  // Step 2 of verification: activation form sent to registered email
  notify(id, 'verification', 'Your activation form is ready', 'Download the activation form, stamp it with the company stamp and upload it with your commercial registration. Then pay the activation fee to submit for review.', '#/company/verification');
  res.cookie('token', sign(u), COOKIE).json({ user: publicUser(u, req) });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  const u = q.get('SELECT * FROM users WHERE email=?', (email || '').toLowerCase());
  if (!u || !bcrypt.compareSync(password || '', u.password_hash)) return res.status(401).json({ error: 'Email or password is incorrect.' });
  if (!u.is_active) return res.status(403).json({ error: 'This account is suspended. Contact support.' });
  audit(u.id, 'login', 'user', u.id, null, req.ip);
  res.cookie('token', sign(u), COOKIE).json({ user: publicUser(u, req) });
});

router.post('/logout', (req, res) => { res.clearCookie('token'); res.json({ ok: true }); });

router.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: publicUser(q.get('SELECT * FROM users WHERE id=?', req.user.id), req) });
});

// Simulated verification (replace with OTP email/SMS provider)
router.post('/verify/:channel', requireAuth(), (req, res) => {
  const col = req.params.channel === 'mobile' ? 'mobile_verified' : 'email_verified';
  q.run(`UPDATE users SET ${col}=1 WHERE id=?`, req.user.id);
  audit(req.user.id, 'verify_' + req.params.channel, 'user', req.user.id, null, req.ip);
  res.json({ ok: true });
});

router.post('/password', requireAuth(), (req, res) => {
  const { current, next } = req.body;
  const u = q.get('SELECT password_hash FROM users WHERE id=?', req.user.id);
  if (!bcrypt.compareSync(current || '', u.password_hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  if (!next || next.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  q.run("UPDATE users SET password_hash=?, updated_at=datetime('now') WHERE id=?", bcrypt.hashSync(next, 10), req.user.id);
  res.json({ ok: true });
});

// Data rights: export and delete own account
router.get('/export', requireAuth(), (req, res) => {
  const id = req.user.id;
  const data = {
    user: q.get('SELECT id, role, email, mobile, created_at FROM users WHERE id=?', id),
    profile: q.get('SELECT * FROM applicant_profiles WHERE user_id=?', id),
    experience: q.all('SELECT * FROM applicant_experience WHERE user_id=?', id),
    qualifications: q.all('SELECT * FROM applicant_qualifications WHERE user_id=?', id),
    applications: q.all('SELECT id, job_id, stage, submitted_at FROM applications WHERE applicant_id=?', id),
    notifications: q.all('SELECT type, title, created_at FROM notifications WHERE user_id=?', id),
  };
  res.setHeader('Content-Disposition', 'attachment; filename="rallyup-my-data.json"');
  res.json(data);
});
router.delete('/account', requireAuth('applicant'), (req, res) => {
  audit(req.user.id, 'delete_account', 'user', req.user.id, null, req.ip);
  q.run('DELETE FROM users WHERE id=?', req.user.id);
  res.clearCookie('token').json({ ok: true });
});

module.exports = router;
