/* Public pages */
const CAT_ICON = { Design: ['✏️', 'c1'], Technology: ['</>', 'c2'], Marketing: ['📣', 'c3'], Finance: ['📊', 'c4'], Engineering: ['⚙️', 'c5'], Sales: ['🎯', 'c6'], 'Human Resources': ['🤝', 'c1'], Operations: ['🧭', 'c2'], Legal: ['⚖️', 'c4'], 'Customer Service': ['💬', 'c3'] };

App.route('', async () => {
  const [{ jobs }, { talent }, stats] = await Promise.all([App.api('/jobs'), App.api('/talent'), App.api('/stats')]);
  const u = App.user;
  const featured = jobs.slice(0, 4), fams = App.master.job_family || [];
  const heroCard = u?.role === 'applicant' ? null : `<div class="pcard"><div class="top"><span class="avatar lg">SA</span><div><h3>Sulaiman Al-Hamad</h3><div class="role">Product Designer</div><div class="tiny muted">📍 Kuwait City &nbsp;<span class="online">Online</span></div></div></div>
    <div class="chips"><span class="chip">UI/UX Design</span><span class="chip">Figma</span><span class="chip">Branding</span><span class="chip">User Research</span><span class="chip">+</span></div>
    <p class="small" style="margin:0">I design digital experiences that are beautiful, functional and human.</p>
    <div class="stats"><div><b>128</b>Connections</div><div><b>36</b>Endorsements</div><div><b>18</b>Projects</div><div><b style="font-size:16px;color:var(--purple)">🛡</b>RallyUp Verified</div></div>
    <div class="open"><div><b>Open to work</b><span class="muted">Product Designer, UI/UX Designer</span></div><span>›</span></div></div>`;
  return `<section class="hero"><div class="wrap">
    <div><span class="pill">THE FUTURE OF WORK IS HUMAN &nbsp;+</span>
      <h1>Where <span class="p">talent</span><br>meets <span class="t">opportunity</span></h1>
      <p class="lead">RallyUp connects ambitious people with verified companies to build meaningful careers together.</p>
      <div class="row">${u ? (u.role === 'applicant' ? `<a href="#/dashboard" class="btn btn-primary">Go to my dashboard →</a>` : u.role === 'company' ? `<a href="#/company" class="btn btn-primary">Company dashboard →</a>` : `<a href="#/admin" class="btn btn-primary">Admin console →</a>`) : `<a href="#/register" class="btn btn-primary">Create your profile →</a>`}<a href="#/jobs" class="btn on-dark">Explore opportunities</a></div>
      <div class="feats"><div><i>👤</i>Showcase your skills beyond a CV</div><div><i>🔍</i>Discover roles that fit you</div><div><i>🔗</i>Connect, collaborate and grow</div></div></div>
    <div class="card-wrap">${heroCard || `<div class="pcard"><div class="top"><span class="avatar lg">${esc(initials(u.name))}</span><div><h3>${esc(u.name)}</h3><div class="role">${esc(u.headline || 'Complete your profile')}</div></div></div><p class="small muted" style="margin:14px 0">Your profile stays private until you apply to an announcement.</p><a href="#/dashboard" class="btn btn-purple">Open my dashboard</a></div>`}</div>
  </div></section>
  <div class="trusted"><div class="wrap"><span class="lbl">TRUSTED BY COMPANIES OF ALL SIZES</span>${['zain', 'KFH', 'Agility', 'BURGAN BANK', 'talabat', 'KUWAIT AIRWAYS'].map(b => `<span class="brand">${b}</span>`).join('')}</div></div>
  <section class="sec"><div class="wrap"><div class="sec-head"><h2>Explore by category</h2><a href="#/jobs">Browse all →</a></div>
    <div class="cats">${fams.slice(0, 6).map(f => { const [ic, cls] = CAT_ICON[f.value_en] || ['•', 'c1']; const n = stats.categories.find(c => c.name === f.value_en)?.jobs || 0; return `<a href="#/jobs?job_family_id=${f.id}" class="cat ${cls}"><i>${ic}</i><b>${esc(f.value_en)}</b><span>${n} job${n === 1 ? '' : 's'}</span></a>`; }).join('')}<a href="#/jobs" class="cat"><i>⋯</i><b>More</b><span>See all</span></a></div></div></section>
  <section class="sec alt"><div class="wrap"><div class="sec-head"><h2>How RallyUp works</h2></div><div class="how">
    ${[['1', 'Create your profile', 'Build a profile that highlights your skills and passion.', 'var(--purple)'], ['2', 'Discover opportunities', 'Find roles and companies that match your goals.', 'var(--teal)'], ['3', 'Connect & collaborate', 'Apply and hear back from hiring teams on the platform.', 'var(--purple)'], ['4', 'Grow your career', 'New opportunities, new experiences, new you.', 'var(--teal)']].map(([n, t, d, c]) => `<div class="step"><i style="background:${c}">${n}</i><div><b>${t}</b><p>${d}</p></div></div>`).join('')}</div></div></section>
  <section class="sec"><div class="wrap"><div class="sec-head"><h2>Featured opportunities</h2><a href="#/jobs">View all opportunities →</a></div><div class="grid g4">${featured.map(Views.jobCard).join('')}</div></div></section>
  <section class="sec alt"><div class="wrap"><div class="sec-head"><h2>Talent spotlight</h2><span class="small muted">Profiles stay private — companies only see people who apply</span></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">${talent.slice(0, 5).map(t => `<div class="tcard"><div class="top">${t.avatar_path ? `<img class="avatar" src="${t.avatar_path}" alt="">` : `<span class="avatar">${esc(initials(t.full_name))}</span>`}<div><b>${esc(t.full_name)}</b><span>${esc(t.headline || '')}<br>📍 ${esc(t.location || 'Kuwait')}</span></div></div><div>${t.skills.slice(0, 2).map(s => `<span class="chip">${esc(s)}</span>`).join('')}${t.skills.length > 2 ? `<span class="chip">+${t.skills.length - 2}</span>` : ''}</div></div>`).join('')}</div></div></section>
  <section class="sec"><div class="wrap"><div class="band"><div class="grow"><h2>Ready to take the next step?</h2><p>Join ${stats.applicants.toLocaleString()}+ talents and ${stats.companies} verified companies building the future of work together.</p></div><a href="#/register" class="btn btn-primary">Create your profile →</a><a href="#/register?type=company" class="btn on-dark">For Employers</a></div></div></section>`;
});

App.route('explore', () => { App.go('#/jobs'); return ''; });
App.route('jobs', async (params) => {
  const qs = new URLSearchParams(params).toString();
  const { jobs } = await App.api('/jobs' + (qs ? '?' + qs : ''));
  const f = params, sel = (cat, name) => `<div class="field"><label>${name}</label><select name="${cat.replace(/_id$/, '')}_id" data-change="filterJobs">${opt(cat.replace(/_id$/, ''), f[cat], 'Any')}</select></div>`;
  return `<div class="wrap page"><h1>Opportunities</h1><p class="sub">${jobs.length} open announcement${jobs.length === 1 ? '' : 's'} from verified companies${App.user?.role === 'applicant' ? ' · sorted by ' + (f.sort === 'match' ? 'best match' : 'newest') : ''}</p>
  <div class="side-layout"><aside class="card filters"><form id="jf">
    <div class="field"><label>Search</label><input name="q" value="${esc(f.q || '')}" placeholder="Title, company, skill" data-change="filterJobs"></div>
    ${sel('job_family_id', 'Category')}${sel('job_title_id', 'Job title')}${sel('sector_id', 'Sector')}${sel('major_id', 'Major / field')}${sel('experience_range_id', 'Experience')}${sel('qualification_level_id', 'Qualification')}${sel('location_id', 'Location')}${sel('employment_type_id', 'Employment type')}
    <div class="field"><label>Work mode</label><select name="work_mode" data-change="filterJobs"><option value="">Any</option>${['on-site', 'hybrid', 'remote'].map(m => `<option ${f.work_mode === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    <div class="field"><label>Minimum salary (${App.settings.currency})</label><input type="number" name="salary_min" value="${esc(f.salary_min || '')}" data-change="filterJobs"></div>
    <div class="field"><label>Posted within</label><select name="posted_days" data-change="filterJobs"><option value="">Any time</option>${[1, 7, 14, 30].map(d => `<option value="${d}" ${+f.posted_days === d ? 'selected' : ''}>${d} day${d > 1 ? 's' : ''}</option>`).join('')}</select></div>
    ${App.user?.role === 'applicant' ? `<div class="field"><label>Sort</label><select name="sort" data-change="filterJobs"><option value="">Newest</option><option value="match" ${f.sort === 'match' ? 'selected' : ''}>Best match</option></select></div>` : ''}
    <a href="#/jobs" class="btn btn-light btn-sm">Clear filters</a></form></aside>
  <div>${jobs.length ? `<div class="grid g3">${jobs.map(Views.jobCard).join('')}</div>` : '<div class="empty card"><b>No announcements match these filters</b>Try removing a filter or searching a broader term.</div>'}</div></div></div>`;
});
Actions.filterJobs = () => { const o = formData(document.getElementById('jf')); const qs = Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&'); App.go('#/jobs' + (qs ? '?' + qs : '')); };

App.route('jobs/:id', async (id) => {
  const { job: j } = await App.api('/jobs/' + id);
  const u = App.user, closed = new Date(j.closes_at) < new Date() || j.status !== 'published';
  const apply = u?.role === 'applicant'
    ? (j.application ? `<div class="ok-msg">You applied ${ago(j.application.submitted_at)} · ${stage(j.application.stage)}</div><a href="#/applications" class="btn btn-light" style="width:100%;justify-content:center">Track application</a>`
      : closed ? '<div class="err">This announcement is closed.</div>' : `<button class="btn btn-primary" style="width:100%;justify-content:center" data-action="openApply" data-id="${j.id}">Apply now →</button><button class="btn btn-light" style="width:100%;justify-content:center;margin-top:8px" data-action="saveJob" data-id="${j.id}">${j.saved ? '🔖 Saved' : '🏷 Save for later'}</button>`)
    : u ? '' : `<a href="#/login?next=${encodeURIComponent('#/jobs/' + id)}" class="btn btn-primary" style="width:100%;justify-content:center">Log in to apply</a><p class="tiny muted" style="text-align:center;margin-top:8px">New here? <a href="#/register" style="color:var(--purple)">Create a free profile</a></p>`;
  return `<div class="wrap page"><a href="#/jobs" class="small muted">← All opportunities</a>
  <div class="job-hero" style="margin-top:10px"><div class="row between"><div class="row">${Views.clogo(j, true)}<div><h1>${esc(j.title)}</h1><div class="row"><a href="#/companies/${j.company_id}" style="color:var(--purple);font-weight:600">${esc(j.company_name)}</a><span class="badge-verified">🛡 Verified employer</span></div></div></div>${j.match ? `<span class="match ${j.match.score < 40 ? 'low' : ''}" style="font-size:14px;padding:8px 14px">✦ ${j.match.score}% match</span>` : ''}</div>
  <div class="meta"><span>📍 ${esc(j.location_name || '—')}</span><span>💼 ${esc(j.employment_type_name || '—')} · ${cap(j.work_mode)}</span><span>👥 ${j.vacancies} vacanc${j.vacancies > 1 ? 'ies' : 'y'}</span><span>🗓 Posted ${ago(j.published_at)}</span><span>⏳ Closes ${fmtDate(j.closes_at)}</span>${j.salary_disclosed ? `<span>💰 ${money(j.salary_min)} – ${money(j.salary_max)} / month</span>` : ''}</div>
  <div>${j.skills_list.map(s => `<span class="chip purple">${esc(s)}</span>`).join('')}</div></div>
  <div class="detail-layout"><div class="stack">
    <div class="card pad-lg"><h3>About the role</h3><p style="white-space:pre-wrap;color:var(--ink-2)">${esc(j.description)}</p></div>
    <div class="card pad-lg"><h3>Requirements</h3><dl class="kv" style="margin-top:12px"><dt>Experience</dt><dd>${esc(j.experience_range_name || 'Not specified')}</dd><dt>Experience field</dt><dd>${j.experience_fields.map(m => esc(m.value_en)).join(', ') || 'Any'}</dd><dt>Qualification</dt><dd>${esc(j.qualification_level_name || 'Not specified')}${j.degree_title ? ' · ' + esc(j.degree_title) : ''}</dd><dt>Major</dt><dd>${j.majors.map(m => esc(m.value_en)).join(', ') || 'Any'}</dd>${j.department ? `<dt>Department</dt><dd>${esc(j.department)}</dd>` : ''}${j.min_age || j.max_age ? `<dt>Age range</dt><dd>${j.min_age || '—'} to ${j.max_age || '—'}</dd>` : ''}</dl></div>
    ${j.match ? `<div class="card pad-lg"><h3>Why this matches you</h3><ul style="margin:10px 0 0;padding-left:18px;color:var(--ink-2)">${j.match.reasons.map(r => `<li>${esc(r)}</li>`).join('') || '<li>No strong signals yet — complete your profile for better matching.</li>'}</ul>${u.premium ? (j.match.missing.length ? `<p class="small" style="margin-top:10px"><b>Missing criteria:</b> ${j.match.missing.map(esc).join('; ')}</p>` : '') : `<p class="tiny muted" style="margin-top:10px">Premium members see the criteria they are missing and personalised recommendations. <a href="#/premium" style="color:var(--purple)">Learn more</a></p>`}</div>` : ''}
  </div><div class="stack"><div class="card">${apply}</div>
    <div class="card"><div class="row">${Views.clogo(j.company)}<div><b>${esc(j.company.name)}</b><div class="tiny muted">${esc(j.company.sector || '')} · ${esc(j.company.size || '')}</div></div></div><p class="small muted" style="margin:12px 0">${esc(j.company.description || '')}</p><a href="#/companies/${j.company_id}" class="btn btn-light btn-sm">View company page</a></div>
    <div class="card small muted">Your profile and CV are shared only with ${esc(j.company_name)} for this announcement, after you confirm. No other applicant can see your application.</div></div></div></div>`;
});

Actions.openApply = async (_e, b) => {
  const { job: j } = await App.api('/jobs/' + b.dataset.id);
  const { profile: p } = await App.api('/applicant/profile');
  const cv = p.documents.find(d => d.kind === 'cv' && d.is_primary);
  const hardGaps = p.gaps.filter(g => !/Verify/i.test(g));
  modal(`<h2>Apply to ${esc(j.title)}</h2><p class="small muted">at ${esc(j.company_name)} · closes ${fmtDate(j.closes_at)}</p>
    ${!cv ? '<div class="err">You need a primary PDF CV to apply. <a href="#/profile" style="text-decoration:underline">Upload one now</a>.</div>' : ''}
    ${hardGaps.length ? `<div class="err">Your profile has gaps: ${hardGaps.map(esc).join('; ')}. You may still apply, but the company sees your profile as it is.</div>` : ''}
    <form data-submit="submitApply" data-id="${j.id}"><div class="card" style="background:var(--bg);margin-bottom:14px"><b class="small">What will be submitted</b><div class="small muted">${esc(p.full_name)} · ${esc(p.headline || '')} · ${months(p.total_experience_months)}<br>CV: ${cv ? esc(cv.file_name) + ' (v' + cv.version + ')' : 'none'}</div></div>
    ${j.application_questions.map((qn, i) => `<div class="field"><label>${esc(qn)}</label><textarea name="answers[]" rows="2" placeholder="Your answer"></textarea></div>`).join('')}
    <label class="check"><input type="checkbox" name="privacy_accepted" required> I agree that my profile and CV are shared with ${esc(j.company_name)} for this announcement only, and I accept the <a href="#/privacy" style="text-decoration:underline">privacy notice</a>.</label>
    ${hardGaps.length ? '<label class="check"><input type="checkbox" name="acknowledge_gaps"> I understand my profile is incomplete and want to apply anyway.</label>' : ''}
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn btn-light" data-close-btn>Cancel</button><button class="btn btn-primary" ${cv ? '' : 'disabled'}>Submit application</button></div></form>`,
    m => m.querySelector('form').addEventListener('submit', ev => { ev.preventDefault(); Actions.submitApply(ev, ev.target); }));
};
Actions.submitApply = async (_e, f) => {
  const o = formData(f); o.answers = [...f.querySelectorAll('[name="answers[]"]')].map(t => t.value);
  try { await App.api(`/applicant/jobs/${f.dataset.id}/apply`, { method: 'POST', body: o }); closeModal(); toast('Application submitted — confirmation sent'); await App.refreshUser(); App.render(); }
  catch (e) { toast(e.message + (e.data?.gaps ? ' ' + e.data.gaps.join('; ') : ''), true); }
};

App.route('companies', async () => {
  const { companies } = await App.api('/companies');
  return `<div class="wrap page"><h1>Verified companies</h1><p class="sub">Every company on RallyUp has completed document verification and activation.</p>
  <div class="grid g3">${companies.map(c => `<a href="#/companies/${c.id}" class="jcard"><div class="co">${Views.clogo(c)}<div><b>${esc(c.name)}</b><span>${esc(c.sector || '')} · ${esc(c.location || '')}</span></div></div><p class="small muted" style="margin:0">${esc((c.description || '').slice(0, 110))}</p><div class="foot"><span class="badge-verified">🛡 Verified</span><span class="chip teal" style="margin:0">${c.open_jobs} open role${c.open_jobs === 1 ? '' : 's'}</span></div></a>`).join('')}</div></div>`;
});
App.route('companies/:id', async (id) => {
  const { company: c } = await App.api('/companies/' + id);
  const u = App.user;
  return `<div class="wrap page"><a href="#/companies" class="small muted">← All companies</a>
  <div class="job-hero" style="margin-top:10px"><div class="row between"><div class="row">${Views.clogo(c, true)}<div><h1>${esc(c.name)}</h1><div class="meta" style="margin:4px 0"><span>${esc(c.sector || '')}</span><span>📍 ${esc(c.location || '')}</span><span>👥 ${esc(c.size || '')}</span>${c.website ? `<a href="${esc(c.website)}" target="_blank" rel="noopener" style="color:var(--purple)">Website ↗</a>` : ''}<span class="badge-verified">🛡 Verified since ${fmtDate(c.verified_at)}</span></div></div></div>
  ${u?.role === 'applicant' ? `<div class="row"><button class="btn btn-sm ${c.follow === 'follow' ? 'btn-purple' : 'btn-light'}" data-action="followCo" data-id="${c.id}" data-mode="${c.follow === 'follow' ? '' : 'follow'}">${c.follow === 'follow' ? '✓ Following' : '+ Follow'}</button><button class="btn btn-sm ${c.follow === 'mute' ? 'btn-danger' : 'btn-ghost'}" data-action="followCo" data-id="${c.id}" data-mode="${c.follow === 'mute' ? '' : 'mute'}">${c.follow === 'mute' ? 'Muted' : 'Mute'}</button></div>` : ''}</div>
  <p style="color:var(--ink-2);max-width:760px">${esc(c.description || '')}</p></div>
  <h2 style="font-size:22px;margin:24px 0 14px">Open opportunities (${c.jobs.length})</h2>${c.jobs.length ? `<div class="grid g3">${c.jobs.map(Views.jobCard).join('')}</div>` : '<div class="empty card"><b>No open announcements right now</b>Follow this company to be alerted when they publish.</div>'}</div>`;
});
Actions.followCo = async (_e, b) => { const r = await App.api(`/applicant/companies/${b.dataset.id}/follow`, { method: 'POST', body: { mode: b.dataset.mode || null } }); toast(r.mode === 'follow' ? 'You will be alerted about new announcements' : r.mode === 'mute' ? 'Company muted' : 'Preference removed'); App.render(); };

App.route('employers', () => {
  const s = App.settings, d = s.posting_duration_options || [];
  return `<section class="hero" style="padding:0"><div class="wrap" style="display:block;padding:60px 24px"><span class="pill">FOR EMPLOYERS</span><h1 style="max-width:720px">Reach the <span class="t">right talent</span>,<br>at the <span class="p">right time</span>.</h1><p class="lead" style="max-width:640px">Publish recruitment announcements, review only the people who applied to you, and communicate every hiring decision on one platform.</p><div class="row"><a href="#/register?type=company" class="btn btn-primary">Register your company →</a><a href="#plans" class="btn on-dark">See pricing</a></div></div></section>
  <section class="sec"><div class="wrap"><div class="sec-head"><h2>How it works for companies</h2></div><div class="how">
    ${[['1', 'Register', 'Create an account with your official business email.', 'var(--purple)'], ['2', 'Verify', 'Upload the stamped activation form and commercial registration, then pay the one-time activation fee.', 'var(--teal)'], ['3', 'Publish', 'Create an announcement with structured criteria, choose a duration, and pay before it goes live.', 'var(--purple)'], ['4', 'Hire', 'Sort and filter applicants, move them through stages and send outcomes in bulk.', 'var(--teal)']].map(([n, t, d, c]) => `<div class="step"><i style="background:${c}">${n}</i><div><b>${t}</b><p>${d}</p></div></div>`).join('')}</div></div></section>
  <section class="sec alt" id="plans"><div class="wrap"><div class="sec-head"><h2>Transparent pricing</h2><span class="small muted">All prices in ${s.currency}, shown before every payment</span></div>
    <div class="grid g3"><div class="plan"><b class="small muted">ONE-TIME</b><div class="pr">${money(s.activation_fee)}</div><p class="small muted">Company activation & verification fee, per legal entity.</p><ul><li>Document review by our team</li><li>Verified employer badge</li><li>Public company page</li></ul></div>
    <div class="plan"><b class="small muted">PER ANNOUNCEMENT</b><div class="pr">from ${money(d[0]?.fee)}</div><p class="small muted">Priced by duration. Featured add-on ${money(s.featured_addon_fee)}.</p><ul>${d.map(o => `<li>${o.days} days — ${money(o.fee)}</li>`).join('')}<li>Extensions from ${money(s.extension_duration_options?.[0]?.fee)}</li></ul></div>
    <div class="plan hi"><b class="small" style="color:var(--purple)">PREMIUM</b><div class="pr">${money(s.company_premium_monthly)}<small>/month</small></div><p class="small muted">${s.company_premium_discount_pct}% off every posting and extension, plus:</p><ul><li>Advanced filters & weighted screening views</li><li>Explainable match summaries</li><li>Custom stages & bulk communication templates</li><li>Multiple team seats with roles</li><li>Funnel analytics & downloadable reports</li><li>Enhanced branded company page</li></ul><a href="#/register?type=company" class="btn btn-purple" style="width:100%;justify-content:center">Get started</a></div></div>
    <p class="small muted" style="margin-top:20px">Privacy boundary: premium or not, companies see only applicants who applied to their own announcements. There is no browsable talent pool.</p></div></section>`;
});

// ---------- Auth ----------
App.route('login', (params) => `<div class="wrap"><div class="auth"><h1>Welcome back</h1><p class="sub">Log in to your RallyUp account.</p><form data-submit="login" data-next="${esc(params.next || '')}"><div class="field"><label>Email</label><input type="email" name="email" required autofocus></div><div class="field"><label>Password</label><input type="password" name="password" required></div><button class="btn btn-purple" style="width:100%;justify-content:center">Log in</button></form>
  <p class="small muted" style="margin-top:18px;text-align:center">New to RallyUp? <a href="#/register" style="color:var(--purple);font-weight:600">Create an account</a></p>
  <div class="card small muted" style="margin-top:18px;background:var(--bg)"><b>Demo accounts</b> (password <code>Password123!</code>)<br>Applicant: sulaiman@demo.kw · Company: hr@kfh.demo · Pending company: hr@newco.demo · Admin: admin@rallyup.kw</div></div></div>`);
Actions.login = async (_e, f) => { try { const r = await App.api('/auth/login', { method: 'POST', body: formData(f) }); App.user = r.user; toast(`Welcome, ${r.user.name}`); App.go(f.dataset.next || (r.user.role === 'company' ? '#/company' : r.user.role === 'admin' ? '#/admin' : '#/dashboard')); } catch (e) { toast(e.message, true); } };

App.route('register', (params) => {
  const type = params.type === 'company' ? 'company' : 'applicant';
  return `<div class="wrap"><div class="auth" style="max-width:520px"><h1>Join RallyUp</h1><p class="sub">Free for applicants. Companies verify once, then post.</p>
  <div class="tabs"><button class="${type === 'applicant' ? 'active' : ''}" onclick="App.go('#/register')">I'm looking for work</button><button class="${type === 'company' ? 'active' : ''}" onclick="App.go('#/register?type=company')">I'm hiring</button></div>
  ${type === 'applicant' ? `<form data-submit="registerApplicant"><div class="field"><label>Full name</label><input name="full_name" required></div><div class="field"><label>Email</label><input type="email" name="email" required></div><div class="field"><label>Mobile number</label><input name="mobile" placeholder="+965…"><span class="hint">Used for verification and, if you opt in, WhatsApp alerts.</span></div><div class="field"><label>Password</label><input type="password" name="password" minlength="8" required><span class="hint">At least 8 characters.</span></div>
    <label class="check"><input type="checkbox" name="privacy_accepted" required> I accept the <a href="#/terms" style="text-decoration:underline">Terms</a> and <a href="#/privacy" style="text-decoration:underline">Privacy Policy</a>. My profile stays private until I apply.</label>
    <label class="check"><input type="checkbox" name="whatsapp_consent"> Send me job matches and application updates on WhatsApp (optional).</label>
    <button class="btn btn-primary" style="width:100%;justify-content:center">Create my free profile</button></form>`
  : `<form data-submit="registerCompany"><div class="field"><label>Company name</label><input name="company_name" required></div><div class="grid g2" style="gap:0 12px"><div class="field"><label>Legal name</label><input name="legal_name"></div><div class="field"><label>Commercial registration no.</label><input name="registration_no"></div><div class="field"><label>Sector</label><select name="sector_id">${opt('sector')}</select></div><div class="field"><label>Location</label><select name="location_id">${opt('location')}</select></div></div><div class="field"><label>Website</label><input name="website" placeholder="https://"></div>
    <hr style="border:0;border-top:1px solid var(--line);margin:8px 0 16px"><div class="field"><label>Your name (authorized contact)</label><input name="contact_name" required></div><div class="field"><label>Business email</label><input type="email" name="email" required><span class="hint">Must be an official company address — the activation form is sent here.</span></div><div class="field"><label>Mobile</label><input name="mobile"></div><div class="field"><label>Password</label><input type="password" name="password" minlength="8" required></div>
    <label class="check"><input type="checkbox" name="privacy_accepted" required> I am authorized to act for this company and accept the <a href="#/terms" style="text-decoration:underline">Terms</a> and <a href="#/privacy" style="text-decoration:underline">Privacy Policy</a>.</label>
    <div class="card small muted" style="background:var(--bg);margin-bottom:14px">Next: download the activation form, upload it stamped with your commercial registration, then pay the ${money(App.settings.activation_fee)} activation fee. Our team reviews within 2 business days.</div>
    <button class="btn btn-purple" style="width:100%;justify-content:center">Register company</button></form>`}
  <p class="small muted" style="margin-top:18px;text-align:center">Already have an account? <a href="#/login" style="color:var(--purple);font-weight:600">Log in</a></p></div></div>`;
});
Actions.registerApplicant = async (_e, f) => { try { const r = await App.api('/auth/register/applicant', { method: 'POST', body: formData(f) }); App.user = r.user; toast('Welcome to RallyUp'); App.go('#/profile'); } catch (e) { toast(e.message, true); } };
Actions.registerCompany = async (_e, f) => { try { const r = await App.api('/auth/register/company', { method: 'POST', body: formData(f) }); App.user = r.user; toast('Company registered — complete verification next'); App.go('#/company/verification'); } catch (e) { toast(e.message, true); } };
