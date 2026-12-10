// Browser test of recipe books worked out in SQL (feature 3, part 1), on the LOCAL stack.
//
//   npx supabase start
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_ANON_KEY=<local anon key> \
//     npx expo export --platform web --output-dir /tmp/weblocal
//   node supabase/tests/integration/books.e2e.mjs /tmp/weblocal [screenshot-dir]
//
// One throwaway user with four recipes, a smart book and a collection
// made through the API (the pages to make books come in a later PR).

import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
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

const admin = createClient(status.API_URL, status.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const run = Date.now();
const c = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false } });
const { data: signUp, error: signUpError } = await c.auth.signUp({
  email: `books-${run}@test.local`,
  password: 'test-password-123',
  options: { data: { display_name: 'Bea' } },
});
if (signUpError) throw signUpError;
await admin.from('profiles').update({ username: `bea${run % 100000}` }).eq('id', signUp.user.id);
const bea = createClient(status.API_URL, status.ANON_KEY, {
  auth: { persistSession: false },
  global: { headers: { Authorization: `Bearer ${signUp.session.access_token}` } },
});

const { data: tags } = await bea.from('tags').select('id, name');
const tagIds = (...names) => tags.filter((t) => names.includes(t.name)).map((t) => t.id);
const save = async (recipe, ingredients, tagNames) => {
  const { data, error } = await bea.rpc('save_recipe', { recipe, ingredients, tag_ids: tagIds(...tagNames) });
  if (error) throw error;
  return data;
};
const soup = await save({ title: 'Tomato Soup', total_minutes: 30 }, [{ name: 'tomatoes' }], ['Dinner']);
const tacos = await save({ title: 'Chicken Tacos', total_minutes: 25 }, [{ name: 'chicken thighs' }], ['Dinner']);
await save({ title: 'Slow Roast', total_minutes: 240 }, [{ name: 'beef' }], ['Dinner']);
const cookies = await save({ title: 'Peanut Cookies', total_minutes: 45 }, [{ name: 'peanut butter' }], ['Dessert']);
await bea.from('recipe_metadata').update({ made_it: true }).eq('recipe_id', soup);

const { data: smart, error: smartError } = await bea
  .from('recipe_books')
  .insert({ owner_id: signUp.user.id, name: 'Quick dinners to try', kind: 'smart', filter: { tags: ['dinner'], total_minutes: { max: 30 }, made_it: false } })
  .select('id, visibility')
  .single();
if (smartError) throw smartError;
check('a new book starts private', smart.visibility === 'private', smart.visibility);
const { data: party } = await bea.from('recipe_books').insert({ owner_id: signUp.user.id, name: 'Party', kind: 'collection' }).select('id').single();
await bea.from('recipe_book_recipes').insert([
  { book_id: party.id, recipe_id: cookies, position: 0 },
  { book_id: party.id, recipe_id: tacos, position: 1 },
]);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((s) => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), signUp.session);
const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });

try {
  // --- Home: only my own books, with counts from the database ----------
  await page.goto(app);
  await page.getByText('Quick dinners to try').first().waitFor();
  check('no built-in sample books', (await page.getByText('Weeknight Dinners').count()) === 0 && (await page.getByText('Grandma’s Kitchen').count()) === 0 && (await page.getByText("Grandma's Kitchen").count()) === 0);
  check('smart book count', (await page.getByText(/1 recipe · tag includes dinner/).count()) > 0);
  check('collection count', (await page.getByText(/2 recipes · collection/).count()) > 0);
  await shot('books-home');

  // --- Smart book page --------------------------------------------------
  await page.goto(`${app}/book/${smart.id}`);
  await page.getByRole('heading', { name: 'Quick dinners to try' }).waitFor();
  await page.getByText('Chicken Tacos').first().waitFor();
  check('smart book lists the matching recipe', true);
  check('smart book leaves out the made one and the slow one',
    (await page.getByText('Tomato Soup').count()) === 0 && (await page.getByText('Slow Roast').count()) === 0);
  check('rules show on the filter bar',
    (await page.getByText('tag includes dinner').count()) === 1 && (await page.getByText('total time ≤ 30 min').count()) === 1 &&
      (await page.getByText('not made yet').count()) === 1);
  check('book is labeled private', (await page.getByText(/saved recipe book · private/).count()) === 1);
  await shot('books-smart');

  // --- "I made it" moves a recipe out of the smart book ----------------
  await page.goto(`${app}/recipe/${tacos}?book=${smart.id}`);
  await page.getByRole('button', { name: 'I made it' }).click();
  await page.getByRole('button', { name: 'Made it' }).waitFor();
  await page.goto(`${app}/book/${smart.id}`);
  await page.getByText('No recipes in this book yet').waitFor();
  check('marking "I made it" takes it out of a "not made yet" book', true);

  // --- Collection book --------------------------------------------------
  await page.goto(`${app}/book/${party.id}`);
  await page.getByText('Peanut Cookies').first().waitFor();
  check('collection lists its recipes', (await page.getByText('Chicken Tacos').count()) > 0);
  check('collection has no filter bar', (await page.getByText('Filter: match all').count()) === 0);

  // --- Settings: default book sharing ------------------------------------
  await page.goto(`${app}/settings`);
  const group = page.getByRole('radiogroup', { name: 'Default sharing for new recipe books' });
  await group.waitFor();
  check('default book sharing starts at Private',
    (await group.getByRole('radio', { name: 'Private' }).getAttribute('aria-checked')) === 'true');
  await group.getByRole('radio', { name: 'Friends' }).click();
  await page.getByText('Your friends can see new books on your profile.').waitFor();
  await page.waitForTimeout(800);
  await shot('books-settings');
  const { data: prof } = await bea.from('profiles').select('default_book_visibility').eq('id', signUp.user.id).single();
  check('the setting is saved', prof.default_book_visibility === 'friends', prof.default_book_visibility);
  const { data: picnic } = await bea.from('recipe_books').insert({ owner_id: signUp.user.id, name: 'Picnic', kind: 'collection' }).select('visibility').single();
  check('the next new book uses it', picnic.visibility === 'friends', picnic.visibility);

  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
