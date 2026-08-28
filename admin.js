const router = require('express').Router();
const { q, db, audit } = require('../db');
const { requireAuth } = require('../auth');
const { notify } = require('../notify');

router.use(requireAuth('admin'));

router.get('/dashboard', (_req, res) => {
  res.json({
    applicants: q.get("SELECT COUNT(*) c FROM users WHERE role='applicant'").c,
    companies: q.get('SELECT COUNT(*) c FROM companies').c,
    verified: q.get("SELECT COUNT(*) c FROM companies WHERE verification_status='verified'").c,
    pending_verification: q.get("SELECT COUNT(*) c FROM companies WHERE verification_status IN ('paid','submitted')").c,
    active_jobs: q.get("SELECT COUNT(*) c FROM jobs WHERE status='published'").c,
    applications: q.get('SELECT COUNT(*) c FROM applications').c,
    revenue: q.get("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE status='paid'").s,
    revenue_by_kind: q.all("SELECT kind, COALESCE(SUM(amount),0) s, COUNT(*) n FROM payments WHERE status='paid' GROUP BY kind"),
    deliveries: q.all('SELECT channel, status, COUNT(*) n FROM notification_deliveries GROUP BY channel, status'),
    recent_audit: q.all('SELECT a.*, u.email FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 25'),
  });
});

router.get('/companies', (req, res) => {
  const where = req.query.status ? 'WHERE c.verification_status=?' : '';
  const rows = q.all(`SELECT c.*, s.value_en AS sector, u.email AS contact_email, cu.full_name AS contact_name,
    (SELECT COUNT(*) FROM jobs j WHERE j.company_id=c.id) AS jobs
    FROM companies c LEFT JOIN master_data s ON s.id=c.sector_id LEFT JOIN company_users cu ON cu.company_id=c.id AND cu.role='admin' LEFT JOIN users u ON u.id=cu.user_id ${where} GROUP BY c.id ORDER BY c.created_at DESC`, ...(req.query.status ? [req.query.status] : []));
  rows.forEach(r => { r.documents = q.all('SELECT id, kind, file_name, uploaded_at FROM company_documents WHERE company_id=?', r.id); r.payments = q.all('SELECT kind, amount, status, invoice_no, paid_at FROM payments WHERE company_id=?', r.id); });
  res.json({ companies: rows });
});
router.get('/companies/:id/documents/:docId', (req, res) => {
  const d = q.get('SELECT * FROM company_documents WHERE id=? AND company_id=?', req.params.docId, req.params.id);
  if (!d) return res.status(404).json({ error: 'Not found.' });
  res.download(d.stored_path, d.file_name);
});
router.post('/companies/:id/decision', (req, res) => {
  const { decision, note } = req.body; // verified | rejected | needs_correction | suspended | reinstate
  const c = q.get('SELECT * FROM companies WHERE id=?', req.params.id);
  if (!c) return res.status(404).json({ error: 'Company not found.' });
  const map = { verified: 'verified', rejected: 'rejected', needs_correction: 'needs_correction', suspended: 'suspended', reinstate: 'verified' };
  if (!map[decision]) return res.status(400).json({ error: 'Invalid decision.' });
  q.run("UPDATE companies SET verification_status=?, verification_note=?, verified_at=CASE WHEN ?='verified' THEN datetime('now') ELSE verified_at END WHERE id=?", map[decision], note || null, map[decision], c.id);
  if (decision === 'suspended') q.run("UPDATE jobs SET status='closed', closed_at=datetime('now') WHERE company_id=? AND status='published'", c.id);
  audit(req.user.id, 'verification_decision', 'company', c.id, { decision, note }, req.ip);
  const MSG = { verified: ['Your company is verified', 'You can now publish recruitment announcements.'], rejected: ['Verification rejected', note || 'Please contact support.'], needs_correction: ['Correction needed', note || 'Please review your documents and resubmit.'], suspended: ['Account suspended', note || 'Contact support.'], reinstate: ['Account reinstated', 'Your company account is active again.'] };
  q.all('SELECT user_id FROM company_users WHERE company_id=?', c.id).forEach(u => notify(u.user_id, 'verification', MSG[decision][0], MSG[decision][1], '#/company'));
  res.json({ ok: true });
});

router.get('/jobs', (_req, res) => {
  res.json({ jobs: q.all(`SELECT j.id, j.title, j.status, j.fee_amount, j.is_featured, j.published_at, j.closes_at, c.name AS company_name,
    (SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS applicants FROM jobs j JOIN companies c ON c.id=j.company_id ORDER BY j.created_at DESC LIMIT 200`) });
});
router.post('/jobs/:id/moderate', (req, res) => {
  const action = req.body.action; // reject | close
  const j = q.get('SELECT * FROM jobs WHERE id=?', req.params.id);
  if (!j) return res.status(404).json({ error: 'Not found.' });
  q.run("UPDATE jobs SET status=?, closed_at=datetime('now') WHERE id=?", action === 'reject' ? 'rejected' : 'closed', j.id);
  audit(req.user.id, 'job_moderate', 'job', j.id, { action, note: req.body.note }, req.ip);
  q.all('SELECT user_id FROM company_users WHERE company_id=?', j.company_id).forEach(u => notify(u.user_id, 'system', `Announcement ${action === 'reject' ? 'rejected' : 'closed'} by RallyUp: ${j.title}`, req.body.note || '', '#/company'));
  res.json({ ok: true });
});

router.get('/users', (req, res) => {
  res.json({ users: q.all(`SELECT u.id, u.role, u.email, u.mobile, u.is_active, u.created_at, p.full_name FROM users u LEFT JOIN applicant_profiles p ON p.user_id=u.id ORDER BY u.created_at DESC LIMIT 300`) });
});
router.post('/users/:id/toggle', (req, res) => {
  q.run('UPDATE users SET is_active=1-is_active WHERE id=? AND role<>\'admin\'', req.params.id);
  audit(req.user.id, 'user_toggle', 'user', req.params.id, null, req.ip);
  res.json({ ok: true });
});

// Fee settings
router.get('/settings', (_req, res) => res.json({ settings: q.all('SELECT * FROM fee_settings ORDER BY key') }));
router.put('/settings', (req, res) => {
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(req.body || {})) q.run('UPDATE fee_settings SET value=? WHERE key=?', typeof v === 'string' ? v : JSON.stringify(v), k);
  });
  tx();
  audit(req.user.id, 'settings_update', 'fee_settings', null, req.body, req.ip);
  res.json({ ok: true });
});

// Master data
router.get('/master', (_req, res) => res.json({ rows: q.all('SELECT * FROM master_data ORDER BY category, sort_order') }));
router.post('/master', (req, res) => {
  const { category, value_en, value_ar, parent_id } = req.body;
  if (!category || !value_en) return res.status(400).json({ error: 'Category and English value are required.' });
  const r = q.run('INSERT OR IGNORE INTO master_data (category,value_en,value_ar,parent_id,sort_order) VALUES (?,?,?,?,(SELECT COALESCE(MAX(sort_order),0)+1 FROM master_data WHERE category=?))', category, value_en, value_ar || null, parent_id || null, category);
  audit(req.user.id, 'master_add', 'master_data', r.lastInsertRowid, req.body, req.ip);
  res.json({ ok: true });
});
router.put('/master/:id', (req, res) => {
  const { value_en, value_ar, is_active } = req.body;
  q.run('UPDATE master_data SET value_en=COALESCE(?,value_en), value_ar=COALESCE(?,value_ar), is_active=COALESCE(?,is_active) WHERE id=?', value_en ?? null, value_ar ?? null, is_active == null ? null : (is_active ? 1 : 0), req.params.id);
  res.json({ ok: true });
});

router.get('/payments', (_req, res) => res.json({ payments: q.all('SELECT p.*, u.email, c.name AS company_name FROM payments p JOIN users u ON u.id=p.payer_user_id LEFT JOIN companies c ON c.id=p.company_id ORDER BY p.created_at DESC LIMIT 300') }));
router.post('/payments/:id/refund', (req, res) => {
  q.run("UPDATE payments SET status='refunded' WHERE id=? AND status='paid'", req.params.id);
  audit(req.user.id, 'refund', 'payment', req.params.id, { note: req.body.note }, req.ip);
  res.json({ ok: true });
});
router.get('/audit', (_req, res) => res.json({ audit: q.all('SELECT a.*, u.email FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 500') }));

module.exports = router;
