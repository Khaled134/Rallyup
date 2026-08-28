require('dotenv').config();
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const { attachUser } = require('./src/auth');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(attachUser);

// Basic security headers + simple rate limit
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
const hits = new Map();
app.use('/api/auth', (req, res, next) => {
  const k = req.ip, now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < 60000);
  if (arr.length > 30) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' });
  arr.push(now); hits.set(k, arr); next();
});

app.use('/api/auth', require('./src/routes/auth'));
app.use('/api', require('./src/routes/public').router);
app.use('/api/applicant', require('./src/routes/applicant'));
app.use('/api/company', require('./src/routes/company'));
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api/notifications', require('./src/routes/notifications'));

// Public images only (logos/avatars). CVs and verification documents are never served statically.
app.use('/uploads/avatars', express.static(path.join(__dirname, 'uploads', 'avatars')));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/{*any}', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Something went wrong. Please try again.' }); });

require('./src/scheduler').start();
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`RallyUp running on http://localhost:${PORT}`));
