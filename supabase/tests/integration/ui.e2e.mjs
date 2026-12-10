// Browser test of add, edit and delete in the real web build, on the LOCAL stack.
//
//   npx supabase start
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_ANON_KEY=<local anon key> \
//     npx expo export --platform web --output-dir /tmp/weblocal
//   node supabase/tests/integration/ui.e2e.mjs /tmp/weblocal [screenshot-dir]

import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// Playwright: a global install (npx playwright install chromium) or the project's devDependency.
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

// Serve the static export (single-page app: unknown paths get index.html).
const types = { '.js': 'application/javascript', '.html': 'text/html', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const server = http
  .createServer((req, res) => {
    let p = join(webRoot, decodeURIComponent(req.url.split('?')[0]));
    if (!existsSync(p) || statSync(p).isDirectory()) p = join(webRoot, 'index.html');
    res.setHeader('Content-Type', types[extname(p)] ?? 'application/octet-stream');
    res.end(readFileSync(p));
  })
  .listen(8098);
const app = 'http://localhost:8098';

// A fresh user, signed in through the API; the browser gets the same session.
const client = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false } });
const email = `ui-${Date.now()}@test.local`;
const { data: signUp, error } = await client.auth.signUp({ email, password: 'test-password-123', options: { data: { display_name: 'Tess' } } });
if (error) throw error;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((s) => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), signUp.session);
const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });

try {
  // --- Add -------------------------------------------------------------
  await page.goto(`${app}/add-recipe`);
  await page.getByText('Type it in yourself').click();
  await page.getByLabel('Title', { exact: true }).fill('UI Test Tacos');
  await page.getByLabel('Description').fill('Made by the browser test.');
  await page.getByLabel('Source URL').fill('https://www.example.com/tacos/best-ever/');
  await page.getByLabel('Prep (minutes)').fill('15');
  await page.getByLabel('Total (minutes)').fill('35');
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredient 1 quantity', { exact: true }).fill('1 1/2');
  await page.getByLabel('Ingredient 1 unit', { exact: true }).fill('lb');
  await page.getByLabel('Ingredient 1 name', { exact: true }).fill('ground beef');
  await page.getByLabel('Ingredient 2 quantity', { exact: true }).fill('8');
  await page.getByLabel('Ingredient 2 name', { exact: true }).fill('tortillas');
  await page.getByRole('button', { name: 'Remove ingredient 3', exact: true }).click();
  await page.getByText('+ Add subheading').click();
  await page.getByLabel('Subheading 3', { exact: true }).fill('Salsa');
  await page.getByLabel('Ingredient 4 quantity', { exact: true }).fill('½');
  await page.getByLabel('Ingredient 4 unit', { exact: true }).fill('cup');
  await page.getByLabel('Ingredient 4 name', { exact: true }).fill('tomato');
  await page.getByLabel('Ingredient 4 note', { exact: true }).fill('diced');
  await page.getByText('Dinner', { exact: true }).click();
  await page.getByLabel('Steps').fill('Brown the beef.\nWarm the tortillas.\nFill and top with salsa.');

  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Add photo').click();
  await (await chooser).setFiles(join(here, '..', 'fixtures', 'tiny.png'));
  await page.getByText('Replace').waitFor({ timeout: 5000 });
  await shot('1-add-filled');

  await page.getByText('Save recipe').first().click();
  await page.waitForURL(/\/recipe\/[0-9a-f-]{36}$/, { timeout: 15000 });
  const recipeUrl = page.url();
  await page.getByText('UI Test Tacos').first().waitFor();
  check('save opens the new recipe page', true);
  check('subheading shows on the recipe page', await page.getByRole('heading', { name: 'Salsa' }).isVisible());
  check('quantity parsed and formatted', await page.getByText('1½ lb ground beef').isVisible());
  check('sharing defaulted to Friends', await page.getByText('Friends', { exact: true }).first().isVisible());
  check('blank kitchen is left out of the header', (await page.getByText('From the kitchen of').count()) === 0);
  check('source link shows a preview', await page.getByText('example.com/tacos/best-ever', { exact: true }).isVisible());
  check('"Original recipe" label before the link', await page.getByText('Original recipe:').isVisible());
  {
    const vp = page.viewportSize();
    const edit = await page.getByText('Edit', { exact: true }).first().boundingBox();
    check('action buttons sit on the right', !!edit && edit.x > vp.width / 2);
  }
  check('tags show in the large tag row', await page.getByLabel('Tags').getByText('Dinner').isVisible());
  const img = page.getByRole('img', { name: 'Photo of UI Test Tacos' });
  check('cover photo shows', await img.isVisible().catch(() => false));
  await shot('2-recipe-page');

  await page.goto(`${app}/`);
  check('new recipe is on the home page', await page.getByText('UI Test Tacos').first().isVisible({ timeout: 5000 }).catch(() => false) || (await page.getByText('UI Test Tacos').first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false)));

  // --- Edit ------------------------------------------------------------
  await page.goto(recipeUrl);
  await page.getByText('Edit', { exact: true }).click();
  await page.waitForURL(/\/edit$/);
  const title = page.getByLabel('Title', { exact: true });
  await title.waitFor();
  check('edit form is prefilled', (await title.inputValue()) === 'UI Test Tacos');
  check('edit form keeps the subheading', (await page.getByLabel('Subheading 3', { exact: true }).inputValue()) === 'Salsa');
  await title.fill('UI Test Tacos, edited');
  await page.getByRole('radio', { name: 'Public' }).click();
  await page.getByRole('button', { name: 'Move ingredient 2 up', exact: true }).click();
  // Enter in an ingredient adds the next row and focuses it.
  await page.getByLabel('Ingredient 4 note', { exact: true }).press('Enter');
  await page.keyboard.type('2');
  check('Enter in an ingredient adds a new row with focus', (await page.getByLabel('Ingredient 5 quantity', { exact: true }).inputValue()) === '2');
  await page.getByLabel('Ingredient 5 name', { exact: true }).fill('limes');
  await page.getByText('+ Nutrition').click();
  await page.getByLabel('Calories').fill('520 kcal');
  await page.getByLabel('Protein').fill('31 g');
  await shot('3-edit');
  await page.keyboard.press('ControlOrMeta+s');
  await page.waitForURL(recipeUrl, { timeout: 15000 });
  check('Ctrl/Cmd+S saves', true);
  await page.getByText('UI Test Tacos, edited').first().waitFor();
  check('edit saved the new title', true);
  check('edit saved visibility', await page.getByText('Public', { exact: true }).first().isVisible());
  const order = await page.getByRole('checkbox').allInnerTexts();
  check('edit saved the new ingredient order', order[0]?.includes('tortillas'), order.join(' | '));
  check('row added with Enter was saved', order.some((t) => t.includes('2 limes')), order.join(' | '));
  check('nutrition saved', await page.getByText(/calories: 520 kcal/).isVisible());

  // --- Validation -------------------------------------------------------
  await page.getByText('Edit', { exact: true }).click();
  await page.getByLabel('Title', { exact: true }).fill('');
  await page.getByText('Save changes').first().click();
  check('blank title is caught before saving', await page.getByText('Give the recipe a title.').isVisible());
  await page.getByText('Cancel').first().click();
  await page.waitForURL(recipeUrl);

  // --- Delete (keyboard shortcut on the edit page) ------------------------
  await page.getByText('Edit', { exact: true }).click();
  await page.getByLabel('Title', { exact: true }).waitFor();
  await page.keyboard.press('ControlOrMeta+Shift+Backspace');
  check('Ctrl/Cmd+Shift+Backspace asks to delete', await page.getByText('Delete for good?').isVisible());
  await shot('4-delete-confirm');
  await page.getByText('Delete recipe', { exact: true }).last().click();
  await page.waitForURL(`${app}/`, { timeout: 15000 });
  await page.waitForTimeout(1000);
  check('deleted recipe is gone from the home page', !(await page.getByText('UI Test Tacos, edited').isVisible()));
  await page.goto(recipeUrl);
  check('deleted recipe page says not found', await page.getByText('Recipe not found').waitFor({ timeout: 8000 }).then(() => true).catch(() => false));

  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed++;
  console.log('FAIL unexpected:', e.message);
  await shot('error');
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
