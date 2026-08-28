// Runs every 10 minutes: expiry reminders, grace period, automatic closure, delivery retries.
const { q, audit } = require('./db');
const { notify, retryFailed } = require('./notify');

function companyUsers(cid) { return q.all('SELECT user_id FROM company_users WHERE company_id=?', cid).map(r => r.user_id); }
const sentToday = (uid, type, jobId) => q.get("SELECT 1 FROM notifications WHERE user_id=? AND type=? AND link=? AND created_at > datetime('now','-1 day')", uid, type, `#/company/jobs/${jobId}`);

async function tick() {
  const grace = +(q.get("SELECT value FROM fee_settings WHERE key='grace_period_days'")?.value || 7);
  // Reminders 7 days / 24 hours before closing
  for (const w of [{ h: 24 * 7, label: '7 days' }, { h: 24, label: '24 hours' }]) {
    const jobs = q.all("SELECT * FROM jobs WHERE status='published' AND closes_at BETWEEN datetime('now') AND datetime('now', ?)", `+${w.h} hours`);
    for (const j of jobs) for (const u of companyUsers(j.company_id)) {
      if (!sentToday(u, 'expiry_' + w.label, j.id)) await notify(u, 'expiry_' + w.label, `${j.title} closes in ${w.label}`, 'Extend the announcement or let it close.', `#/company/jobs/${j.id}`);
    }
  }
  // Expired -> grace period
  for (const j of q.all("SELECT * FROM jobs WHERE status='published' AND closes_at < datetime('now')")) {
    q.run("UPDATE jobs SET status='expired_grace' WHERE id=?", j.id);
    audit(null, 'job_expired', 'job', j.id, null);
    for (const u of companyUsers(j.company_id)) await notify(u, 'expiry', `${j.title} has expired`, `No new applications are accepted. Close it or purchase an extension within ${grace} days, otherwise it closes automatically.`, `#/company/jobs/${j.id}`);
  }
  // Automatic closure after grace period
  for (const j of q.all("SELECT * FROM jobs WHERE status='expired_grace' AND closes_at < datetime('now', ?)", `-${grace} days`)) {
    q.run("UPDATE jobs SET status='closed', closed_at=datetime('now') WHERE id=?", j.id);
    audit(null, 'job_auto_closed', 'job', j.id, null);
    for (const u of companyUsers(j.company_id)) await notify(u, 'expiry', `${j.title} was closed automatically`, 'The grace period ended without an extension.', `#/company/jobs/${j.id}`);
  }
  await retryFailed();
}

function start() { tick().catch(console.error); setInterval(() => tick().catch(console.error), 10 * 60 * 1000); }
module.exports = { start, tick };
