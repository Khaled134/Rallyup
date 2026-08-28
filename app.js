/* RallyUp front-end core */
const App = {
  user: null, master: {}, settings: {}, routes: {},
  async api(path, opts = {}) {
    const o = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts.body instanceof FormData) o.body = opts.body;
    else if (opts.body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opts.body); }
    const r = await fetch('/api' + path, o);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || 'Request failed'); e.data = data; throw e; }
    return data;
  },
  route(pattern, fn) { this.routes[pattern] = fn; },
  go(hash) { location.hash = hash; },
  async start() {
    [this.master, this.settings] = await Promise.all([this.api('/master'), this.api('/settings')]);
    await this.refreshUser();
    window.addEventListener('hashchange', () => this.render());
    document.addEventListener('click', e => { if (!e.target.closest('.menu')) document.querySelectorAll('.menu.open').forEach(m => m.classList.remove('open')); });
    this.render();
  },
  async refreshUser() { this.user = (await this.api('/auth/me')).user; },
  async render() {
    const hash = location.hash.replace(/^#\/?/, '') || '';
    const [path, qs] = hash.split('?');
    const params = Object.fromEntries(new URLSearchParams(qs || ''));
    let handler = null, args = [];
    for (const [pat, fn] of Object.entries(this.routes)) {
      const rx = new RegExp('^' + pat.replace(/:\w+/g, '([^/]+)') + '$');
      const m = path.match(rx); if (m) { handler = fn; args = m.slice(1); break; }
    }
    window.scrollTo(0, 0);
    this.renderNav(path);
    const el = document.getElementById('app');
    el.innerHTML = '<div class="wrap page"><p class="muted">Loading…</p></div>';
    try {
      const html = await (handler || Views.notFound)(...args, params);
      if (typeof html === 'string') el.innerHTML = html;
      el.querySelectorAll('[data-action]').forEach(b => b.addEventListener('click', ev => Actions[b.dataset.action]?.(ev, b)));
      el.querySelectorAll('form[data-submit]').forEach(f => f.addEventListener('submit', ev => { ev.preventDefault(); Actions[f.dataset.submit]?.(ev, f); }));
      el.querySelectorAll('[data-change]').forEach(s => s.addEventListener('change', ev => Actions[s.dataset.change]?.(ev, s)));
      el.querySelectorAll('[data-input]').forEach(s => s.addEventListener('input', ev => Actions[s.dataset.input]?.(ev, s)));
      this.afterRender?.(); this.afterRender = null;
    } catch (e) { el.innerHTML = `<div class="wrap page"><div class="err">${esc(e.message)}</div><a class="btn btn-light" href="#/">Back home</a></div>`; }
    this.renderFooter(path);
  },
  renderNav(path) {
    const u = this.user;
    const dark = path === '' && !u;
    const links = u?.role === 'company' ? [['company', 'Dashboard'], ['company/jobs/new', 'Post a job'], ['company/verification', 'Verification'], ['employers', 'Plans']]
      : u?.role === 'admin' ? [['admin', 'Overview'], ['admin/companies', 'Companies'], ['admin/jobs', 'Announcements'], ['admin/settings', 'Fees & data']]
      : [['explore', 'Explore'], ['jobs', 'Opportunities'], ['companies', 'Companies'], ['employers', 'For Employers']];
    const active = p => (path === p || (p && path.startsWith(p + '/'))) ? 'active' : '';
    const initials = (u?.name || 'U').split(' ').map(s => s[0]).slice(0, 2).join('');
    const av = u?.avatar || u?.company?.logo_path;
    document.getElementById('nav').innerHTML = `<nav class="nav ${dark ? 'dark' : ''}"><div class="wrap">
      <a href="#/" class="logo">${Views.logoSvg(34)}<span><span class="w">Rally</span><span class="u">Up</span><span class="tag">WHERE <b>TALENT</b> MEETS <i>OPPORTUNITY</i></span></span></a>
      <div class="links">${links.map(([p, l]) => `<a href="#/${p}" class="${active(p)}">${l}</a>`).join('')}</div>
      <div class="spacer"></div>
      ${u ? `<a href="#/notifications" class="bell" title="Notifications">🔔${u.unread ? `<span class="dot">${u.unread}</span>` : ''}</a>
        <div class="menu"><button class="row" style="background:none;border:0;gap:8px" data-menu>${av ? `<img class="avatar" src="${av}" alt="">` : `<span class="avatar">${esc(initials)}</span>`}<span class="small ${dark ? 'on-dark' : ''}" style="font-weight:600;${dark ? 'color:#fff' : ''}">${esc(u.name || '')}</span></button>
        <div class="drop">${u.role === 'applicant' ? '<a href="#/dashboard">My dashboard</a><a href="#/profile">Edit profile</a><a href="#/applications">My applications</a><a href="#/saved">Saved jobs</a><a href="#/premium">Premium</a>' : u.role === 'company' ? '<a href="#/company">Dashboard</a><a href="#/company/profile">Company profile</a><a href="#/company/team">Team</a>' : '<a href="#/admin">Admin console</a>'}<a href="#/settings">Account settings</a><button data-logout>Log out</button></div></div>`
        : `<div class="cta-links row"><a href="#/login" class="btn ${dark ? 'on-dark' : 'btn-light'}">Log in</a><a href="#/register" class="btn btn-purple">Join RallyUp</a></div>`}
      <button class="burger" data-burger aria-label="Menu">☰</button>
    </div></nav>`;
    const nav = document.querySelector('.nav');
    nav.querySelector('[data-burger]').onclick = () => nav.classList.toggle('mobile-open');
    nav.querySelector('[data-menu]')?.addEventListener('click', e => { e.stopPropagation(); e.currentTarget.closest('.menu').classList.toggle('open'); });
    nav.querySelector('[data-logout]')?.addEventListener('click', async () => { await this.api('/auth/logout', { method: 'POST' }); this.user = null; toast('Logged out'); this.go('#/'); });
  },
  renderFooter(path) {
    if (/^(login|register|admin)/.test(path)) { document.getElementById('foot').innerHTML = ''; return; }
    document.getElementById('foot').innerHTML = `<div class="wrap"><div class="cols">
      <div><div class="logo" style="color:#fff">${Views.logoSvg(34)}<span><span class="w" style="color:#fff">Rally</span><span class="u" style="color:#c7b9ff">Up</span><span class="tag" style="color:#b8c0e0">WHERE <b>TALENT</b> MEETS <i>OPPORTUNITY</i></span></span></div><p class="small" style="max-width:260px;margin-top:12px">RallyUp is a recruitment platform that connects talent with verified companies and helps careers grow.</p></div>
      <div><h4>Platform</h4><a href="#/explore">Explore</a><a href="#/jobs">Opportunities</a><a href="#/companies">Companies</a><a href="#/employers">Pricing</a></div>
      <div><h4>For job seekers</h4><a href="#/register">Create profile</a><a href="#/premium">Premium</a><a href="#/guides">Guides</a><a href="#/help">Help center</a></div>
      <div><h4>For employers</h4><a href="#/register?type=company">Post a job</a><a href="#/employers">Solutions</a><a href="#/employers#plans">Premium plans</a><a href="#/contact">Contact sales</a></div>
      <div><h4>Company</h4><a href="#/about">About us</a><a href="#/blog">Blog</a><a href="#/careers">Careers</a><a href="#/contact">Contact us</a></div>
    </div><div class="bottom"><span>© ${new Date().getFullYear()} RallyUp. All rights reserved.</span><span><a href="#/privacy" style="display:inline;margin-right:16px">Privacy Policy</a><a href="#/terms" style="display:inline;margin-right:16px">Terms of Service</a>🌐 English</span></div></div>`;
  },
};

const Views = {}, Actions = {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = d => { if (!d) return ''; const s = (Date.now() - new Date(d.replace(' ', 'T') + (d.includes('Z') || d.includes('+') ? '' : 'Z'))) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' hours ago'; const dd = Math.floor(s / 86400); return dd === 1 ? '1 day ago' : dd + ' days ago'; };
const fmtDate = d => d ? new Date(d.replace(' ', 'T') + (d.includes('Z') || d.includes('+') ? '' : 'Z')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const money = (n, c) => `${(+n || 0).toLocaleString('en', { maximumFractionDigits: 3 })} ${c || App.settings.currency || 'KWD'}`;
const initials = n => (n || '?').split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase();
const stageLabel = s => ({ new: 'New', under_review: 'Under review', shortlisted: 'Shortlisted', interview: 'Interview', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn', published: 'Published', pending_payment: 'Awaiting payment', expired_grace: 'Expired – awaiting decision', closed: 'Closed', draft: 'Draft', verified: 'Verified', paid: 'Under review', submitted: 'Documents received', form_sent: 'Form sent', pending: 'Pending', needs_correction: 'Correction needed', rejected_c: 'Rejected', suspended: 'Suspended' }[s] || s);
const stage = s => `<span class="stage ${s}">${stageLabel(s)}</span>`;
const months = m => !m ? 'No experience' : m < 12 ? `${m} months` : `${Math.floor(m / 12)}y ${m % 12 ? (m % 12) + 'm' : ''}`;

function toast(msg, isErr) { const t = document.createElement('div'); t.className = 'toast' + (isErr ? ' err' : ''); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3200); }
function modal(html, onMount) {
  const m = document.getElementById('modal');
  m.innerHTML = `<div class="modal-bg" data-close><div class="modal">${html}</div></div>`;
  m.querySelector('[data-close]').addEventListener('click', e => { if (e.target.dataset.close !== undefined) closeModal(); });
  m.querySelectorAll('[data-close-btn]').forEach(b => b.onclick = closeModal);
  onMount?.(m);
}
function closeModal() { document.getElementById('modal').innerHTML = ''; }
function confirmBox(title, body, label = 'Confirm') { return new Promise(res => modal(`<h2>${esc(title)}</h2><p class="muted">${body}</p><div class="row" style="justify-content:flex-end;margin-top:20px"><button class="btn btn-light" data-close-btn>Cancel</button><button class="btn btn-purple" id="cf">${esc(label)}</button></div>`, m => { m.querySelector('#cf').onclick = () => { closeModal(); res(true); }; m.querySelector('[data-close-btn]').addEventListener('click', () => res(false)); })); }
const formData = f => { const o = {}; new FormData(f).forEach((v, k) => { if (k.endsWith('[]')) (o[k.slice(0, -2)] = o[k.slice(0, -2)] || []).push(v); else o[k] = v; }); f.querySelectorAll('input[type=checkbox]').forEach(c => { o[c.name] = c.checked; }); return o; };
const opt = (cat, sel, blank = 'Select…') => `<option value="">${blank}</option>` + (App.master[cat] || []).map(m => `<option value="${m.id}" ${+sel === m.id ? 'selected' : ''}>${esc(m.value_en)}</option>`).join('');
const mname = id => Object.values(App.master).flat().find(m => m.id === +id)?.value_en || '';
const requireRole = role => { if (!App.user) { App.go('#/login?next=' + encodeURIComponent(location.hash)); throw new Error('Please log in to continue.'); } if (role && App.user.role !== role) throw new Error('This page is for ' + role + ' accounts.'); };

Views.logoSvg = (s = 40) => `<svg width="${s}" height="${s}" viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M10 6h14a12 12 0 0 1 0 24h-4v12H10V6z" fill="#5B3DF5"/><path d="M20 30h4a12 12 0 0 0 9.5-4.6L42 42H31L20 30z" fill="#16A394"/><circle cx="21" cy="17" r="4" fill="#fff"/></svg>`;
Views.jobCard = (j, i) => `<a href="#/jobs/${j.id}" class="jcard">${j.is_featured ? '<span class="featured-tag">FEATURED</span>' : ''}
  <div class="co">${Views.clogo(j)}<div><b>${esc(j.company_name)}</b><span>📍 ${esc(j.location_name || 'Kuwait')}</span></div></div>
  <h3>${esc(j.title)}</h3>
  <div>${j.employment_type_name ? `<span class="chip">${esc(j.employment_type_name)}</span>` : ''}<span class="chip">${esc(cap(j.work_mode))}</span>${j.experience_range_name ? `<span class="chip">${esc(j.experience_range_name)}</span>` : ''}</div>
  ${j.match ? `<span class="match ${j.match.score < 40 ? 'low' : ''}">✦ ${j.match.score}% match</span>` : ''}
  <div class="foot"><span>${ago(j.published_at)}</span>${j.applied ? '<span class="chip ok" style="margin:0">Applied</span>' : App.user?.role === 'applicant' ? `<button class="save ${j.saved ? 'on' : ''}" data-action="saveJob" data-id="${j.id}" title="Save">${j.saved ? '🔖' : '🏷'}</button>` : ''}</div></a>`;
Views.clogo = (c, lg) => (c.company_logo || c.logo_path) ? `<img class="clogo ${lg ? 'lg' : ''}" src="${c.company_logo || c.logo_path}" alt="">` : `<span class="clogo ${lg ? 'lg' : ''}">${esc(initials(c.company_name || c.name))}</span>`;
const cap = s => (s || '').replace(/^\w/, c => c.toUpperCase());
Views.notFound = () => `<div class="wrap page empty"><b>Page not found</b><a href="#/" class="btn btn-purple" style="margin-top:14px">Back home</a></div>`;
Views.dashLayout = (links, active, content) => `<div class="wrap page"><div class="side-layout"><aside class="dash-nav">${links.map(([h, l, ic]) => `<a href="#/${h}" class="${active === h ? 'active' : ''}">${ic} ${l}</a>`).join('')}</aside><div>${content}</div></div></div>`;

// Shared actions
Actions.saveJob = async (ev, b) => { ev.preventDefault(); ev.stopPropagation(); if (!App.user) return App.go('#/login'); const r = await App.api(`/applicant/jobs/${b.dataset.id}/save`, { method: 'POST' }); b.classList.toggle('on', r.saved); b.textContent = r.saved ? '🔖' : '🏷'; toast(r.saved ? 'Saved to your list' : 'Removed from saved'); };

// Static pages
['about', 'blog', 'careers', 'contact', 'guides', 'help', 'privacy', 'terms'].forEach(p => App.route(p, () => Views.staticPage(p)));
Views.staticPage = p => {
  const T = {
    about: ['About RallyUp', 'RallyUp is a two-sided recruitment marketplace built in Kuwait. Applicants keep private professional profiles and apply to announcements from verified companies. Companies publish paid announcements, review only the people who applied, and communicate outcomes on the platform.'],
    privacy: ['Privacy Policy', 'Your profile and CV stay private until you apply to a specific announcement. Only that company sees your application. We collect only what recruitment, payment and verification require, encrypt data in transit and at rest, and let you export or delete your account at any time. WhatsApp and marketing messages are sent only after separate opt-in consent.'],
    terms: ['Terms of Service', 'Applicant accounts are free. Companies must complete verification and pay the activation fee before publishing. Announcement fees depend on the chosen duration and are shown before payment. Expired announcements close automatically after the grace period unless extended. All hiring decisions are the responsibility of the company.'],
    contact: ['Contact us', 'Sales and support: hello@rallyup.kw · +965 2222 0000 · Kuwait City. We reply within one business day.'],
    help: ['Help center', 'Common questions: How do I apply? Complete your profile, upload a PDF CV and press Apply on any announcement. Can companies see my profile? Only after you apply to their announcement. How do I get verified as a company? Register, download the activation form, upload it stamped with your commercial registration, then pay the activation fee.'],
    guides: ['Career guides', 'Guides on CV writing, interview preparation and salary negotiation are coming soon. Premium members get AI-assisted CV review and role-specific interview questions today.'],
    blog: ['Blog', 'Stories from the RallyUp community are coming soon.'],
    careers: ['Careers at RallyUp', 'We are a small team building the future of hiring in the Gulf. Open roles will be listed here.'],
  }[p];
  return `<div class="wrap page" style="max-width:760px"><h1>${T[0]}</h1><p style="font-size:16px;color:var(--ink-2)">${T[1]}</p></div>`;
};
App.route('notifications', async () => {
  requireRole();
  const { notifications } = await App.api('/notifications');
  await App.api('/notifications/read', { method: 'POST', body: {} });
  App.user.unread = 0; App.renderNav(location.hash.slice(2));
  return `<div class="wrap page" style="max-width:720px"><h1>Notifications</h1><p class="sub">Job matches, application updates and account messages.</p>
  <div class="card" style="padding:0">${notifications.length ? notifications.map(n => `<a href="${n.link || '#'}" class="notif ${n.is_read ? '' : 'unread'}"><span style="font-size:22px">${{ job_match: '✦', application_confirmed: '✅', status_update: '📣', verification: '🛡', expiry: '⏰' }[n.type] || '🔔'}</span><div class="grow"><b>${esc(n.title)}</b><p>${esc(n.body || '')}</p><span class="tiny muted">${ago(n.created_at)}</span></div></a>`).join('') : '<div class="empty"><b>No notifications yet</b>When a company updates your application or a matching job is published, it appears here.</div>'}</div></div>`;
});
App.route('settings', async () => {
  requireRole(); const u = App.user;
  return `<div class="wrap page" style="max-width:640px"><h1>Account settings</h1><p class="sub">Security, verification and your data rights.</p>
  <div class="card"><h3>Contact verification</h3><p class="small muted">Verified contact details are required before applications and WhatsApp alerts are enabled.</p>
  <div class="row"><span>${esc(u.email)} ${u.email_verified ? '<span class="chip ok">Verified</span>' : '<button class="btn btn-sm btn-light" data-action="verify" data-ch="email">Verify email</button>'}</span></div>
  <div class="row" style="margin-top:8px"><span>${esc(u.mobile || 'No mobile number')} ${u.mobile ? (u.mobile_verified ? '<span class="chip ok">Verified</span>' : '<button class="btn btn-sm btn-light" data-action="verify" data-ch="mobile">Verify mobile</button>') : ''}</span></div></div>
  <div class="card" style="margin-top:16px"><h3>Change password</h3><form data-submit="changePassword" style="margin-top:12px"><div class="field"><label>Current password</label><input type="password" name="current" required></div><div class="field"><label>New password</label><input type="password" name="next" minlength="8" required></div><button class="btn btn-purple">Update password</button></form></div>
  <div class="card" style="margin-top:16px"><h3>Your data</h3><p class="small muted">Download everything we hold about you, or delete your account. Applications already submitted may be retained where the law requires.</p><div class="row"><a class="btn btn-light" href="/api/auth/export">Download my data</a>${u.role === 'applicant' ? '<button class="btn btn-danger" data-action="deleteAccount">Delete account</button>' : ''}</div></div></div>`;
});
Actions.verify = async (_e, b) => { await App.api('/auth/verify/' + b.dataset.ch, { method: 'POST' }); toast(cap(b.dataset.ch) + ' verified (demo: a real code would be sent)'); await App.refreshUser(); App.render(); };
Actions.changePassword = async (_e, f) => { try { await App.api('/auth/password', { method: 'POST', body: formData(f) }); toast('Password updated'); f.reset(); } catch (e) { toast(e.message, true); } };
Actions.deleteAccount = async () => { if (await confirmBox('Delete your account?', 'This removes your profile, CV and preferences permanently.', 'Delete')) { await App.api('/auth/account', { method: 'DELETE' }); App.user = null; toast('Account deleted'); App.go('#/'); } };
