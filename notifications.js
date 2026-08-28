const router = require('express').Router();
const { q } = require('../db');
const { requireAuth } = require('../auth');
router.use(requireAuth());
router.get('/', (req, res) => res.json({ notifications: q.all('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50', req.user.id), unread: q.get('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0', req.user.id).c }));
router.post('/read', (req, res) => {
  if (Array.isArray(req.body.ids) && req.body.ids.length) req.body.ids.forEach(id => q.run('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', id, req.user.id));
  else q.run('UPDATE notifications SET is_read=1 WHERE user_id=?', req.user.id);
  res.json({ ok: true });
});
module.exports = router;
