const router = require('express').Router();
const { q } = require('../db');
const { applicantFacts, scoreJob } = require('../matching');

const JOB_SELECT = `SELECT j.*, c.name AS company_name, c.logo_path AS company_logo, c.verification_status,
  jt.value_en AS job_title_name, loc.value_en AS location_name, et.value_en AS employment_type_name,
  er.value_en AS experience_range_name, ql.value_en AS qualification_level_name,
  (SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS applicant_count
  FROM jobs j JOIN companies c ON c.id=j.company_id
  LEFT JOIN master_data jt ON jt.id=j.job_title_id LEFT JOIN master_data loc ON loc.id=j.location_id
  LEFT JOIN master_data et ON et.id=j.employment_type_id LEFT JOIN master_data er ON er.id=j.experience_range_id
  LEFT JOIN master_data ql ON ql.id=j.qualification_level_id`;

function jobExtras(j) {
  j.majors = q.all('SELECT m.id, m.value_en FROM job_majors jm JOIN master_data m ON m.id=jm.master_id WHERE jm.job_id=?', j.id);
  j.experience_fields = q.all('SELECT m.id, m.value_en FROM job_experience_fields jf JOIN master_data m ON m.id=jf.master_id WHERE jf.job_id=?', j.id);
  j.skills_list = (j.skills || '').split(',').map(s => s.trim()).filter(Boolean);
  j.application_questions = JSON.parse(j.application_questions || '[]');
  if (!j.salary_disclosed) { delete j.salary_min; delete j.salary_max; }
  return j;
}

router.get('/master', (_req, res) => {
  const rows = q.all('SELECT id, category, value_en, value_ar, parent_id FROM master_data WHERE is_active=1 ORDER BY category, sort_order');
  const out = {};
  rows.forEach(r => { (out[r.category] = out[r.category] || []).push(r); });
  res.json(out);
});

router.get('/settings', (_req, res) => {
  const rows = q.all('SELECT key, value FROM fee_settings');
  const s = {}; rows.forEach(r => { try { s[r.key] = JSON.parse(r.value); } catch { s[r.key] = r.value; } });
  res.json(s);
});

router.get('/stats', (_req, res) => {
  res.json({
    jobs: q.get("SELECT COUNT(*) c FROM jobs WHERE status='published'").c,
    companies: q.get("SELECT COUNT(*) c FROM companies WHERE verification_status='verified'").c,
    applicants: q.get("SELECT COUNT(*) c FROM users WHERE role='applicant'").c,
    categories: q.all(`SELECT f.value_en AS name, COUNT(j.id) AS jobs FROM master_data f
      LEFT JOIN master_data t ON t.parent_id=f.id LEFT JOIN jobs j ON j.job_title_id=t.id AND j.status='published'
      WHERE f.category='job_family' GROUP BY f.id ORDER BY f.sort_order`),
  });
});

// Job listing with filters
router.get('/jobs', (req, res) => {
  const f = req.query;
  const where = ["j.status='published'", "c.verification_status='verified'"];
  const params = [];
  if (f.q) { where.push('(j.title LIKE ? OR j.description LIKE ? OR c.name LIKE ? OR j.skills LIKE ?)'); const s = `%${f.q}%`; params.push(s, s, s, s); }
  if (f.company_id) { where.push('j.company_id=?'); params.push(f.company_id); }
  if (f.sector_id) { where.push('c.sector_id=?'); params.push(f.sector_id); }
  if (f.job_title_id) { where.push('j.job_title_id=?'); params.push(f.job_title_id); }
  if (f.job_family_id) { where.push('jt.parent_id=?'); params.push(f.job_family_id); }
  if (f.major_id) { where.push('EXISTS (SELECT 1 FROM job_majors jm WHERE jm.job_id=j.id AND jm.master_id=?)'); params.push(f.major_id); }
  if (f.experience_range_id) { where.push('j.experience_range_id=?'); params.push(f.experience_range_id); }
  if (f.qualification_level_id) { where.push('j.qualification_level_id=?'); params.push(f.qualification_level_id); }
  if (f.location_id) { where.push('j.location_id=?'); params.push(f.location_id); }
  if (f.employment_type_id) { where.push('j.employment_type_id=?'); params.push(f.employment_type_id); }
  if (f.work_mode) { where.push('j.work_mode=?'); params.push(f.work_mode); }
  if (f.salary_min) { where.push('j.salary_disclosed=1 AND j.salary_max>=?'); params.push(+f.salary_min); }
  if (f.posted_days) { where.push("j.published_at >= datetime('now', ?)"); params.push(`-${+f.posted_days} days`); }
  if (req.user?.role === 'applicant') {
    where.push("NOT EXISTS (SELECT 1 FROM company_follows cf WHERE cf.user_id=? AND cf.company_id=j.company_id AND cf.mode='mute')"); params.push(req.user.id);
  }
  let sql = `${JOB_SELECT} WHERE ${where.join(' AND ')} ORDER BY j.is_featured DESC, j.published_at DESC LIMIT 100`;
  let jobs = q.all(sql, ...params).map(jobExtras);
  if (req.user?.role === 'applicant') {
    const facts = applicantFacts(req.user.id);
    const saved = new Set(q.all('SELECT job_id FROM saved_jobs WHERE user_id=?', req.user.id).map(r => r.job_id));
    const applied = new Set(q.all('SELECT job_id FROM applications WHERE applicant_id=?', req.user.id).map(r => r.job_id));
    jobs = jobs.map(j => ({ ...j, match: scoreJob(j, facts), saved: saved.has(j.id), applied: applied.has(j.id) }));
    if (f.sort === 'match') jobs.sort((a, b) => b.match.score - a.match.score);
  }
  res.json({ jobs });
});

router.get('/jobs/:id', (req, res) => {
  const j = q.get(`${JOB_SELECT} WHERE j.id=?`, req.params.id);
  if (!j) return res.status(404).json({ error: 'Announcement not found.' });
  const isOwner = req.company && req.company.id === j.company_id;
  if (j.status !== 'published' && !isOwner && req.user?.role !== 'admin') return res.status(404).json({ error: 'This announcement is not available.' });
  jobExtras(j);
  j.company = q.get('SELECT c.id, c.name, c.description, c.website, c.logo_path, c.size, s.value_en AS sector, l.value_en AS location FROM companies c LEFT JOIN master_data s ON s.id=c.sector_id LEFT JOIN master_data l ON l.id=c.location_id WHERE c.id=?', j.company_id);
  if (req.user?.role === 'applicant') {
    j.match = scoreJob(j, applicantFacts(req.user.id));
    j.saved = !!q.get('SELECT 1 FROM saved_jobs WHERE user_id=? AND job_id=?', req.user.id, j.id);
    const a = q.get('SELECT id, stage, submitted_at FROM applications WHERE applicant_id=? AND job_id=?', req.user.id, j.id);
    j.application = a || null;
  }
  res.json({ job: j });
});

router.get('/companies', (req, res) => {
  const rows = q.all(`SELECT c.id, c.name, c.description, c.website, c.logo_path, c.size, s.value_en AS sector, l.value_en AS location,
    (SELECT COUNT(*) FROM jobs j WHERE j.company_id=c.id AND j.status='published') AS open_jobs
    FROM companies c LEFT JOIN master_data s ON s.id=c.sector_id LEFT JOIN master_data l ON l.id=c.location_id
    WHERE c.verification_status='verified' ORDER BY open_jobs DESC, c.name`);
  res.json({ companies: rows });
});
router.get('/companies/:id', (req, res) => {
  const c = q.get(`SELECT c.id, c.name, c.description, c.website, c.logo_path, c.size, c.verified_at, s.value_en AS sector, l.value_en AS location
    FROM companies c LEFT JOIN master_data s ON s.id=c.sector_id LEFT JOIN master_data l ON l.id=c.location_id WHERE c.id=? AND c.verification_status='verified'`, req.params.id);
  if (!c) return res.status(404).json({ error: 'Company not found.' });
  c.jobs = q.all(`${JOB_SELECT} WHERE j.company_id=? AND j.status='published' ORDER BY j.published_at DESC`, c.id).map(jobExtras);
  if (req.user?.role === 'applicant') c.follow = q.get('SELECT mode FROM company_follows WHERE user_id=? AND company_id=?', req.user.id, c.id)?.mode || null;
  res.json({ company: c });
});

// Public talent spotlight: only applicants who are open to work; name/headline/skills only (no CV, no contact)
router.get('/talent', (_req, res) => {
  const rows = q.all(`SELECT p.user_id AS id, p.full_name, p.headline, p.avatar_path, l.value_en AS location
    FROM applicant_profiles p LEFT JOIN master_data l ON l.id=p.location_id WHERE p.open_to_work=1 ORDER BY p.updated_at DESC LIMIT 12`);
  rows.forEach(r => { r.skills = q.all('SELECT skill FROM applicant_skills WHERE user_id=? LIMIT 5', r.id).map(s => s.skill); });
  res.json({ talent: rows });
});

module.exports = { router, JOB_SELECT, jobExtras };
