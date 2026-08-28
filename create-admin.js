// Usage: node scripts/create-admin.js admin@company.com StrongPassword
const bcrypt = require('bcryptjs');
const { q } = require('../src/db');
const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) { console.log('Usage: node scripts/create-admin.js <email> <password (8+ chars)>'); process.exit(1); }
q.run("INSERT INTO users (role,email,password_hash,email_verified,privacy_accepted_at) VALUES ('admin',?,?,1,datetime('now'))", email.toLowerCase(), bcrypt.hashSync(password, 10));
console.log('Admin created:', email); process.exit(0);
