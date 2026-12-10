// Browser test: cover photos on recipe cards and the table view, and dragging
// ingredients into a new order. Runs on the LOCAL stack, like ui.e2e.mjs.
//
//   node supabase/tests/integration/covers-drag.e2e.mjs /tmp/weblocal [screenshot-dir]

import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const webRoot = process.argv[2] ?? '/tmp/weblocal';
const shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });
const status = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());

let failed = 0;
const check = (name, cond, detail) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && detail !== undefined ? `: ${detail}` : ''}`);
  if (!cond) failed++;
};

const types = { '.js': 'application/javascript', '.html': 'text/html', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const server = http
  .createServer((req, res) => {
    let p = join(webRoot, decodeURIComponent(req.url.split('?')[0]));
    if (!existsSync(p) || statSync(p).isDirectory()) p = join(webRoot, 'index.html');
    res.setHeader('Content-Type', types[extname(p)] ?? 'application/octet-stream');
    res.end(readFileSync(p));
  })
  .listen(8099);
const app = 'http://localhost:8099';

const client = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false } });
const email = `covers-${Date.now()}@test.local`;
const { data: signUp, error } = await client.auth.signUp({ email, password: 'test-password-123', options: { data: { display_name: 'Cora' } } });
if (error) throw error;
const uid = signUp.user.id;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });

/** A small food-coloured PNG, drawn in the browser so the test needs no image files. */
async function photo(hue) {
  const b64 = await page.evaluate((hue) => {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 320;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 480, 320);
    grad.addColorStop(0, `hsl(${hue}, 65%, 62%)`);
    grad.addColorStop(1, `hsl(${hue + 25}, 55%, 38%)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 480, 320);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `hsla(${hue + i * 9}, 70%, ${55 + (i % 3) * 10}%, 0.75)`;
      g.beginPath();
      g.arc(60 + ((i * 97) % 380), 50 + ((i * 61) % 230), 18 + (i % 4) * 9, 0, Math.PI * 2);
      g.fill();
    }
    return c.toDataURL('image/png').split(',')[1];
  }, hue);
  return Buffer.from(b64, 'base64');
}

async function recipe(title, minutes, hue, ingredients, visibility = 'private') {
  let cover_image_id;
  if (hue != null) {
    const path = `${uid}/${crypto.randomUUID()}.png`;
    const up = await client.storage.from('recipe-images').upload(path, await photo(hue), { contentType: 'image/png' });
    if (up.error) throw up.error;
    cover_image_id = crypto.randomUUID();
    const ins = await client.from('images').insert({ id: cover_image_id, uploaded_by: uid, storage_path: path, category: 'cover' });
    if (ins.error) throw ins.error;
  }
  const { data, error } = await client.rpc('save_recipe', {
    recipe: { title, total_minutes: minutes, visibility, ...(cover_image_id ? { cover_image_id } : {}) },
    ingredients: ingredients ?? [{ name: 'salt' }],
  });
  if (error) throw error;
  return data;
}

try {
  await page.goto(`${app}/sign-in`);
  await page.evaluate((s) => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), signUp.session);

  await recipe('Tomato Basil Pasta', 25, 2, undefined, 'public');
  await recipe('Lemon Herb Chicken', 45, 48);
  await recipe('Plain Rice', 20, null);
  const stewId = await recipe('Garden Stew', 60, 95, [
    { quantity: 1, unit: 'cup', name: 'carrots' },
    { quantity: 2, name: 'potatoes' },
    { quantity: 1, name: 'onion' },
    { section: 'Topping', name: 'parsley' },
  ]);

  // --- Covers on the home page cards ------------------------------------
  await page.goto(`${app}/`);
  await page.getByText('Garden Stew').first().waitFor();
  await page.waitForFunction(() => [...document.images].filter((i) => i.alt?.startsWith('Photo of') && i.complete && i.naturalWidth > 0).length >= 3, null, { timeout: 10000 });
  const homeAlts = await page.$$eval('img', (imgs) => imgs.map((i) => i.alt).filter((a) => a?.startsWith('Photo of')));
  check('home cards show the three covers', homeAlts.length === 3, homeAlts);
  check('a recipe with no cover keeps the placeholder', !homeAlts.includes('Photo of Plain Rice'));
  await shot('1-home-covers');

  // --- Table view thumbnails ---------------------------------------------
  await page.goto(`${app}/book/all`);
  await page.getByText('Garden Stew').first().waitFor();
  await page.getByRole('columnheader', { name: 'Total time' }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('[role=table] img').length >= 3, null, { timeout: 10000 });
  check('table rows show cover thumbnails', (await page.$$('[role=table] img')).length === 3);
  await shot('2-table-thumbs');

  // --- Drag ingredients ----------------------------------------------------
  await page.goto(`${app}/recipe/${stewId}/edit`);
  await page.getByLabel('Ingredient 1 name', { exact: true }).waitFor();
  const names = async () => {
    const out = [];
    for (let i = 1; i <= 5; i++) {
      const sub = page.getByLabel(`Subheading ${i}`, { exact: true });
      if (await sub.count()) out.push(`# ${await sub.inputValue()}`);
      else out.push(await page.getByLabel(`Ingredient ${i} name`, { exact: true }).inputValue());
    }
    return out;
  };
  check('starts in saved order', JSON.stringify(await names()) === JSON.stringify(['carrots', 'potatoes', 'onion', '# Topping', 'parsley']), await names());

  const handles = page.getByLabel('Drag to reorder');
  const dragTo = async (from, to, { hold } = {}) => {
    const a = await handles.nth(from).boundingBox();
    const b = await handles.nth(to).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    const endY = b.y + b.height / 2 + (to > from ? 6 : -6);
    for (let s = 1; s <= 12; s++) await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + ((endY - a.y - a.height / 2) * s) / 12);
    if (hold) await hold();
    await page.mouse.up();
  };

  // parsley (row 5) up to the top
  await dragTo(4, 0, { hold: () => shot('3-dragging') });
  check('dragging parsley to the top', JSON.stringify(await names()) === JSON.stringify(['parsley', 'carrots', 'potatoes', 'onion', '# Topping']), await names());
  // carrots (row 2) down below onion
  await dragTo(1, 3);
  check('dragging carrots below onion', JSON.stringify(await names()) === JSON.stringify(['parsley', 'potatoes', 'onion', 'carrots', '# Topping']), await names());
  // arrows still work
  await page.getByRole('button', { name: 'Move ingredient 1 down', exact: true }).click();
  check('arrow buttons still move rows', (await names())[1] === 'parsley', await names());
  await shot('4-after-drag');

  await page.getByText('Save changes').first().click();
  await page.waitForURL(new RegExp(`/recipe/${stewId}$`), { timeout: 15000 });
  const saved = await client.from('recipe_ingredients').select('position, section, name').eq('recipe_id', stewId).order('position');
  check('new order is saved', JSON.stringify(saved.data.map((r) => r.name)) === JSON.stringify(['potatoes', 'parsley', 'onion', 'carrots']), JSON.stringify(saved.data));

  // --- Phone width: covers and drag by touch -------------------------------
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p2 = await phone.newPage();
  p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(`${app}/sign-in`);
  await p2.evaluate((s) => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), signUp.session);
  await p2.goto(`${app}/`);
  await p2.getByText('Garden Stew').first().waitFor();
  await p2.waitForFunction(() => [...document.images].filter((i) => i.alt?.startsWith('Photo of') && i.complete && i.naturalWidth > 0).length >= 3, null, { timeout: 10000 });
  if (shots) await p2.screenshot({ path: join(shots, '5-phone-home.png') });
  await p2.goto(`${app}/recipe/${stewId}/edit`);
  await p2.getByLabel('Ingredient 1 name', { exact: true }).waitFor();
  const h = p2.getByLabel('Drag to reorder');
  await h.nth(1).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const a = await h.nth(0).boundingBox();
  const b = await h.nth(2).boundingBox();
  const cdp = await phone.newCDPSession(p2);
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: a.x + a.width / 2, y }] });
  const y0 = a.y + a.height / 2;
  const y1 = b.y + b.height / 2 + 6;
  await touch('touchStart', y0);
  for (let s = 1; s <= 12; s++) await touch('touchMove', y0 + ((y1 - y0) * s) / 12);
  await touch('touchEnd', y1);
  await p2.waitForTimeout(200);
  const first = await p2.getByLabel('Ingredient 1 name', { exact: true }).inputValue();
  const third = await p2.getByLabel('Ingredient 3 name', { exact: true }).inputValue();
  check('touch drag on a phone moves the row', first === 'parsley' && third === 'potatoes', `${first} / ${third}`);
  if (shots) await p2.screenshot({ path: join(shots, '6-phone-edit.png') });
  await phone.close();

  // --- Someone else's profile shows the public recipe's cover -------------
  const other = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false } });
  const { data: su2, error: e2 } = await other.auth.signUp({ email: `viewer-${Date.now()}@test.local`, password: 'test-password-123', options: { data: { display_name: 'Vic' } } });
  if (e2) throw e2;
  const viewer = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  viewer.on('pageerror', (e) => errors.push(e.message));
  await viewer.goto(`${app}/sign-in`);
  await viewer.evaluate((s) => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), su2.session);
  await viewer.goto(`${app}/user/${uid}`);
  await viewer.getByText('Tomato Basil Pasta').first().waitFor();
  await viewer
    .waitForFunction(() => [...document.images].some((i) => i.alt === 'Photo of Tomato Basil Pasta' && i.complete && i.naturalWidth > 0), null, { timeout: 10000 })
    .catch(() => {});
  const profileAlts = await viewer.$$eval('img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth > 0).map((i) => i.alt));
  check("another person's profile card shows the cover", profileAlts.includes('Photo of Tomato Basil Pasta'), profileAlts);
  if (shots) await viewer.screenshot({ path: join(shots, '7-other-profile.png') });

  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  console.log('FAIL', e.message);
  await shot('error');
  failed++;
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
