// Browser test of recipe books, search and filters (feature 3), on the LOCAL stack.
//
//   npx supabase start
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_ANON_KEY=<local anon key> \
//     npx expo export --platform web --output-dir /tmp/weblocal
//   node supabase/tests/integration/books.e2e.mjs /tmp/weblocal [screenshot-dir]
//
// One throwaway user with four recipes. A smart book and a collection are
// made through the API; the rest is made through the pages.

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

const quick = {
  match: 'all',
  rules: [
    { field: 'tags', op: 'all', value: ['Dinner'] },
    { field: 'total_minutes', op: 'at_most', value: 30 },
    { field: 'made_it', op: 'is', value: false },
  ],
};
const { data: smartId, error: smartError } = await bea.rpc('create_book', {
  book: { name: 'Quick dinners to try', kind: 'smart', filter: quick, cover_from_first_recipe: true },
});
if (smartError) throw smartError;
const { data: smart } = await bea.from('recipe_books').select('id, visibility').eq('id', smartId).single();
check('a new book starts private', smart.visibility === 'private', smart.visibility);
const { data: partyId, error: partyError } = await bea.rpc('create_book', {
  book: { name: 'Party', kind: 'collection' },
  recipe_ids: [cookies, tacos],
});
if (partyError) throw partyError;
const party = { id: partyId };
const partyRecipes = async () =>
  (await bea.from('recipe_book_recipes').select('recipe_id, position').eq('book_id', party.id).order('position')).data.map((r) => r.recipe_id);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((s) => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), signUp.session);
const shot = async (name, fullPage = true) => shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage });

try {
  // --- Landing: books in two groups, then recipes, then the Notes preview --
  await page.goto(app);
  await page.getByText('Quick dinners to try').first().waitFor();
  check('no built-in sample books', (await page.getByText('Weeknight Dinners').count()) === 0 && (await page.getByText(/Grandma.s Kitchen/).count()) === 0);
  const main = page.locator('main, [role="main"]').first();
  const area = (await main.count()) ? main : page;
  check('Collections and Smart books groups', (await area.getByText('Collections', { exact: true }).count()) > 0 && (await area.getByText('Smart books', { exact: true }).count()) > 0);
  check('smart book card shows only a count', (await page.getByText('1 recipe', { exact: true }).count()) > 0 && (await page.getByText(/tag includes Dinner/).count()) === 0);
  check('collection count', (await page.getByText(/2 recipes/).count()) > 0);
  check('See all link', (await page.getByText('See all 4').count()) === 1);
  check('Notes preview is there', (await page.getByText('Coming soon').count()) === 1);
  await shot('books-home');

  // --- Search: Enter opens All recipes with the query ---------------------
  await page.getByLabel('Search recipes').first().fill('tomatoes');
  await page.getByLabel('Search recipes').first().press('Enter');
  await page.waitForURL(/\/recipes\?q=tomatoes/);
  await page.getByText('Matches: Ingredient: tomatoes').waitFor();
  check('search finds an ingredient and says why', true);
  check('results bar counts the matches', (await page.getByText(/match “tomatoes”/).count()) === 1);
  check('other recipes are left out', (await page.getByText('Chicken Tacos').count()) === 0);
  await shot('books-search');
  await page.getByLabel('Search recipes').first().fill('chicken');
  await page.getByText('Matches: Title').first().waitFor();
  check('typing searches again by title', (await page.getByText('Chicken Tacos').count()) > 0);
  await page.getByLabel('Search recipes').first().fill('zzzz');
  await page.getByText('Add a recipe', { exact: true }).waitFor();
  check('empty search state', true);
  await page.getByLabel('Search recipes').first().fill('tomatoes');
  await page.getByText('Save as smart book').waitFor();
  await page.getByText('Save as smart book').click();
  const dialog = page.getByRole('dialog', { name: 'Save as a smart book' });
  await dialog.getByLabel('Book name').fill('Tomato things');
  await dialog.getByRole('button', { name: 'Save book' }).click();
  await page.getByRole('heading', { name: 'Tomato things' }).waitFor();
  const { data: tomatoBook } = await bea.from('recipe_books').select('id, kind, filter').eq('name', 'Tomato things').single();
  check('search saved as a smart book', tomatoBook?.kind === 'smart' && tomatoBook.filter.q === 'tomatoes', JSON.stringify(tomatoBook));
  check('saved search lists its recipe', (await page.getByText('Tomato Soup').count()) > 0);

  // --- All recipes: no query, newest first -------------------------------
  await page.goto(`${app}/recipes`);
  await page.getByText(/Newest first · 4 recipes/).waitFor();
  check('All recipes lists every recipe', (await page.getByText('Slow Roast').count()) > 0 && (await page.getByText('Peanut Cookies').count()) > 0);

  // --- Filters: a rule on metadata, live results ---------------------------
  await page.goto(`${app}/filters`);
  await page.getByRole('button', { name: 'Add a Total time rule' }).click();
  await page.getByLabel('Rule 1 value').waitFor();
  await page.getByText('Chicken Tacos').first().waitFor();
  check('total time ≤ 30 keeps the quick ones', (await page.getByText('Tomato Soup').count()) > 0);
  check('and leaves out the slow ones', (await page.getByText('Slow Roast').count()) === 0 && (await page.getByText('Peanut Cookies').count()) === 0);
  // Dropdowns: arrow keys move through the options, and a press outside closes the list.
  const field1 = page.getByRole('button', { name: 'Rule 1 condition' });
  await field1.focus();
  await page.keyboard.press('ArrowDown');
  await page.getByRole('list', { name: 'Rule 1 condition' }).waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Rule 1 condition' }).getByText('is at least').waitFor();
  check('arrow keys and Enter pick a dropdown option', (await page.getByRole('list', { name: 'Rule 1 condition' }).count()) === 0);
  await page.keyboard.press('ArrowUp'); // opens the list
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Rule 1 condition' }).getByText('is at most').waitFor();
  await page.getByRole('button', { name: 'Rule 1 field' }).click();
  await page.getByRole('list', { name: 'Rule 1 field' }).waitFor();
  await page.getByText('Filters', { exact: true }).first().click();
  await page.waitForTimeout(200);
  check('a press outside closes the dropdown', (await page.getByRole('list', { name: 'Rule 1 field' }).count()) === 0);
  // Tags: your tags show as soon as the box is focused.
  await page.getByRole('button', { name: 'Add a Tags rule' }).click();
  await page.getByLabel('Rule 2 value').focus();
  await page.getByRole('button', { name: 'Dessert' }).waitFor();
  check('tag suggestions show on focus', (await page.getByRole('button', { name: 'Dinner' }).count()) > 0);
  await shot('books-filters-tags');
  await page.getByRole('button', { name: 'Dessert' }).click();
  check('picking a suggestion adds the tag', (await page.getByLabel('Remove Dessert').count()) === 1);
  await page.getByLabel('Remove rule 2').click();
  // From the kitchen of: typing @ offers friends (Bea has none, so just check it's a mention box).
  await page.getByRole('button', { name: 'Add a From the kitchen of rule' }).click();
  check('kitchen rule takes @username', (await page.getByPlaceholder('Name, or type @ for a friend').count()) === 1);
  await page.getByLabel('Remove rule 2').click();
  await shot('books-filters');

  // --- Smart book page --------------------------------------------------
  await page.goto(`${app}/book/${smart.id}`);
  await page.getByRole('heading', { name: 'Quick dinners to try' }).waitFor();
  await page.getByText('Chicken Tacos').first().waitFor();
  check('smart book leaves out the made one and the slow one',
    (await page.getByText('Tomato Soup').count()) === 0 && (await page.getByText('Slow Roast').count()) === 0);
  check('rules show on the filter bar',
    (await page.getByText('tag includes Dinner', { exact: true }).count()) === 1 && (await page.getByText('total time ≤ 30 min', { exact: true }).count()) === 1 &&
      (await page.getByText('not made yet', { exact: true }).count()) === 1);
  check('book is labeled private', (await page.getByText(/private/i).count()) > 0);
  await shot('books-smart');

  // --- "I made it" moves a recipe out of the smart book ----------------
  await page.goto(`${app}/recipe/${tacos}?book=${smart.id}`);
  await page.getByRole('button', { name: 'I made it' }).click();
  await page.getByRole('button', { name: 'Made it' }).waitFor();
  await page.goto(`${app}/book/${smart.id}`);
  await page.getByText('No recipes in this book yet').waitFor();
  check('marking "I made it" takes it out of a "not made yet" book', true);

  // --- Recipe page: add to a collection ----------------------------------
  await page.goto(`${app}/recipe/${soup}`);
  await page.getByText('In collections:').waitFor();
  await page.getByText('+ Add to collection').click();
  await page.getByRole('dialog', { name: 'Your collections' }).getByText('Party').click();
  await page.waitForTimeout(800);
  check('added to the collection', (await partyRecipes()).join() === [cookies, tacos, soup].join(), (await partyRecipes()).join());
  check('chip shows the collection', (await page.getByLabel('Take it out of Party').count()) === 1);
  await shot('books-recipe-collections');

  // --- Collection page: remove, rename, delete ----------------------------
  await page.goto(`${app}/book/${party.id}`);
  await page.getByText('Peanut Cookies').first().waitFor();
  check('collection has no filter bar', (await page.getByText(/Filter: match/).count()) === 0);
  await shot('books-collection');
  await page.getByLabel('Remove Chicken Tacos from this book').first().click();
  await page.waitForTimeout(800);
  check('Remove takes it out of the collection', (await partyRecipes()).join() === [cookies, soup].join(), (await partyRecipes()).join());
  check('and the recipe stays in the library', (await bea.from('recipes').select('id').eq('id', tacos)).data.length === 1);
  await page.getByRole('button', { name: 'Edit ▾' }).click();
  await page.getByText('Rename', { exact: true }).click();
  await page.getByLabel('Book name').fill('Party food');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('heading', { name: 'Party food' }).waitFor();
  check('rename', (await bea.from('recipe_books').select('name').eq('id', party.id).single()).data.name === 'Party food');
  await page.getByRole('button', { name: 'Edit ▾' }).click();
  await page.getByText('Sharing', { exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Book sharing' }).getByRole('radio', { name: 'Friends' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText(/shared with friends/).waitFor();
  check('change one book\'s sharing', (await bea.from('recipe_books').select('visibility').eq('id', party.id).single()).data.visibility === 'friends');
  await page.getByRole('button', { name: 'Edit ▾' }).click();
  await page.getByRole('menu').waitFor();
  await page.getByRole('heading', { name: 'Party food' }).click();
  await page.waitForTimeout(200);
  check('a press outside closes the Edit menu', (await page.getByRole('menu').count()) === 0);
  await page.getByRole('button', { name: 'Edit ▾' }).click();
  await page.getByText('Delete book…').click();
  await page.getByRole('button', { name: 'Delete book' }).click();
  await page.waitForURL((u) => !u.pathname.includes(party.id));
  check('delete', (await bea.from('recipe_books').select('id').eq('id', party.id)).data.length === 0);
  check('recipes stay after deleting the book', (await bea.from('recipes').select('id').in('id', [cookies, soup])).data.length === 2);

  // --- New book: a collection that starts with a recipe -------------------
  await page.goto(`${app}/new-book?kind=collection&recipe=${cookies}`);
  await page.getByLabel('Name').fill('Sweets');
  check('the recipe you came from is ticked', (await page.getByRole('checkbox', { name: 'Peanut Cookies' }).getAttribute('aria-checked')) === 'true');
  await shot('books-new');
  await page.getByRole('button', { name: 'Create collection' }).click();
  await page.getByRole('heading', { name: 'Sweets' }).waitFor();
  const { data: sweets } = await bea.from('recipe_books').select('id, kind, visibility, cover_from_first_recipe').eq('name', 'Sweets').single();
  check('new collection saved', sweets.kind === 'collection' && sweets.visibility === 'private' && sweets.cover_from_first_recipe, JSON.stringify(sweets));
  check('with its recipe', (await bea.from('recipe_book_recipes').select('recipe_id').eq('book_id', sweets.id)).data.map((r) => r.recipe_id).join() === cookies);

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
  const { data: picnicId } = await bea.rpc('create_book', { book: { name: 'Picnic', kind: 'collection' } });
  const { data: picnic } = await bea.from('recipe_books').select('visibility').eq('id', picnicId).single();
  check('the next new book uses it', picnic.visibility === 'friends', picnic.visibility);

  // --- Phone width -------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(app);
  await page.getByText('Quick dinners to try').first().waitFor();
  await shot('books-home-phone');
  await page.goto(`${app}/filters`);
  await page.getByRole('button', { name: 'Add a Total time rule' }).click();
  await page.getByText('Chicken Tacos').first().waitFor();
  await shot('books-filters-phone');
  await page.goto(`${app}/book/${sweets.id}`);
  await page.getByText('Peanut Cookies').first().waitFor();
  await shot('books-collection-phone');
  await page.goto(`${app}/recipe/${soup}`);
  await page.getByText('+ Add to collection').click();
  await page.getByRole('dialog', { name: 'Your collections' }).waitFor();
  await shot('books-recipe-collections-phone', false);

  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
