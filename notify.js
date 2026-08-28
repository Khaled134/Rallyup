// Notification service: writes in-app notifications and queues email/WhatsApp deliveries.
// Replace sendEmail / sendWhatsApp with real providers (SMTP, Twilio/Meta WhatsApp Business API).
const { q } = require('./db');

async function sendEmail(to, subject, body) {
  if (process.env.SMTP_HOST) {
    // Example integration point (install nodemailer to enable):
    // const nodemailer = require('nodemailer'); ...
  }
  console.log(`[email] to=${to} subject="${subject}"`);
  return true;
}
async function sendWhatsApp(to, body) {
  console.log(`[whatsapp] to=${to} body="${body.slice(0, 60)}..."`);
  return true;
}

async function notify(userId, type, title, body, link) {
  const r = q.run('INSERT INTO notifications (user_id,type,title,body,link) VALUES (?,?,?,?,?)', userId, type, title, body || null, link || null);
  const nid = r.lastInsertRowid;
  const user = q.get('SELECT email, mobile, whatsapp_consent FROM users WHERE id=?', userId);
  const prefs = q.get('SELECT * FROM notification_preferences WHERE user_id=?', userId) || { email_enabled: 1, whatsapp_enabled: 0, inapp_enabled: 1 };
  const channels = [];
  if (prefs.inapp_enabled) channels.push('inapp');
  if (prefs.email_enabled && user?.email) channels.push('email');
  if (prefs.whatsapp_enabled && user?.whatsapp_consent && user?.mobile) channels.push('whatsapp');
  for (const ch of channels) {
    const d = q.run("INSERT INTO notification_deliveries (notification_id,channel,status) VALUES (?,?,'queued')", nid, ch);
    let ok = true, err = null;
    try {
      if (ch === 'email') ok = await sendEmail(user.email, title, body || title);
      else if (ch === 'whatsapp') ok = await sendWhatsApp(user.mobile, `${title}\n${body || ''}`);
    } catch (e) { ok = false; err = e.message; }
    q.run("UPDATE notification_deliveries SET status=?, attempts=attempts+1, last_error=?, sent_at=CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id=?",
      ok ? 'sent' : 'failed', err, ok ? 1 : 0, d.lastInsertRowid);
  }
  return nid;
}

// Retry failed deliveries (called by scheduler)
async function retryFailed() {
  const rows = q.all("SELECT d.*, n.user_id, n.title, n.body FROM notification_deliveries d JOIN notifications n ON n.id=d.notification_id WHERE d.status='failed' AND d.attempts<3");
  for (const d of rows) {
    const u = q.get('SELECT email, mobile FROM users WHERE id=?', d.user_id);
    let ok = false;
    try { ok = d.channel === 'email' ? await sendEmail(u.email, d.title, d.body) : await sendWhatsApp(u.mobile, d.title); } catch (_) {}
    q.run("UPDATE notification_deliveries SET status=?, attempts=attempts+1, sent_at=CASE WHEN ? THEN datetime('now') ELSE sent_at END WHERE id=?", ok ? 'sent' : 'failed', ok ? 1 : 0, d.id);
  }
}

module.exports = { notify, retryFailed };
