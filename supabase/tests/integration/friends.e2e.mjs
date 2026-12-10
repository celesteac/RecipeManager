// Browser test of the Friends page and other people's profiles, on the LOCAL stack.
//
//   npx supabase start
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_ANON_KEY=<local anon key> \
//     npx expo export --platform web --output-dir /tmp/weblocal
//   node supabase/tests/integration/friends.e2e.mjs /tmp/weblocal [screenshot-dir]
//
// Makes five throwaway users: Tess (signed in), a friend-to-be with the
// Test 2 sample recipes, Jo (asks Tess), Joanna (Tess asks her) and
// Priya (a stranger with one public recipe).

import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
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
async function makeUser(name, username, email = `${username}-${run}@test.local`) {
  const c = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signUp({ email, password: 'test-password-123', options: { data: { display_name: name } } });
  if (error) throw error;
  const { error: e2 } = await admin.from('profiles').update({ username: `${username}${run % 10000}` }).eq('id', data.user.id);
  if (e2) throw e2;
  return { id: data.user.id, session: data.session, client: c, email };
}
// Supabase clients that act as one user.
const as = (u) =>
  createClient(status.API_URL, status.ANON_KEY, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${u.session.access_token}` } },
  });

const tess = await makeUser('Tess', 'tess');
const sam = await makeUser('Sam Test', 'samtest');
const jo = await makeUser('Jo Martinez', 'jomakesdinner');
const joanna = await makeUser('Joanna Park', 'jojo');
const priya = await makeUser('Priya Shah', 'priyacooks');

// Sam gets the Test 2 sample recipes (the seed looks the user up by email).
const seed = readFileSync(join(here, '../../seeds/test2_recipes.sql'), 'utf8').replaceAll('test2@email.com', sam.email);
execSync(`psql "${status.DB_URL}" -q -v ON_ERROR_STOP=1`, { input: seed, stdio: ['pipe', 'ignore', 'inherit'] });
// Priya has one public and one friends-only recipe.
await as(priya).rpc('save_recipe', { recipe: { title: 'Chana Masala', visibility: 'public' } });
await as(priya).rpc('save_recipe', { recipe: { title: 'Saag Paneer', visibility: 'friends' } });
// Sam and Jo ask Tess.
await as(sam).rpc('send_friend_request', { other: tess.id });
await as(jo).rpc('send_friend_request', { other: tess.id });
// Priya and Sam are friends, so Priya shows a mutual friend once Tess and Sam are.
await as(priya).rpc('send_friend_request', { other: sam.id });
await as(sam).rpc('respond_friend_request', { requester: priya.id, accept: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((s) => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), tess.session);
const shot = async (name, full = true) => shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage: full });

try {
  // --- Requests --------------------------------------------------------
  await page.goto(`${app}/friends`);
  await page.getByText('Friend requests').waitFor();
  await page.getByText('Sam Test').first().waitFor();
  check('incoming requests are listed', (await page.getByRole('button', { name: 'Accept' }).count()) === 2);
  await shot('friends-requests');

  const samRow = page.getByTestId('person-row').filter({ hasText: 'Sam Test' });
  await samRow.getByRole('button', { name: 'Accept' }).click();
  await page.getByRole('button', { name: 'More options for Sam Test' }).waitFor();
  check('accepting puts them in Your friends', true);

  const joRow = page.getByTestId('person-row').filter({ hasText: 'Jo Martinez' });
  await joRow.getByRole('button', { name: 'Decline' }).click();
  await page.getByText('No requests right now.').waitFor();
  check('declining removes the request', true);

  // --- Search and send -------------------------------------------------
  await page.getByPlaceholder('Search by name or @username').fill('jo');
  await page.getByText(/people match|person matches/).waitFor();
  await page.getByText('Joanna Park').first().waitFor();
  const joannaRow = page.getByTestId('person-row').filter({ hasText: 'Joanna Park' }).first();
  await joannaRow.getByRole('button', { name: 'Add friend' }).click();
  await joannaRow.getByText('Request sent').waitFor();
  check('Add friend turns into Request sent', true);
  await page.getByText('Sent requests').waitFor();
  await page.waitForTimeout(500);
  await page.getByPlaceholder('Search by name or @username').fill(`samtest${run % 10000}`);
  await page.getByText(/person matches/).waitFor();
  check('a friend shows the Friends badge in search', (await page.getByText('Friends', { exact: true }).count()) > 0);
  await page.getByPlaceholder('Search by name or @username').fill('jo');
  await page.getByText(/people match|person matches/).waitFor();
  await page.waitForTimeout(400);
  await shot('friends-search');

  // --- A friend's profile ---------------------------------------------
  await page.goto(`${app}/user/${sam.id}`);
  await page.getByRole('heading', { name: 'Sam Test' }).waitFor();
  await page.getByText('Shakshuka').waitFor();
  check('friend sees friends-only recipes', await page.getByText('Thai Peanut Noodles').isVisible());
  check('friend sees public recipes', await page.getByText('Hummus').isVisible());
  check('friend does not see private recipes', (await page.getByText('Grandma’s Secret Chili').count()) === 0 && (await page.getByText("Grandma's Secret Chili").count()) === 0);
  check('cards are labeled Public or Friends', (await page.getByText('Public', { exact: true }).count()) >= 1);
  await shot('profile-friend');

  const card = page.getByTestId('recipe-card').filter({ hasText: 'Shakshuka' });
  await card.getByRole('button', { name: 'Copy to my recipes' }).click();
  await page.getByText('Copied · Open').waitFor();
  const { data: copies } = await admin.from('recipes').select('id, owner_id, visibility, cloned_from_id').eq('owner_id', tess.id).eq('title', 'Shakshuka');
  check('copy belongs to Tess and follows her default sharing', copies?.length === 1 && copies[0].visibility === 'friends', JSON.stringify(copies));
  const { data: credit } = await admin.from('recipe_metadata').select('from_kitchen_of').eq('user_id', tess.id).eq('recipe_id', copies?.[0]?.id).single();
  check('copy credits the person it was copied from', credit?.from_kitchen_of === `@[${sam.id}]`, JSON.stringify(credit));

  await page.getByRole('button', { name: '✓ Friends ▾' }).click();
  await page.getByText('Remove friend').waitFor();
  await shot('profile-friend-menu', false);
  await page.keyboard.press('Escape');

  // --- Not friends ------------------------------------------------------
  await page.goto(`${app}/user/${priya.id}`);
  await page.getByRole('heading', { name: 'Priya Shah' }).waitFor();
  await page.getByText('Chana Masala').waitFor();
  check('stranger profile shows public recipes only', (await page.getByText('Saag Paneer').count()) === 0);
  check('stranger profile explains what is hidden', await page.getByText(/Recipes Priya shares with Friends show up/).isVisible());
  check('stranger profile shows mutual friends', await page.getByText(/1 mutual friend/).isVisible());
  check('stranger profile has Add friend', await page.getByRole('button', { name: 'Add friend' }).isVisible());
  await shot('profile-stranger');

  await page.goto(`${app}/user/${joanna.id}`);
  await page.getByRole('heading', { name: 'Joanna Park' }).waitFor();
  check('requested profile shows Friend request sent', await page.getByText('Friend request sent').isVisible());
  await shot('profile-request-sent', false);

  // --- Settings: default sharing ---------------------------------------
  await page.goto(`${app}/settings`);
  await page.getByRole('radiogroup', { name: 'Default sharing for new recipes' }).getByRole('radio', { name: 'Public' }).click();
  await page.getByText(/Saved/).waitFor();
  const { data: me } = await admin.from('profiles').select('default_visibility').eq('id', tess.id).single();
  check('Settings saves default sharing', me?.default_visibility === 'public', JSON.stringify(me));
  await shot('settings', false);
  await page.goto(`${app}/add-recipe`);
  await page.getByText('Type it in yourself').click();
  check('new recipe form starts with the default sharing', (await page.getByRole('radio', { name: 'Public' }).getAttribute('aria-checked')) === 'true');
  await page.goto(`${app}/user/${priya.id}`);
  await page.getByTestId('recipe-card').filter({ hasText: 'Chana Masala' }).getByRole('button', { name: 'Copy to my recipes' }).click();
  await page.getByText('Copied · Open').waitFor();
  const { data: pc } = await admin.from('recipes').select('visibility').eq('owner_id', tess.id).eq('title', 'Chana Masala').single();
  check('a copy uses the new default', pc?.visibility === 'public', JSON.stringify(pc));

  // --- Profile circle and sign out --------------------------------------
  await page.getByRole('link', { name: /Your profile/ }).click();
  await page.getByRole('button', { name: 'Sign out' }).waitFor();
  check('profile circle opens your profile, which has Sign out', page.url().endsWith('/profile'));

  // --- Remove a friend from the Friends page ---------------------------
  await page.goto(`${app}/friends`);
  await page.getByRole('button', { name: 'More options for Sam Test' }).click();
  await page.getByText('Remove friend').click();
  await page.getByText('No friends yet.', { exact: false }).waitFor();
  const { data: still } = await admin.from('recipes').select('id').eq('owner_id', tess.id).eq('title', 'Shakshuka');
  check('removing a friend keeps the copied recipe', still?.length === 1);

  // --- Phone -----------------------------------------------------------
  await as(jo).rpc('send_friend_request', { other: tess.id });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app}/friends`);
  await page.getByText('Jo Martinez').first().waitFor();
  await shot('friends-phone');

  check('no page errors', errors.length === 0, errors.join('\n'));
} catch (e) {
  failed++;
  console.log('FAIL', e.message);
  await shot('failure');
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
