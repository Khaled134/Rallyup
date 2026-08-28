const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, 'rallyup.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// ---------- helpers ----------
const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};

function audit(actorId, action, entity, entityId, details, ip) {
  q.run('INSERT INTO audit_log (actor_id, action, entity, entity_id, details, ip) VALUES (?,?,?,?,?,?)',
    actorId || null, action, entity || null, entityId || null, details ? JSON.stringify(details) : null, ip || null);
}

function master(category, valueEn) {
  return q.get('SELECT * FROM master_data WHERE category=? AND value_en=?', category, valueEn);
}

// ---------- seed ----------
const MASTER = {
  qualification_level: [['High School','ثانوية عامة'],['Diploma','دبلوم'],["Bachelor's",'بكالوريوس'],["Master's",'ماجستير'],['Doctorate','دكتوراه'],['Professional Certificate','شهادة مهنية']],
  major: [['Computer Science','علوم الحاسوب'],['Software Engineering','هندسة البرمجيات'],['Business Administration','إدارة الأعمال'],['Accounting','المحاسبة'],['Finance','التمويل'],['Marketing','التسويق'],['Mechanical Engineering','الهندسة الميكانيكية'],['Electrical Engineering','الهندسة الكهربائية'],['Petroleum Engineering','هندسة البترول'],['Civil Engineering','الهندسة المدنية'],['Graphic Design','التصميم الجرافيكي'],['Human Resources','الموارد البشرية'],['Law','القانون'],['Mass Communication','الإعلام'],['Other','أخرى']],
  job_family: [['Design','التصميم'],['Technology','التقنية'],['Marketing','التسويق'],['Finance','المالية'],['Engineering','الهندسة'],['Sales','المبيعات'],['Human Resources','الموارد البشرية'],['Operations','العمليات'],['Legal','القانون'],['Customer Service','خدمة العملاء']],
  job_title: [['UX/UI Designer','مصمم تجربة المستخدم',"Design"],['Graphic Designer','مصمم جرافيك','Design'],['Product Designer','مصمم منتجات','Design'],['Software Engineer','مهندس برمجيات','Technology'],['Data Analyst','محلل بيانات','Technology'],['Frontend Developer','مطور واجهات','Technology'],['Backend Developer','مطور خلفية','Technology'],['IT Support Specialist','أخصائي دعم تقني','Technology'],['Marketing Specialist','أخصائي تسويق','Marketing'],['Content Creator','صانع محتوى','Marketing'],['Digital Marketing Manager','مدير تسويق رقمي','Marketing'],['Accountant','محاسب','Finance'],['Financial Analyst','محلل مالي','Finance'],['Auditor','مدقق','Finance'],['Mechanical Engineer','مهندس ميكانيكي','Engineering'],['Electrical Engineer','مهندس كهربائي','Engineering'],['Petroleum Engineer','مهندس بترول','Engineering'],['Civil Engineer','مهندس مدني','Engineering'],['Sales Executive','تنفيذي مبيعات','Sales'],['Account Manager','مدير حسابات','Sales'],['HR Specialist','أخصائي موارد بشرية','Human Resources'],['Recruiter','مسؤول توظيف','Human Resources'],['Product Manager','مدير منتج','Operations'],['Project Manager','مدير مشروع','Operations'],['Legal Counsel','مستشار قانوني','Legal'],['Customer Service Agent','موظف خدمة عملاء','Customer Service']],
  experience_field: [['Design & Creative','التصميم'],['Software Development','تطوير البرمجيات'],['Data & Analytics','البيانات والتحليل'],['Marketing & Communications','التسويق والاتصال'],['Accounting & Finance','المحاسبة والمالية'],['Banking','الأعمال المصرفية'],['Oil & Gas','النفط والغاز'],['Engineering','الهندسة'],['Sales','المبيعات'],['Human Resources','الموارد البشرية'],['Logistics','الخدمات اللوجستية'],['Telecommunications','الاتصالات'],['Legal','القانون'],['Customer Service','خدمة العملاء']],
  experience_range: [['Fresh graduate (0 years)','خريج جديد'],['1–2 years','1-2 سنة'],['3–5 years','3-5 سنوات'],['6–10 years','6-10 سنوات'],['10+ years','أكثر من 10 سنوات']],
  sector: [['Banking & Finance','المصارف والتمويل'],['Telecommunications','الاتصالات'],['Oil & Gas','النفط والغاز'],['Logistics','الخدمات اللوجستية'],['Technology','التقنية'],['Retail & E-commerce','التجزئة'],['Aviation','الطيران'],['Healthcare','الرعاية الصحية'],['Construction','الإنشاءات'],['Government','القطاع الحكومي'],['Education','التعليم']],
  location: [['Kuwait City','مدينة الكويت'],['Hawalli','حولي'],['Salmiya','السالمية'],['Farwaniya','الفروانية'],['Ahmadi','الأحمدي'],['Jahra','الجهراء'],['Mubarak Al-Kabeer','مبارك الكبير'],['Remote','عن بعد']],
  employment_type: [['Full-time','دوام كامل'],['Part-time','دوام جزئي'],['Contract','عقد'],['Internship','تدريب'],['Temporary','مؤقت']],
  rejection_reason: [['Experience below requirement','الخبرة أقل من المطلوب'],['Qualification not matching','المؤهل غير مطابق'],['Salary expectation out of range','توقعات الراتب خارج النطاق'],['Position filled','تم شغل الوظيفة'],['Other','أخرى']],
};

const FEES = [
  ['activation_fee','50','One-time company verification/activation fee (KWD)'],
  ['posting_duration_options','[{"days":7,"fee":15},{"days":14,"fee":25},{"days":30,"fee":40},{"days":60,"fee":70}]','Posting duration options and base fees (KWD)'],
  ['featured_addon_fee','20','Add-on: featured/sponsored announcement (KWD)'],
  ['extension_duration_options','[{"days":7,"fee":12},{"days":14,"fee":20},{"days":30,"fee":32}]','Extension duration options (KWD)'],
  ['company_premium_monthly','120','Company premium monthly price (KWD)'],
  ['company_premium_discount_pct','15','Posting discount for premium companies (%)'],
  ['applicant_premium_monthly','5','Applicant premium monthly price (KWD)'],
  ['grace_period_days','7','Days an expired announcement waits before automatic closure'],
  ['cv_max_mb','5','Maximum CV upload size in MB'],
  ['currency','KWD','Platform currency'],
];

function seedMaster() {
  const ins = db.prepare('INSERT OR IGNORE INTO master_data (category, value_en, value_ar, parent_id, sort_order) VALUES (?,?,?,?,?)');
  const tx = db.transaction(() => {
    for (const [cat, rows] of Object.entries(MASTER)) {
      rows.forEach(([en, ar, parent], i) => {
        let parentId = null;
        if (parent) { const p = master('job_family', parent); parentId = p ? p.id : null; }
        ins.run(cat, en, ar, parentId, i);
      });
    }
    const f = db.prepare('INSERT OR IGNORE INTO fee_settings (key, value, description) VALUES (?,?,?)');
    FEES.forEach(r => f.run(...r));
  });
  tx();
}

function seedDemo() {
  if (q.get('SELECT 1 FROM users LIMIT 1')) return;
  const hash = bcrypt.hashSync('Password123!', 10);
  const now = new Date();
  const iso = d => d.toISOString();
  const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
  const tx = db.transaction(() => {
    // Admin
    q.run("INSERT INTO users (role,email,mobile,password_hash,email_verified,privacy_accepted_at) VALUES ('admin','admin@rallyup.kw','+96500000000',?,1,datetime('now'))", hash);

    // Companies
    const companies = [
      ['KFH','Kuwait Finance House','Banking & Finance','Kuwait City','https://kfh.com','One of the largest Islamic banks in the world, headquartered in Kuwait.','1,000+'],
      ['Zain','Mobile Telecommunications Company','Telecommunications','Kuwait City','https://kw.zain.com','Leading mobile telecom operator across the Middle East and Africa.','1,000+'],
      ['Agility','Agility Public Warehousing Company','Logistics','Kuwait City','https://agility.com','Global supply-chain and logistics innovator.','1,000+'],
      ['Burgan Bank','Burgan Bank K.P.S.C.','Banking & Finance','Kuwait City','https://burgan.com','A leading regional banking group.','1,000+'],
      ['talabat','Talabat General Trading','Retail & E-commerce','Salmiya','https://talabat.com','The region\'s leading food and grocery delivery platform.','500–1,000'],
      ['Kuwait Airways','Kuwait Airways Corporation','Aviation','Farwaniya','https://kuwaitairways.com','The national carrier of the State of Kuwait.','1,000+'],
    ];
    const compIds = [];
    companies.forEach(([name, legal, sector, loc, web, desc, size], i) => {
      const r = q.run(`INSERT INTO companies (name,legal_name,registration_no,sector_id,location_id,website,description,size,verification_status,activation_fee_paid,verified_at)
        VALUES (?,?,?,?,?,?,?,?,'verified',1,datetime('now'))`, name, legal, 'CR-' + (100200 + i), master('sector', sector).id, master('location', loc).id, web, desc, size);
      compIds.push(r.lastInsertRowid);
      const u = q.run("INSERT INTO users (role,email,mobile,password_hash,email_verified,privacy_accepted_at) VALUES ('company',?,?,?,1,datetime('now'))",
        `hr@${name.toLowerCase().replace(/\s/g, '')}.demo`, '+9655000000' + i, hash);
      q.run('INSERT INTO company_users (user_id,company_id,role,full_name,job_title) VALUES (?,?,?,?,?)', u.lastInsertRowid, r.lastInsertRowid, 'admin', 'HR Team', 'Talent Acquisition');
      q.run("INSERT INTO payments (payer_user_id,company_id,kind,amount,status,paid_at,invoice_no) VALUES (?,?,'activation',50,'paid',datetime('now'),?)", u.lastInsertRowid, r.lastInsertRowid, 'INV-ACT-' + (1000 + i));
    });

    // Pending company for admin demo
    const pu = q.run("INSERT INTO users (role,email,mobile,password_hash,email_verified,privacy_accepted_at) VALUES ('company','hr@newco.demo','+96551111111',?,1,datetime('now'))", hash);
    const pc = q.run("INSERT INTO companies (name,legal_name,registration_no,sector_id,location_id,description,verification_status,activation_fee_paid) VALUES ('NewCo Tech','NewCo Technologies W.L.L.','CR-200999',?,?,'A growing technology consultancy.','paid',1)",
      master('sector', 'Technology').id, master('location', 'Hawalli').id);
    q.run('INSERT INTO company_users (user_id,company_id,role,full_name) VALUES (?,?,?,?)', pu.lastInsertRowid, pc.lastInsertRowid, 'admin', 'Founder');

    // Jobs
    const jobs = [
      [0,'UX/UI Designer','UX/UI Designer','Design & Creative',"Bachelor's",'Graphic Design','3–5 years','Kuwait City','Full-time','on-site',2,'Design digital banking experiences across mobile and web. Work with product and engineering to ship features used by millions.','Figma, Prototyping, Design Systems, User Research',900,1400,30,1],
      [2,'Marketing Specialist','Marketing Specialist','Marketing & Communications',"Bachelor's",'Marketing','1–2 years','Kuwait City','Full-time','hybrid',3,'Plan and execute B2B campaigns for our logistics products across GCC markets.','Campaign Management, HubSpot, Copywriting',700,1000,30,1],
      [1,'Data Analyst','Data Analyst','Data & Analytics',"Bachelor's",'Computer Science','1–2 years','Kuwait City','Full-time','hybrid',4,'Turn network and customer data into decisions. SQL, Power BI and a curiosity for telecom data.','SQL, Power BI, Python, Excel',800,1200,14,0],
      [3,'Product Manager','Product Manager','Software Development',"Master's",'Business Administration','6–10 years','Kuwait City','Full-time','on-site',5,'Own the roadmap for our retail digital channels and lead cross-functional squads.','Roadmapping, Agile, Stakeholder Management',1500,2200,60,1],
      [4,'Backend Developer','Backend Developer','Software Development',"Bachelor's",'Software Engineering','3–5 years','Salmiya','Full-time','remote',6,'Build high-throughput order services in Go and Node.js.','Node.js, Go, PostgreSQL, Kubernetes',1200,1800,30,0],
      [5,'Mechanical Engineer','Mechanical Engineer','Engineering',"Bachelor's",'Mechanical Engineering','3–5 years','Farwaniya','Full-time','on-site',8,'Support aircraft maintenance planning and reliability engineering.','AutoCAD, SolidWorks, Reliability',1000,1500,30,0],
      [0,'Financial Analyst','Financial Analyst','Accounting & Finance',"Bachelor's",'Finance','1–2 years','Kuwait City','Full-time','on-site',9,'Support budgeting, forecasting and management reporting.','Excel, Financial Modelling, IFRS',800,1100,14,0],
      [1,'Content Creator','Content Creator','Marketing & Communications','Diploma','Mass Communication','1–2 years','Kuwait City','Contract','hybrid',10,'Create short-form video and social content for Zain Kuwait channels.','Video Editing, Social Media, Arabic Copywriting',500,800,30,0],
    ];
    jobs.forEach(([ci, title, jt, ef, ql, mj, er, loc, et, mode, daysAgo, desc, skills, smin, smax, dur, feat]) => {
      const pub = addDays(now, -daysAgo);
      const r = q.run(`INSERT INTO jobs (company_id,title,job_title_id,vacancies,location_id,employment_type_id,work_mode,description,experience_range_id,qualification_level_id,salary_min,salary_max,salary_disclosed,skills,application_questions,duration_days,fee_amount,is_featured,status,published_at,closes_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,'published',?,?)`,
        compIds[ci], title, master('job_title', jt).id, 1 + (daysAgo % 3), master('location', loc).id, master('employment_type', et).id, mode, desc,
        master('experience_range', er).id, master('qualification_level', ql).id, smin, smax, skills,
        JSON.stringify(['Why are you interested in this role?', 'What is your notice period?']), dur, dur === 30 ? 40 : dur === 14 ? 25 : 70, feat, iso(pub), iso(addDays(pub, dur)));
      q.run('INSERT INTO job_experience_fields VALUES (?,?)', r.lastInsertRowid, master('experience_field', ef).id);
      q.run('INSERT INTO job_majors VALUES (?,?)', r.lastInsertRowid, master('major', mj).id);
    });

    // Applicants
    const apps = [
      ['Noura Al-Mutairi','noura@demo.kw','Graphic Designer','I turn brand stories into visual systems.','Graphic Designer','Design & Creative',"Bachelor's",'Graphic Design',['Illustrator','Branding','Figma'],850],
      ['Ahmed Al-Saeed','ahmed@demo.kw','Software Engineer','Full-stack engineer who loves clean APIs.','Software Engineer','Software Development',"Bachelor's",'Software Engineering',['React','Node.js','PostgreSQL'],1300],
      ['Hessa Al-Harbi','hessa@demo.kw','Content Creator','Video-first storyteller for Gulf audiences.','Content Creator','Marketing & Communications','Diploma','Mass Communication',['Content','Video','Premiere Pro'],600],
      ['Fahad Al-Enazi','fahad@demo.kw','Mechanical Engineer','Reliability engineer with oil & gas background.','Mechanical Engineer','Engineering',"Bachelor's",'Mechanical Engineering',['AutoCAD','SolidWorks','Maintenance'],1200],
      ['Dana Al-Ajmi','dana@demo.kw','HR Specialist','Recruitment and onboarding across GCC.','HR Specialist','Human Resources',"Bachelor's",'Human Resources',['Recruitment','HRIS','Onboarding'],900],
      ['Sulaiman Al-Hamad','sulaiman@demo.kw','Product Designer','I design digital experiences that are beautiful, functional and human.','Product Designer','Design & Creative',"Bachelor's",'Graphic Design',['UI/UX Design','Figma','Branding','User Research'],1100],
    ];
    const appIds = [], cvDocs = {};
    apps.forEach(([name, email, headline, bio, jt, ef, ql, mj, skills, salary], i) => {
      const u = q.run("INSERT INTO users (role,email,mobile,password_hash,email_verified,mobile_verified,privacy_accepted_at) VALUES ('applicant',?,?,?,1,1,datetime('now'))", email, '+9659000000' + i, hash);
      const uid = u.lastInsertRowid; appIds.push(uid);
      q.run('INSERT INTO applicant_profiles (user_id,full_name,headline,bio,location_id,expected_salary,total_experience_months) VALUES (?,?,?,?,?,?,?)', uid, name, headline, bio, master('location', 'Kuwait City').id, salary, 24 + i * 12);
      q.run("INSERT INTO applicant_experience (user_id,employer,job_title_id,experience_field_id,start_date,end_date) VALUES (?,?,?,?,?,NULL)", uid, 'Previous Employer', master('job_title', jt).id, master('experience_field', ef).id, `${2020 + (i % 3)}-01-01`);
      q.run('INSERT INTO applicant_qualifications (user_id,level_id,degree_title,major_id,institution,graduation_year) VALUES (?,?,?,?,?,?)', uid, master('qualification_level', ql).id, ql + ' in ' + mj, master('major', mj).id, 'Kuwait University', 2018 + (i % 4));
      skills.forEach(s => q.run('INSERT INTO applicant_skills VALUES (?,?)', uid, s));
      q.run("INSERT INTO applicant_interests (user_id,kind,master_id) VALUES (?,'job_title',?)", uid, master('job_title', jt).id);
      q.run("INSERT INTO applicant_interests (user_id,kind,master_id) VALUES (?,'major',?)", uid, master('major', mj).id);
      q.run('INSERT INTO notification_preferences (user_id) VALUES (?)', uid);
      // Placeholder PDF CV so demo downloads work
      const cvDir = path.join(__dirname, '..', 'uploads', 'cvs'); fs.mkdirSync(cvDir, { recursive: true });
      const cvPath = path.join(cvDir, `u${uid}-seed.pdf`);
      const txt = `${name} - ${headline}`;
      const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${txt.length + 60}>>stream\nBT /F1 20 Tf 60 760 Td (${txt}) Tj 0 -30 Td /F1 12 Tf (Demo CV generated by RallyUp seed) Tj ET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>`;
      fs.writeFileSync(cvPath, pdf);
      const dr = q.run("INSERT INTO applicant_documents (user_id,kind,file_name,stored_path,mime_type,size_bytes,version,is_primary,scan_status) VALUES (?,'cv',?,?,'application/pdf',?,1,1,'clean')", uid, `${name.replace(/\s/g, '_')}_CV.pdf`, cvPath, pdf.length);
      cvDocs[uid] = dr.lastInsertRowid;
    });
    // A couple of demo applications
    const j1 = q.get("SELECT id, company_id FROM jobs WHERE title='UX/UI Designer'");
    const j2 = q.get("SELECT id, company_id FROM jobs WHERE title='Backend Developer'");
    q.run("INSERT INTO applications (job_id,company_id,applicant_id,cv_document_id,profile_snapshot,answers,stage,privacy_accepted_at) VALUES (?,?,?,?,?,?,'shortlisted',datetime('now'))",
      j1.id, j1.company_id, appIds[5], cvDocs[appIds[5]], JSON.stringify({ full_name: 'Sulaiman Al-Hamad', headline: 'Product Designer', email: 'sulaiman@demo.kw', total_experience_months: 84, skills: ['UI/UX Design','Figma','Branding'], qualifications: [{ level_name: "Bachelor's", major_name: 'Graphic Design', institution: 'Kuwait University' }], experience: [{ employer: 'Previous Employer', job_title_name: 'Product Designer', field_name: 'Design & Creative', start_date: '2020-01-01' }], cv_version: 1 }), '[]');
    q.run("INSERT INTO applications (job_id,company_id,applicant_id,cv_document_id,profile_snapshot,answers,stage,privacy_accepted_at) VALUES (?,?,?,?,?,?,'new',datetime('now'))",
      j1.id, j1.company_id, appIds[0], cvDocs[appIds[0]], JSON.stringify({ full_name: 'Noura Al-Mutairi', headline: 'Graphic Designer', email: 'noura@demo.kw', total_experience_months: 24, skills: ['Illustrator','Branding','Figma'], qualifications: [{ level_name: "Bachelor's", major_name: 'Graphic Design', institution: 'Kuwait University' }], experience: [{ employer: 'Previous Employer', job_title_name: 'Graphic Designer', field_name: 'Design & Creative', start_date: '2022-01-01' }], cv_version: 1 }), '[]');
    q.run("INSERT INTO applications (job_id,company_id,applicant_id,cv_document_id,profile_snapshot,answers,stage,privacy_accepted_at) VALUES (?,?,?,?,?,?,'under_review',datetime('now'))",
      j2.id, j2.company_id, appIds[1], cvDocs[appIds[1]], JSON.stringify({ full_name: 'Ahmed Al-Saeed', headline: 'Software Engineer', email: 'ahmed@demo.kw', total_experience_months: 36, skills: ['React','Node.js','PostgreSQL'], qualifications: [{ level_name: "Bachelor's", major_name: 'Software Engineering', institution: 'Kuwait University' }], experience: [{ employer: 'Previous Employer', job_title_name: 'Software Engineer', field_name: 'Software Development', start_date: '2021-01-01' }], cv_version: 1 }), '[]');
  });
  tx();
  console.log('Seeded demo data. Admin: admin@rallyup.kw / Password123!  Applicant: sulaiman@demo.kw / Password123!  Company: hr@kfh.demo / Password123!');
}

seedMaster();
if (process.env.SEED_DEMO !== 'false') seedDemo();

module.exports = { db, q, audit, master };
