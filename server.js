// Taste Around auth + static development server. Node 18+; credentials stay server-side.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = __dirname;
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
}
const PORT = Number(process.env.PORT || 3000);
const DEPLOYMENT_URL = process.env.APP_BASE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : `http://localhost:${PORT}`);
const APP_URL = DEPLOYMENT_URL.replace(/\/$/, '');
const DB_FILE = path.join(root, '.auth-store.json');
let requestState = null;
let challenges = new Map();
let pendingAccounts = new Map();
const attempts = new Map();
const scrypt = (password, salt) => new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, (e, key) => e ? reject(e) : resolve(key.toString('hex'))));
const randomToken = () => crypto.randomBytes(32).toString('base64url');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const emptyState = () => ({ users: [], sessions: {}, posts: [], follows: [], messages: [], groups: [], notifications: [], searches: {}, demoDismissed: false, challenges: {}, pendingAccounts: {} });
const normalizeState = value => { value ||= emptyState(); for (const [key, fallback] of Object.entries(emptyState())) if (value[key] === undefined) value[key] = fallback; return value; };
const db = () => {
  if (requestState) return requestState;
  let value;
  try { value = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { value = emptyState(); }
  return normalizeState(value);
};
const save = value => {
  if (requestState) { requestState = normalizeState(value); return; }
  fs.writeFileSync(DB_FILE, JSON.stringify(normalizeState(value), null, 2), { mode: 0o600 });
};
const redisConfig = () => ({
  url: process.env.UPSTASH_REDIS_REST_KV_REST_API_URL || process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '',
  token: process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || ''
});
async function redisCommand(command) {
  const { url, token } = redisConfig();
  if (!url || !token) throw Error('Vercel database is not configured. Add an Upstash Redis integration to this project.');
  const response = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(command) });
  const result = await response.json();
  if (!response.ok || result.error) throw Error('The Vercel database request failed. Check the Upstash Redis connection.');
  return result.result;
}
const stateKey = () => `taste-around:${process.env.VERCEL_ENV || 'production'}:state`;
const lockKey = () => `${stateKey()}:lock`;
async function withVercelState(req, res) {
  const requestUrl = new URL(req.url, APP_URL);
  if (req.method === 'GET' && VERCEL_READ_ONLY_ROUTES.has(requestUrl.pathname)) return handleVercelReadOnly(req, res, requestUrl);
  const lockToken = randomToken(), deadline = Date.now() + 50_000;
  let locked = false;
  while (Date.now() < deadline) {
    const acquired = await redisCommand(['SET', lockKey(), lockToken, 'NX', 'PX', 65_000]);
    if (acquired === 'OK') { locked = true; break; }
    await new Promise(resolve => setTimeout(resolve, 125 + Math.floor(Math.random() * 125)));
  }
  if (!locked) return json(res, 503, { error: 'The service is busy. Please try again shortly.' });
  try {
    const stored = await redisCommand(['GET', stateKey()]);
    requestState = normalizeState(stored ? JSON.parse(stored) : emptyState());
    challenges = new Map(Object.entries(requestState.challenges));
    pendingAccounts = new Map(Object.entries(requestState.pendingAccounts));
    await handle(req, res);
    requestState.challenges = Object.fromEntries(challenges);
    requestState.pendingAccounts = Object.fromEntries(pendingAccounts);
    await redisCommand(['SET', stateKey(), JSON.stringify(requestState)]);
  } finally {
    requestState = null;
    await redisCommand(['EVAL', 'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end', 1, lockKey(), lockToken]).catch(() => {});
  }
}
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const page = (res, status, title, body) => { res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(`<!doctype html><html lang="en" data-theme="light"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Taste Around</title><script>try{document.documentElement.dataset.theme=JSON.parse(localStorage.getItem('tv_theme'))||'light'}catch{}</script><style>*{box-sizing:border-box}body{margin:0;background:#e9eee9;color:#18372e;font:16px/1.55 system-ui;min-height:100vh;display:grid;place-items:center;padding:18px}.box{width:min(500px,100%);background:#fffefa;color:#25352f;padding:30px clamp(22px,6vw,38px);border:1px solid #d9dfd9;border-radius:20px;margin:auto;box-shadow:0 18px 55px #10261d24}.brand{display:flex;flex-direction:column;align-items:center;gap:4px;margin:0 auto 22px;color:#18372e;text-decoration:none;font:700 1.65rem Georgia,serif}.brand img{width:76px;height:76px;object-fit:contain;animation:chefTurn 1.1s cubic-bezier(.2,.8,.2,1) both}.brand b{color:#df7908}h1{color:#18372e;font:700 clamp(1.55rem,5vw,2rem)/1.2 Georgia,serif;margin:0 0 14px}.notice{padding:12px 14px;border-radius:11px;background:#f5e8cc;color:#60420e;margin:14px 0}p{margin:12px 0 18px}button{background:#df7908;color:white;border:0;border-radius:9px;padding:12px 20px;font:inherit;font-weight:700;cursor:pointer;margin:8px 8px 0 0}.no{background:#586a61}a{color:#a85400}@keyframes chefTurn{0%{opacity:0;transform:rotate(-24deg) scale(.75)}55%{opacity:1;transform:rotate(372deg) scale(1.08)}78%{transform:rotate(354deg) scale(1)}100%{transform:rotate(360deg) scale(1)}}html[data-theme="dark"] body{background:#111915;color:#e4ece7}html[data-theme="dark"] .box{background:#20342b;color:#e4ece7;border-color:#3c5549;box-shadow:0 18px 55px #0006}html[data-theme="dark"] h1,html[data-theme="dark"] .brand{color:#f0f3ed}html[data-theme="dark"] .notice{background:#46391f;color:#f7dfad;border:1px solid #67562c}html[data-theme="dark"] a{color:#f0b75c}@media(max-width:520px){body{padding:14px}.box{padding:24px 20px;border-radius:16px}.brand img{width:66px;height:66px}.brand{font-size:1.45rem;margin-bottom:18px}form button{width:100%;margin-right:0}}</style><main class="box"><a class="brand" href="/index.html"><img src="/assets/chef-mark-cream.png" alt="Taste Around chef"><span>Taste <b>Around</b></span></a><h1>${title}</h1>${body}</main><script>document.querySelector(".brand img").src=document.documentElement.dataset.theme==="dark"?"/assets/chef-mark-cream.png":"/assets/chef-mark.png"</script></html>`); };
const readBody = (req, limit = 20_000) => new Promise((resolve, reject) => { let raw = ''; req.on('data', chunk => { raw += chunk; if (raw.length > limit) { reject(Error('Request too large')); req.destroy(); } }); req.on('end', () => { try { resolve(req.headers['content-type']?.includes('application/x-www-form-urlencoded') ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw || '{}')); } catch { reject(Error('Invalid request')); } }); req.on('error', reject); });
const normalizeContact = contact => {
  const raw = String(contact || '').trim();
  if (raw.includes('@')) { const email = raw.toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Enter a valid email address.'); return { type: 'email', value: email }; }
  const phone = raw.replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw Error('Enter a phone number in international format, for example +8801XXXXXXXXX.');
  return { type: 'phone', value: phone };
};
const publicUser = u => ({ id: u.id, firstName: u.firstName, lastName: u.lastName, username: u.username, name: u.displayName || `${u.firstName} ${u.lastName}`.trim(), avatar: u.avatar || '', contact: u.contact });
function issueSession(res, user) {
  const raw = randomToken(), state = db(); state.sessions[digest(raw)] = { userId: user.id, expires: Date.now() + 30 * 86400_000 }; save(state);
  const secure = APP_URL.startsWith('https://') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `ta_session=${raw}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`);
}
function sessionUser(req) {
  const raw = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('ta_session='))?.slice(11);
  if (!raw) return null;
  const state = db(), session = state.sessions[digest(raw)];
  if (!session || session.expires < Date.now()) return null;
  return state.users.find(u => u.id === session.userId) || null;
}
const VERCEL_READ_ONLY_ROUTES = new Set(['/api/auth/session', '/api/social/profile', '/api/social/connections', '/api/social/notifications', '/api/social/messages', '/api/social/search']);
async function handleVercelReadOnly(req, res, url) {
  const stored = await redisCommand(['GET', stateKey()]);
  const state = normalizeState(stored ? JSON.parse(stored) : emptyState());
  const raw = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('ta_session='))?.slice(11);
  const session = raw ? state.sessions[digest(raw)] : null;
  const me = session && session.expires >= Date.now() ? state.users.find(u => u.id === session.userId) || null : null;
  if (url.pathname === '/api/auth/session') return json(res, 200, { user: me ? publicUser(me) : null });

  const profileData = u => ({ id: u.id, firstName: u.firstName, lastName: u.lastName, name: u.displayName || `${u.firstName} ${u.lastName}`.trim(), username: u.username, avatar: u.avatar || '', bio: u.bio || '' });
  if (!me && url.pathname !== '/api/social/search') return json(res, 401, { error: 'Please log in to use Taste Around community features.' });
  const mutual = id => state.follows.some(x => x.from === me.id && x.to === id) && state.follows.some(x => x.from === id && x.to === me.id);
  if (url.pathname === '/api/social/profile') {
    const username = url.searchParams.get('username');
    const profile = username ? state.users.find(u => u.username.toLowerCase() === username.toLowerCase()) : me;
    if (!profile) return json(res, 404, { error: 'Account not found.' });
    const profiles = new Map(state.users.map(u => [u.id, profileData(u)]));
    const posts = state.posts.filter(p => p.userId === profile.id).sort((a, b) => b.createdAt - a.createdAt).map(p => ({
      ...p,
      reactors: (p.likes || []).map(id => profiles.get(id)).filter(Boolean),
      viewers: (p.views || []).map(id => profiles.get(id)).filter(Boolean),
      comments: (p.comments || []).map(c => ({ ...c, author: profiles.get(c.userId) || { name: c.name || 'Member', username: '' }, replies: (c.replies || []).map(r => ({ ...r, author: profiles.get(r.userId) || { name: r.name || 'Member', username: '' } })) }))
    }));
    return json(res, 200, { profile: profileData(profile), posts, own: profile.id === me.id });
  }
  if (url.pathname === '/api/social/connections') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const users = state.users.filter(u => u.id !== me.id && `${u.firstName} ${u.lastName} ${u.username}`.toLowerCase().includes(q)).map(u => ({
      ...profileData(u), following: state.follows.some(x => x.from === me.id && x.to === u.id),
      followsBack: state.follows.some(x => x.from === u.id && x.to === me.id), mutual: mutual(u.id)
    }));
    return json(res, 200, { users });
  }
  if (url.pathname === '/api/social/notifications') {
    const users = new Map(state.users.map(u => [u.id, profileData(u)]));
    const notifications = state.notifications.filter(n => n.userId === me.id).slice(0, 50).map(n => ({
      ...n, fromUser: users.get(n.from),
      post: state.posts.find(p => p.id === n.postId) ? { text: state.posts.find(p => p.id === n.postId).text } : null
    }));
    return json(res, 200, { notifications });
  }
  if (url.pathname === '/api/social/messages') {
    const groupId = url.searchParams.get('group') || '', withUser = url.searchParams.get('with') || '';
    const profiles = new Map(state.users.map(u => [u.id, profileData(u)]));
    if (groupId) {
      const group = state.groups.find(g => g.id === groupId && g.members.includes(me.id));
      if (!group) return json(res, 404, { error: 'Group not found.' });
      const messages = state.messages.filter(m => m.groupId === groupId).map(m => ({ ...m, author: profiles.get(m.from) }));
      return json(res, 200, { messages, group: { ...group, members: group.members.map(id => profiles.get(id)).filter(Boolean) } });
    }
    if (withUser) {
      const target = state.users.find(u => u.username.toLowerCase() === withUser.toLowerCase());
      if (!target || !mutual(target.id)) return json(res, 403, { error: 'Messaging is available after you follow each other.' });
      const messages = state.messages.filter(m => !m.groupId && ((m.from === me.id && m.to === target.id) || (m.from === target.id && m.to === me.id))).map(m => ({ ...m, author: profiles.get(m.from) }));
      return json(res, 200, { messages, withUser: profileData(target) });
    }
    const ids = new Set(state.messages.filter(m => !m.groupId && (m.from === me.id || m.to === me.id)).map(m => m.from === me.id ? m.to : m.from));
    const direct = [...ids].filter(mutual).map(id => ({ type: 'direct', ...profileData(state.users.find(u => u.id === id)) }));
    const groups = state.groups.filter(g => g.members.includes(me.id)).map(g => ({ type: 'group', id: g.id, name: g.name, members: g.members.map(id => profiles.get(id)).filter(Boolean) }));
    return json(res, 200, { conversations: [...direct, ...groups] });
  }
  if (url.pathname === '/api/social/search') return json(res, 200, { searches: state.searches });
  return json(res, 404, { error: 'Not found' });
}
function hitLimit(req) {
  const ip = req.socket.remoteAddress || 'local', now = Date.now(), values = (attempts.get(ip) || []).filter(t => now - t < 10 * 60_000);
  if (values.length >= 30) return true;
  values.push(now); attempts.set(ip, values); return false;
}
async function sendEmail(to, subject, html) {
  const sender = process.env.UNOSEND_FROM || process.env.UNOSEND_FROM_EMAIL || '';
  const parsedSender = sender.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
  const from = parsedSender ? { name: parsedSender[1].replace(/^['"]|['"]$/g, '') || 'Taste Around', address: parsedSender[2].trim() } : { name: process.env.UNOSEND_FROM_NAME || 'Taste Around', address: sender.trim() };
  if (!process.env.UNOSEND_API_KEY || !from.address) throw Error('Email is not configured yet. Add UNOSEND_API_KEY and UNOSEND_FROM in .env.');
  const senderDomain = from.address.split('@').at(-1)?.toLowerCase();
  if (['gmail.com','yahoo.com','outlook.com','hotmail.com'].includes(senderDomain)) throw Error('Unosend requires a sender address from a domain you have verified. A personal Gmail address cannot be used as the sender.');
  const fromValue = parsedSender ? `${from.name} <${from.address}>` : from.address;
  const response = await fetch('https://api.unosend.co/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.UNOSEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: fromValue, to: [to], subject, html }) });
  if (!response.ok) {
    const raw = await response.text(); let detail = '';
    try { const data = JSON.parse(raw); detail = data.message || data.error?.message || data.error || ''; } catch {}
    throw Error(`Unosend rejected the email (${response.status}). ${String(detail).slice(0, 220) || 'Check your API key and verified sender domain.'}`);
  }
}
async function sendSms(to, body) {
  void to; void body;
  throw Error('Abstract Phone Validation checks whether a phone number is valid; it does not send SMS or OTP codes. Add a separate SMS delivery provider before using phone verification. Your Abstract key was not sent to TextBee.');
}
const htmlEscape = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const decisionLink = token => `${APP_URL}/auth/decision?token=${encodeURIComponent(token)}`;
const confirmLink = token => `${APP_URL}/auth/confirm?token=${encodeURIComponent(token)}`;

async function handleApi(req, res, url) {
  const state = db();
  if (url.pathname === '/api/auth/session' && req.method === 'GET') { const u = sessionUser(req); return json(res, 200, { user: u ? publicUser(u) : null }); }
  if (url.pathname === '/api/auth/logout' && req.method === 'POST') { const raw = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('ta_session='))?.slice(11); if (raw) { delete state.sessions[digest(raw)]; save(state); } res.setHeader('Set-Cookie', 'ta_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'); return json(res, 200, { ok: true }); }
  if (url.pathname.startsWith('/api/social/')) {
    const session = sessionUser(req), me = session ? state.users.find(u => u.id === session.id) : null; if (!me && !(url.pathname === '/api/social/posts' && req.method === 'GET') && !(url.pathname === '/api/social/search' && req.method === 'GET')) return json(res, 401, { error: 'Please log in to use Taste Around community features.' });
    const publicProfile = u => ({ id: u.id, firstName: u.firstName, lastName: u.lastName, name: u.displayName || `${u.firstName} ${u.lastName}`.trim(), username: u.username, avatar: u.avatar || '', bio: u.bio || '' });
    const mutual = id => state.follows.some(x => x.from === me.id && x.to === id) && state.follows.some(x => x.from === id && x.to === me.id);
    if (url.pathname === '/api/social/posts' && req.method === 'GET') {
      const users = new Map(state.users.map(u => [u.id, publicProfile(u)]));
      let viewChanged = false; if (me) for (const post of state.posts) { post.views ||= []; if (!post.views.includes(me.id)) { post.views.push(me.id); viewChanged = true; } } if (viewChanged) save(state);
      const posts = state.posts.map(p => ({ ...p, author: users.get(p.userId) || { name: 'Taste Around member', username: '' }, tagged: (p.tags || []).map(id => users.get(id)).filter(Boolean), reactors: (p.likes || []).map(id => users.get(id)).filter(Boolean), viewCount: (p.views || []).length, mutual: me ? (p.userId === me.id || mutual(p.userId)) : false, liked: me ? (p.likes || []).includes(me.id) : false, following: me ? state.follows.some(x => x.from === me.id && x.to === p.userId) : false, followsBack: me ? state.follows.some(x => x.from === p.userId && x.to === me.id) : false }));
      const demos = !state.demoDismissed && state.users.length <= 1 && posts.length === 0 ? [
        { id: 'demo-1', demo: true, author: { name: 'Nadia Rahman', username: 'nadia_foods' }, text: 'The tamarind water makes or breaks fuchka. Sweet, sour, and spicy – balance is everything!', foodName: 'Fuchka', category: 'Food discovery', likes: [], comments: [] },
        { id: 'demo-2', demo: true, author: { name: 'Kenji Mori', username: 'kenji_cooks' }, text: 'For crisp takoyaki, let the batter overflow the pan before turning each ball.', foodName: 'Takoyaki', category: 'Cooking tip', likes: [], comments: [] }
      ] : [];
      posts.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return json(res, 200, { posts: [...posts, ...demos], demo: demos.length > 0 });
    }
    if (url.pathname === '/api/social/profile' && req.method === 'GET') { const username = url.searchParams.get('username'), profile = username ? state.users.find(u => u.username.toLowerCase() === username.toLowerCase()) : me; if (!profile) return json(res, 404, { error: 'Account not found.' }); const profiles = new Map(state.users.map(u => [u.id, publicProfile(u)])); const posts = state.posts.filter(p => p.userId === profile.id).sort((a,b) => b.createdAt-a.createdAt).map(p => ({ ...p, reactors: (p.likes||[]).map(id=>profiles.get(id)).filter(Boolean), viewers: (p.views||[]).map(id=>profiles.get(id)).filter(Boolean), comments: (p.comments||[]).map(c=>({...c,author:profiles.get(c.userId)||{name:c.name||'Member',username:''},replies:(c.replies||[]).map(r=>({...r,author:profiles.get(r.userId)||{name:r.name||'Member',username:''}}))})) })); return json(res, 200, { profile: publicProfile(profile), posts, own: profile.id===me.id }); }
    if (url.pathname === '/api/social/profile' && req.method === 'PATCH') { const b = await readBody(req, 1_500_000); const name = String(b.name || '').trim(); if (name.length < 1 || name.length > 120 || String(b.bio || '').length > 240 || (b.avatar && (!String(b.avatar).startsWith('data:image/') || String(b.avatar).length > 1_400_000))) return json(res, 400, { error: 'Check your display name, short bio, or profile image size.' }); me.displayName = name; me.bio = String(b.bio || '').trim(); if (b.avatar) me.avatar = b.avatar; save(state); return json(res, 200, { profile: publicProfile(me) }); }
    if (url.pathname === '/api/social/posts' && req.method === 'POST') { const b = await readBody(req, 2_500_000); const text = String(b.text || '').trim(); if ((!text && !b.image) || text.length > 2000 || (b.image && (!String(b.image).startsWith('data:image/') || String(b.image).length > 2_200_000))) return json(res, 400, { error: 'Write up to 2,000 characters or attach an image under 1.5 MB.' }); const post = { id: crypto.randomUUID(), userId: me.id, text, image: b.image || '', foodId: String(b.foodId || ''), category: String(b.category || 'Food discovery'), tags: Array.isArray(b.tags) ? b.tags.filter(id => mutual(id)).slice(0, 10) : [], likes: [], comments: [], createdAt: Date.now() }; state.posts.unshift(post); state.demoDismissed = true; for (const id of post.tags) state.notifications.unshift({ id: crypto.randomUUID(), userId: id, type: 'tag', from: me.id, postId: post.id, createdAt: Date.now(), read: false }); save(state); return json(res, 201, { post }); }
    if (url.pathname === '/api/social/connections' && req.method === 'GET') { const q = (url.searchParams.get('q') || '').toLowerCase(); const users = state.users.filter(u => u.id !== me.id && `${u.firstName} ${u.lastName} ${u.username}`.toLowerCase().includes(q)).map(u => ({ ...publicProfile(u), following: state.follows.some(x => x.from === me.id && x.to === u.id), followsBack: state.follows.some(x => x.from === u.id && x.to === me.id), mutual: mutual(u.id) })); return json(res, 200, { users }); }
    if (url.pathname === '/api/social/follow' && req.method === 'POST') { const b = await readBody(req); const target = state.users.find(u => u.username.toLowerCase() === String(b.username || '').toLowerCase()); if (!target || target.id === me.id) return json(res, 404, { error: 'Account not found.' }); const i = state.follows.findIndex(x => x.from === me.id && x.to === target.id); if (i >= 0) state.follows.splice(i, 1); else { state.follows.push({ from: me.id, to: target.id, createdAt: Date.now() }); state.notifications.unshift({ id: crypto.randomUUID(), userId: target.id, type: 'follow', from: me.id, createdAt: Date.now(), read: false }); } save(state); return json(res, 200, { following: i < 0, mutual: mutual(target.id) }); }
    if (url.pathname === '/api/social/notifications' && req.method === 'GET') { const users = new Map(state.users.map(u => [u.id, publicProfile(u)])); const notifications = state.notifications.filter(n => n.userId === me.id).slice(0, 50).map(n => ({ ...n, fromUser: users.get(n.from), post: state.posts.find(p=>p.id===n.postId) ? {text:state.posts.find(p=>p.id===n.postId).text} : null })); return json(res, 200, { notifications }); }
    if (url.pathname === '/api/social/notifications/read' && req.method === 'POST') { state.notifications.filter(n => n.userId === me.id).forEach(n => { n.read = true; }); save(state); return json(res, 200, { ok: true }); }
    if (url.pathname === '/api/social/posts/action' && req.method === 'POST') { const b = await readBody(req); const post = state.posts.find(p => p.id === b.id); if (!post) return json(res, 404, { error: 'Post not found.' }); const actor = publicProfile(me); if (b.action === 'like') { post.likes ||= []; const i = post.likes.indexOf(me.id); if (i < 0) { post.likes.push(me.id); if(post.userId!==me.id)state.notifications.unshift({id:crypto.randomUUID(),userId:post.userId,from:me.id,type:'like',postId:post.id,createdAt:Date.now(),read:false}); } else post.likes.splice(i, 1); } else if (b.action === 'comment') { const text = String(b.text || '').trim(); if (!text || text.length > 500) return json(res, 400, { error: 'Write a comment under 500 characters.' }); post.comments ||= []; post.comments.push({ id:crypto.randomUUID(),userId:me.id, name: actor.name, text, replies:[], createdAt: Date.now() }); if(post.userId!==me.id)state.notifications.unshift({id:crypto.randomUUID(),userId:post.userId,from:me.id,type:'comment',postId:post.id,createdAt:Date.now(),read:false}); } else if (b.action === 'reply') { const text=String(b.text||'').trim(),comment=post.comments?.[Number(b.commentIndex)];if(!comment||!text||text.length>500)return json(res,400,{error:'Write a reply under 500 characters.'});comment.replies||=[];comment.replies.push({id:crypto.randomUUID(),userId:me.id,name:actor.name,text,createdAt:Date.now()});if(post.userId!==me.id)state.notifications.unshift({id:crypto.randomUUID(),userId:post.userId,from:me.id,type:'comment',postId:post.id,createdAt:Date.now(),read:false}); } else return json(res, 400, { error: 'Unsupported action.' }); save(state); return json(res, 200, { ok: true }); }
    if (url.pathname === '/api/social/groups' && req.method === 'POST') { const b=await readBody(req),name=String(b.name||'').trim(),handles=[...new Set((Array.isArray(b.usernames)?b.usernames:[]).map(x=>String(x).replace(/^@/,'')))],members=handles.map(h=>state.users.find(u=>u.username.toLowerCase()===h.toLowerCase())); if(name.length<1||name.length>80||handles.length<2||members.some(x=>!x||!mutual(x.id)))return json(res,400,{error:'Choose a group name and at least two people who mutually follow you.'});const group={id:crypto.randomUUID(),name,members:[me.id,...members.map(x=>x.id)],createdAt:Date.now()};state.groups.push(group);save(state);return json(res,201,{group:{...group,members:group.members.map(id=>publicProfile(state.users.find(u=>u.id===id)))}}); }
    if (url.pathname === '/api/social/messages' && req.method === 'GET') { const groupId=url.searchParams.get('group')||'',withUser=url.searchParams.get('with')||'',profiles=new Map(state.users.map(u=>[u.id,publicProfile(u)]));if(groupId){const group=state.groups.find(g=>g.id===groupId&&g.members.includes(me.id));if(!group)return json(res,404,{error:'Group not found.'});const messages=state.messages.filter(m=>m.groupId===groupId).map(m=>({...m,author:profiles.get(m.from)}));return json(res,200,{messages,group:{...group,members:group.members.map(id=>profiles.get(id)).filter(Boolean)}})}if(withUser){const target=state.users.find(u=>u.username.toLowerCase()===withUser.toLowerCase());if(!target||!mutual(target.id))return json(res,403,{error:'Messaging is available after you follow each other.'});const messages=state.messages.filter(m=>!m.groupId&&((m.from===me.id&&m.to===target.id)||(m.from===target.id&&m.to===me.id))).map(m=>({...m,author:profiles.get(m.from)}));return json(res,200,{messages,withUser:publicProfile(target)})}const ids=new Set(state.messages.filter(m=>!m.groupId&&(m.from===me.id||m.to===me.id)).map(m=>m.from===me.id?m.to:m.from));const direct=[...ids].filter(mutual).map(id=>({type:'direct',...publicProfile(state.users.find(u=>u.id===id))}));const groups=state.groups.filter(g=>g.members.includes(me.id)).map(g=>({type:'group',id:g.id,name:g.name,members:g.members.map(id=>profiles.get(id)).filter(Boolean)}));return json(res,200,{conversations:[...direct,...groups]}); }
    if (url.pathname === '/api/social/messages' && req.method === 'POST') { const b=await readBody(req,8_000_000),text=String(b.text||'').trim(),attachment=b.attachment;if((!text&&!attachment)||text.length>2000)return json(res,400,{error:'Add a message or attachment.'});if(attachment&&(!String(attachment.data||'').startsWith('data:')||String(attachment.data).length>6_500_000||!String(attachment.name||'').trim()||String(attachment.name).length>180))return json(res,400,{error:'Attachment is invalid or larger than 5 MB.'});let record;if(b.groupId){const group=state.groups.find(g=>g.id===b.groupId&&g.members.includes(me.id));if(!group)return json(res,403,{error:'You are not a member of this group.'});record={id:crypto.randomUUID(),groupId:group.id,from:me.id,text,attachment:attachment||null,createdAt:Date.now()};for(const id of group.members.filter(id=>id!==me.id))state.notifications.unshift({id:crypto.randomUUID(),userId:id,type:'message',from:me.id,groupId:group.id,createdAt:Date.now(),read:false})}else{const target=state.users.find(u=>u.username.toLowerCase()===String(b.username||'').toLowerCase());if(!target||!mutual(target.id))return json(res,403,{error:'You can message only accounts that follow you back.'});record={id:crypto.randomUUID(),from:me.id,to:target.id,text,attachment:attachment||null,createdAt:Date.now()};state.notifications.unshift({id:crypto.randomUUID(),userId:target.id,type:'message',from:me.id,username:me.username,createdAt:Date.now(),read:false})}state.messages.push(record);save(state);return json(res,201,{ok:true}); }
    if (url.pathname === '/api/social/search' && req.method === 'POST') { const b = await readBody(req); const id = String(b.country || ''); if (id) { state.searches[id] = (state.searches[id] || 0) + 1; save(state); } return json(res, 200, { searches: state.searches }); }
    if (url.pathname === '/api/social/search' && req.method === 'GET') return json(res, 200, { searches: state.searches });
    if (url.pathname === '/api/social/account' && req.method === 'DELETE') { state.users = state.users.filter(u => u.id !== me.id); state.posts = state.posts.filter(p => p.userId !== me.id); state.follows = state.follows.filter(x => x.from !== me.id && x.to !== me.id); state.messages = state.messages.filter(x => x.from !== me.id && x.to !== me.id && !state.groups.some(g => g.id === x.groupId && g.members.includes(me.id))); state.groups = state.groups.filter(g => { g.members = g.members.filter(id => id !== me.id); return g.members.length > 1; }); state.notifications = state.notifications.filter(x => x.userId !== me.id && x.from !== me.id); for (const [k,v] of Object.entries(state.sessions)) if (v.userId === me.id) delete state.sessions[k]; save(state); res.setHeader('Set-Cookie', 'ta_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'); return json(res, 200, { ok: true }); }
    return json(res, 404, { error: 'Not found' });
  }
  if (!url.pathname.startsWith('/api/auth/')) return json(res, 404, { error: 'Not found' });
  if (hitLimit(req)) return json(res, 429, { error: 'Too many attempts. Please wait a few minutes.' });
  const body = await readBody(req);
  if (url.pathname === '/api/auth/signup/start' && req.method === 'POST') {
    const contact = normalizeContact(body.contact);
    if (state.users.some(u => u.contact.value === contact.value)) return json(res, 409, { error: 'An account already uses this email or phone. Please log in.' });
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0'), key = randomToken();
    if (contact.type === 'email') await sendEmail(contact.value, 'Your Taste Around verification code', `<p>Your Taste Around verification code is:</p><h1>${code}</h1><p>It expires in 10 minutes. If you did not request this, ignore this message.</p>`);
    else await sendSms(contact.value, `Taste Around verification code: ${code}. It expires in 10 minutes. If you did not request this, ignore this message.`);
    challenges.set(key, { contact, code, expires: Date.now() + 10 * 60_000, verified: false });
    return json(res, 200, { ticket: key, message: `Verification code sent to ${contact.type === 'email' ? 'your email' : 'your phone'}.` });
  }
  if (url.pathname === '/api/auth/signup/verify' && req.method === 'POST') {
    const c = challenges.get(String(body.ticket || ''));
    if (!c || c.expires < Date.now()) return json(res, 400, { error: 'That code expired. Start again to get a new one.' });
    const valid = String(body.code || '') === c.code;
    if (!valid) return json(res, 400, { error: 'That code is not correct. Please check and try again.' });
    c.verified = true; return json(res, 200, { ok: true });
  }
  if (url.pathname === '/api/auth/signup/create' && req.method === 'POST') {
    const c = challenges.get(String(body.ticket || ''));
    if (!c?.verified || c.expires < Date.now()) return json(res, 400, { error: 'Verify your contact first.' });
    const firstName = String(body.firstName || '').trim(), lastName = String(body.lastName || '').trim(), username = String(body.username || '').trim();
    if (firstName.length < 1 || firstName.length > 60 || lastName.length > 60 || !/^[\p{L}\p{N}_.-]{3,24}$/u.test(username)) return json(res, 400, { error: 'Enter your first name and a username of 3–24 letters, numbers, dots, dashes or underscores.' });
    if (state.users.some(u => u.username.toLowerCase() === username.toLowerCase())) return json(res, 409, { error: 'That username is already taken.' });
    if (String(body.password || '').length < 10) return json(res, 400, { error: 'Use a password with at least 10 characters.' });
    const salt = crypto.randomBytes(16).toString('hex'), passwordHash = await scrypt(body.password, salt), confirmToken = randomToken();
    const user = { id: crypto.randomUUID(), firstName, lastName, username, contact: c.contact, passwordHash, salt, confirmed: false, createdAt: Date.now() };
    pendingAccounts.set(digest(confirmToken), { user, expires: Date.now() + 24 * 3600_000 }); challenges.delete(String(body.ticket));
    const link = confirmLink(confirmToken), name = htmlEscape(firstName);
    if (c.contact.type === 'email') await sendEmail(c.contact.value, 'Confirm your Taste Around account', `<p>Hi ${name},</p><p>Tap below to confirm your account and sign in.</p><p><a href="${link}">Confirm account</a></p><p>This link expires in 24 hours.</p>`);
    else await sendSms(c.contact.value, `Taste Around: confirm your account here: ${link} (link expires in 24 hours)`);
    return json(res, 200, { ok: true, message: `Account created. Check ${c.contact.type === 'email' ? 'your email' : 'your phone'} for the confirmation link.` });
  }
  if (url.pathname === '/api/auth/login/start' && req.method === 'POST') {
    const contact = normalizeContact(body.contact), user = state.users.find(u => u.contact.value === contact.value);
    if (!user || !user.confirmed) return json(res, 401, { error: 'We could not sign in with those details. Check your account and password.' });
    const attempt = await scrypt(String(body.password || ''), user.salt);
    if (!crypto.timingSafeEqual(Buffer.from(attempt, 'hex'), Buffer.from(user.passwordHash, 'hex'))) return json(res, 401, { error: 'We could not sign in with those details. Check your account and password.' });
    const token = randomToken(), key = digest(token); challenges.set(key, { kind: 'login', userId: user.id, expires: Date.now() + 15 * 60_000 });
    const link = decisionLink(token), name = htmlEscape(user.firstName);
    if (contact.type === 'email') await sendEmail(contact.value, 'Was this you? Taste Around sign-in request', `<p>Hi ${name}, a sign-in was requested for your Taste Around account.</p><p><a href="${link}">Review this sign-in</a></p><p>You will be asked to confirm Yes or No. If this was not you, choose No.</p>`);
    else await sendSms(contact.value, `Taste Around sign-in request. Review and choose Yes or No: ${link}`);
    return json(res, 200, { ok: true, message: `Sign-in check sent to ${contact.type === 'email' ? 'your email' : 'your phone'}. Open it and choose Yes to continue.` });
  }
  return json(res, 404, { error: 'Not found' });
}

async function handle(req, res) {
  const url = new URL(req.url, APP_URL);
  if (url.pathname.startsWith('/api/auth-pages/')) url.pathname = `/auth/${url.pathname.slice('/api/auth-pages/'.length)}`;
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (url.pathname === '/auth/decision' && req.method === 'GET') {
      const token = url.searchParams.get('token') || '', c = challenges.get(digest(token));
      if (!c || c.kind !== 'login' || c.expires < Date.now()) return page(res, 410, 'Sign-in link expired', '<p>Return to Taste Around and try signing in again.</p><a href="/login.html">Back to sign in</a>');
      return page(res, 200, 'Was this you?', `<p>Someone tried to sign in to Taste Around. Choose whether to continue.</p><form method="post" action="/auth/decision"><input type="hidden" name="token" value="${htmlEscape(token)}"><button name="choice" value="yes">Yes, this was me</button><button class="no" name="choice" value="no">No, deny sign-in</button></form>`);
    }
    if (url.pathname === '/auth/decision' && req.method === 'POST') {
      const b = await readBody(req), key = digest(String(b.token || '')), c = challenges.get(key), state = db();
      if (!c || c.kind !== 'login' || c.expires < Date.now()) return page(res, 410, 'Sign-in link expired', '<p>Please try signing in again.</p>');
      challenges.delete(key);
      if (b.choice !== 'yes') return page(res, 200, 'Sign-in denied', '<p>This sign-in request was denied. Your account was not opened.</p><a href="/login.html">Back to Taste Around</a>');
      const user = state.users.find(u => u.id === c.userId); if (!user) return page(res, 404, 'Account not found', '<p>Please sign in again.</p>');
      issueSession(res, user); res.writeHead(303, { location: '/index.html?welcome=1' }); return res.end();
    }
    if (url.pathname === '/auth/confirm' && req.method === 'GET') {
      const token = url.searchParams.get('token') || '', c = pendingAccounts.get(digest(token));
      if (!c || c.expires < Date.now()) return page(res, 410, 'Confirmation link expired', '<p>Ask for a new confirmation link by creating your account again.</p><a href="/login.html?mode=signup">Back to sign up</a>');
      return page(res, 200, 'Confirm your account', '<p>Finish creating your Taste Around account and open your dashboard.</p><form id="confirm" method="post" action="/auth/confirm"><input type="hidden" name="token" value="' + htmlEscape(token) + '"><button>Confirm account</button></form><script>document.getElementById("confirm").requestSubmit()</script>');
    }
    if (url.pathname === '/auth/confirm' && req.method === 'POST') {
      const b = await readBody(req), key = digest(String(b.token || '')), pending = pendingAccounts.get(key);
      if (!pending || pending.expires < Date.now()) return page(res, 410, 'Confirmation link expired', '<p>Please create your account again.</p>');
      const state = db(), u = pending.user; if (state.users.some(x => x.contact.value === u.contact.value || x.username.toLowerCase() === u.username.toLowerCase())) return page(res, 409, 'Account already exists', '<p>Try logging in with your account.</p><a href="/login.html">Log in</a>');
      u.confirmed = true; state.users.push(u); pendingAccounts.delete(key); save(state); issueSession(res, u); res.writeHead(303, { location: '/index.html?welcome=1' }); return res.end();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' });
    let pathname = decodeURIComponent(url.pathname); if (pathname === '/') pathname = '/index.html';
    if (pathname.split('/').some(part => part.startsWith('.'))) return json(res, 404, { error: 'Not found' });
    const file = path.resolve(root, `.${pathname}`); if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return json(res, 404, { error: 'Not found' });
    const type = ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4' })[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=300' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  } catch (error) { console.error(error); if (!res.headersSent) json(res, 400, { error: error.message || 'Request failed.' }); else res.end(); }
}
async function vercelHandler(req, res) {
  try { await withVercelState(req, res); }
  catch (error) {
    console.error(error);
    if (!res.headersSent) json(res, 503, { error: 'The service is temporarily unavailable. Check the Vercel database configuration and try again.' });
    else res.end();
  }
}

if (require.main === module) {
  http.createServer(handle).listen(PORT, () => {
    console.log(`Taste Around is running at http://localhost:${PORT}`);
    console.log(`Unosend configured: ${Boolean(process.env.UNOSEND_API_KEY && (process.env.UNOSEND_FROM || process.env.UNOSEND_FROM_EMAIL))}`);
    console.log('SMS delivery provider: not configured (Abstract Phone Validation does not send SMS).');
  });
}

module.exports = { handle, vercelHandler };
