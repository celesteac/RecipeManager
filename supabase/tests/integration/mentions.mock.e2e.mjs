import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// Usernames and @mentions in the web build, with Supabase replaced by canned responses
// (no local stack needed). Build with EXPO_PUBLIC_SUPABASE_URL=https://fake.supabase.co, then:
//   node supabase/tests/integration/mentions.mock.e2e.mjs /tmp/web [screenshot dir]
const WEB = process.argv[2] ?? '/tmp/web';
const ME = 'c0000000-0000-4000-8000-000000000001';
const T1 = 'c0000000-0000-4000-8000-000000000002';
const T2 = 'c0000000-0000-4000-8000-000000000003';
const R1 = 'a0000000-0000-4000-8000-000000000001';
const R2 = 'a0000000-0000-4000-8000-000000000002';
const profiles = [
  { id: ME, username: 'celeste', display_name: 'Celeste', bio: null, created_at: '2026-12-01T00:00:00Z', default_visibility: 'friends' },
  { id: T1, username: 'test1', display_name: 'Test 1' },
  { id: T2, username: 'teresa_cooks', display_name: 'Teresa M.' },
];
const saved = [];
const recipe = (id, owner, title) => ({
  id, title, description: null, visibility: 'friends', source_url: null, prep_minutes: 10, cook_minutes: 15, total_minutes: 25,
  servings: '4', materials: null, instructions: 'Pat chicken dry.\nSear.', notes: null, nutrition: null, owner_id: owner,
  profiles: { display_name: profiles.find((p) => p.id === owner).display_name },
  recipe_ingredients: [{ position: 0, section: null, quantity: '1', unit: 'lb', name: 'chicken thighs', note: null }],
  recipe_images: [],
});
let kitchen = `@[${T1}] and Grandma`;

// static server with SPA fallback
const server = http.createServer((req, res) => {
  let p = path.join(WEB, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    const html = p.replace(/\/$/, '') + '.html';
    p = fs.existsSync(html) ? html : path.join(WEB, 'index.html');
  }
  const ext = path.extname(p);
  res.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png' }[ext] ?? 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(8123, r));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ME, exp: 4102444800, role: 'authenticated' })}.sig`;
const session = { access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800,
  user: { id: ME, email: 'celeste@example.com', user_metadata: { display_name: 'Celeste' }, aud: 'authenticated', role: 'authenticated' } };

function inList(q, key) {
  const m = q.get(key)?.match(/^in\.\((.*)\)$/);
  return m ? m[1].split(',').map((s) => s.replace(/"/g, '')) : null;
}

async function api(route) {
  const req = route.request();
  const url = new URL(req.url());
  const q = url.searchParams;
  const p = url.pathname;
  const one = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
  const send = (body, status = 200, headers = {}) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'content-range': '0-0/2', ...headers }, body: JSON.stringify(body) });
  const rows = (arr) => send(one ? arr[0] ?? null : arr);
  if (p.startsWith('/auth/v1/user')) return send(session.user);
  if (p === '/rest/v1/rpc/friend_list')
    return send([T1, T2].map((id) => { const x = profiles.find((p) => p.id === id); return { id, username: x.username, display_name: x.display_name, avatar_path: null, relationship: 'friend', since: '2026-12-02', recipe_count: 1 }; }));
  if (p === '/rest/v1/rpc/username_available') {
    const name = JSON.parse(req.postData() ?? '{}').name ?? q.get('name');
    return send(/^[a-z0-9_]{3,30}$/.test(name) && !profiles.some((x) => x.username === name && x.id !== ME));
  }
  if (p === '/rest/v1/rpc/save_recipe') { saved.push(JSON.parse(req.postData())); kitchen = saved.at(-1).recipe.from_kitchen_of; return send(R1); }
  if (p === '/rest/v1/profiles') {
    if (req.method() === 'PATCH') { const body = JSON.parse(req.postData()); Object.assign(profiles[0], body); return send(null, 204); }
    const ids = inList(q, 'id'), names = inList(q, 'username');
    if (ids) return rows(profiles.filter((x) => ids.includes(x.id)));
    if (names) return rows(profiles.filter((x) => names.includes(x.username)));
    if (q.get('id') === `eq.${ME}`) return rows([profiles[0]]);
    return rows(profiles);
  }
  if (p === '/rest/v1/recipes') {
    const id = q.get('id')?.slice(3);
    if (id === R1) return rows([recipe(R1, ME, 'Lemon Garlic Chicken')]);
    if (id === R2) return rows([recipe(R2, T1, 'Test 1 Pancakes')]);
    return rows([]);
  }
  if (p === '/rest/v1/recipe_metadata') {
    if (q.get('recipe_id') === `eq.${R1}`) return rows([{ is_favorite: false, from_kitchen_of: kitchen, recipe_tags: [] }]);
    if (q.get('recipe_id')) return rows([]);
    return rows([{ is_favorite: true, from_kitchen_of: kitchen, saved_at: '2026-12-03', recipes: { id: R1, title: 'Lemon Garlic Chicken', total_minutes: 25, servings: '4', visibility: 'friends', owner_id: ME, recipe_images: [] }, recipe_tags: [] }]);
  }
  return rows([]);
}

const browser = await chromium.launch();
const shots = process.argv[3] ?? '/tmp';
const results = [];
const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${ok ? '' : extra}`); };

async function newPage(signedIn = true, viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await ctx.route('https://fake.supabase.co/**', api);
  if (signedIn) await ctx.addInitScript((s) => localStorage.setItem('sb-fake-auth-token', JSON.stringify(s)), session);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => results.push('PAGEERROR ' + e.message));
  return page;
}

// 1. recipe page chip
let page = await newPage();
await page.goto(`http://localhost:8123/recipe/${R1}`);
await page.getByText('Lemon Garlic Chicken').first().waitFor();
await page.getByLabel("Test 1's profile").waitFor();
check('kitchen mention shows as a chip linking to the profile', (await page.getByLabel("Test 1's profile").getAttribute('href')) === `/user/${T1}`);
check('plain text after the chip stays', await page.getByText('Grandma').isVisible());
await page.getByLabel("Test 1's profile").hover();
await page.screenshot({ path: `${shots}/recipe-chip.png`, clip: { x: 0, y: 0, width: 1280, height: 330 } });

// 2. someone else's recipe: owner chip
await page.goto(`http://localhost:8123/recipe/${R2}`);
await page.getByText('Test 1 Pancakes').first().waitFor();
check('owner byline is a chip', (await page.getByLabel("Test 1's profile").count()) === 1);
await page.screenshot({ path: `${shots}/recipe-owner-chip.png`, clip: { x: 0, y: 0, width: 1280, height: 330 } });

// 3. edit: @ dropdown
await page.goto(`http://localhost:8123/recipe/${R1}/edit`);
const field = page.getByLabel('From the kitchen of');
await field.waitFor();
check('editing shows @username, not the id', (await field.inputValue()) === '@test1 and Grandma', await field.inputValue());
await field.click();
await field.press('End');
await field.pressSequentially(' and @te');
await page.getByText('YOUR FRIENDS', { exact: true }).waitFor();
check('dropdown lists matching friends', (await page.getByRole('option').count()) === 2);
await page.screenshot({ path: `${shots}/edit-dropdown.png`, fullPage: false });
await field.press('ArrowDown');
await field.press('Enter');
check('Enter picks the friend', (await field.inputValue()) === '@test1 and Grandma and @teresa_cooks ', await field.inputValue());
check('Enter did not leave the page', page.url().endsWith('/edit'));
await field.pressSequentially('@zz');
await field.press('Escape');
check('Escape closes the list and stays on the page', page.url().endsWith('/edit') && (await page.getByText('YOUR FRIENDS', { exact: true }).count()) === 0);
await field.fill('@test1 and @teresa_cooks and @nobody, email a@b.com');
await page.waitForTimeout(500);
await page.screenshot({ path: `${shots}/edit-highlight.png` });
await page.keyboard.press('Control+s');
await page.waitForTimeout(1500);
check('saved as mentions', saved.at(-1)?.recipe.from_kitchen_of === `@[${T1}] and @[${T2}] and @nobody, email a@b.com`, JSON.stringify(saved.at(-1)?.recipe.from_kitchen_of));

// 4. sign-up
page = await newPage(false);
await page.goto('http://localhost:8123/');
await page.getByText('Create one').or(page.getByText('Create an account')).first().click().catch(() => {});
await page.getByText('Create your account').waitFor({ timeout: 5000 }).catch(() => {});
const uname = page.getByLabel('Username');
await uname.fill('test1');
await page.getByText('@test1 is taken').waitFor();
check('taken username is flagged', true);
await uname.fill('Celeste_2');
await page.getByText('@celeste_2 is available').waitFor();
check('username lowercased and available', true);
await page.screenshot({ path: `${shots}/signup.png` });

// 5. settings
page = await newPage();
await page.goto('http://localhost:8123/settings');
await page.getByText('@celeste').waitFor();
await page.getByRole('button', { name: 'Change' }).click();
await page.getByLabel('Username').fill('celeste_cooks');
await page.getByText('@celeste_cooks is available').waitFor();
await page.screenshot({ path: `${shots}/settings.png` });
await page.getByText('Save', { exact: true }).click();
await page.getByText('Saved. Old mentions').waitFor();
check('username saved in settings', profiles[0].username === 'celeste_cooks');

console.log(results.join('\n'));
await browser.close();
server.close();
