// End-to-end checks for feature 1 through the real Supabase APIs
// (auth, PostgREST, Storage, Edge Functions) on the LOCAL stack.
//
//   npx supabase start
//   npx supabase functions serve --env-file supabase/tests/integration/functions.env &
//   node supabase/tests/integration/recipes.integration.mjs
//
// It creates throwaway users with random emails; nothing touches the
// hosted project.

import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const status = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
const URL_ = status.API_URL;
const ANON = status.ANON_KEY;
const FIXTURE_PORT = 8787;
// The Edge Function runs in Docker and reaches this machine at the bridge gateway.
const FIXTURE_HOST = process.env.FIXTURE_HOST ?? '172.18.0.1';

let passed = 0;
let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`ok   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail !== undefined ? `: ${JSON.stringify(detail)}` : ''}`);
  }
}

// Fixture site for the import function.
const fixtures = join(here, '..', 'fixtures');
const server = http
  .createServer((req, res) => {
    const file = { '/recipe': 'recipe-page.html', '/blog': 'no-recipe.html', '/tiny.png': 'tiny.png' }[req.url];
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': file.endsWith('.png') ? 'image/png' : 'text/html' });
    res.end(readFileSync(join(fixtures, file)));
  })
  .listen(FIXTURE_PORT, '0.0.0.0');

async function newUser(name) {
  const client = createClient(URL_, ANON, { auth: { persistSession: false } });
  const email = `${name.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@test.local`;
  const { data, error } = await client.auth.signUp({ email, password: 'test-password-123', options: { data: { display_name: name } } });
  if (error) throw error;
  return { client, id: data.user.id };
}

try {
  const ana = await newUser('Ana');
  const ben = await newUser('Ben');
  const cy = await newUser('Cy');

  // Ana and Ben become friends.
  await ana.client.from('friendships').insert({ requester_id: ana.id, addressee_id: ben.id });
  await ben.client.from('friendships').update({ status: 'accepted' }).eq('requester_id', ana.id);

  // --- Tags ---------------------------------------------------------
  const tagRes = await ana.client.from('tags').insert({ owner_id: ana.id, name: 'weeknight' }).select('id').single();
  check('custom tag insert returns its id', !tagRes.error && tagRes.data?.id, tagRes.error);
  const dinner = (await ana.client.from('tags').select('id').eq('name', 'Dinner').single()).data.id;

  // --- Storage policies ----------------------------------------------
  const png = readFileSync(join(fixtures, 'tiny.png'));
  const ownPath = `${ana.id}/cover-test.png`;
  const up = await ana.client.storage.from('recipe-images').upload(ownPath, png, { contentType: 'image/png' });
  check('upload into your own folder works', !up.error, up.error?.message);
  const wrong = await ana.client.storage.from('recipe-images').upload(`${ben.id}/sneaky.png`, png, { contentType: 'image/png' });
  check('upload into someone else\'s folder is refused', !!wrong.error);
  const txt = await ana.client.storage.from('recipe-images').upload(`${ana.id}/note.txt`, 'hi', { contentType: 'text/plain' });
  check('non-image files are refused by the bucket', !!txt.error);

  const imageId = crypto.randomUUID();
  const img = await ana.client.from('images').insert({ id: imageId, uploaded_by: ana.id, storage_path: ownPath, category: 'cover' });
  check('images row insert (client-chosen id) works', !img.error, img.error?.message);

  // --- save_recipe: create -------------------------------------------
  const created = await ana.client.rpc('save_recipe', {
    recipe: { title: 'Integration Soup', prep_minutes: 5, cover_image_id: imageId },
    ingredients: [
      { quantity: 1, unit: 'cup', name: 'broth' },
      { section: 'Topping', name: 'croutons' },
    ],
    tag_ids: [dinner, tagRes.data.id],
  });
  check('save_recipe creates a recipe through the API', !created.error && created.data, created.error?.message);
  const rid = created.data;

  const home = await ana.client
    .from('recipe_metadata')
    .select('from_kitchen_of, recipes(title, visibility), recipe_tags(tag_id)')
    .eq('user_id', ana.id)
    .eq('recipe_id', rid)
    .single();
  check('new recipe shows on the home page query', home.data?.recipes?.title === 'Integration Soup', home.error);
  check('kitchen defaults to the owner\'s name', home.data?.from_kitchen_of === 'Ana', home.data);
  check('visibility defaults to friends', home.data?.recipes?.visibility === 'friends', home.data);
  check('both tags saved', home.data?.recipe_tags?.length === 2, home.data);

  // --- Cover photo visibility ------------------------------------------
  const benUrl = await ben.client.storage.from('recipe-images').createSignedUrl(ownPath, 60);
  check('a friend can get the cover photo', !benUrl.error && benUrl.data?.signedUrl, benUrl.error?.message);
  if (benUrl.data?.signedUrl) {
    const r = await fetch(benUrl.data.signedUrl);
    check('...and download it', r.ok, r.status);
  }
  const cyUrl = await cy.client.storage.from('recipe-images').createSignedUrl(ownPath, 60);
  check('a stranger cannot get the cover photo of a friends-only recipe', !!cyUrl.error);
  const cyRecipe = await cy.client.from('recipes').select('id').eq('id', rid);
  check('a stranger cannot see a friends-only recipe', cyRecipe.data?.length === 0, cyRecipe);

  // --- Edit ------------------------------------------------------------
  const edited = await ana.client.rpc('save_recipe', {
    recipe: { id: rid, title: 'Integration Soup v2', visibility: 'public', from_kitchen_of: 'Grandma' },
    ingredients: [{ name: 'broth' }],
    tag_ids: [],
  });
  check('owner can edit', !edited.error, edited.error?.message);
  const after = await ana.client.from('recipes').select('title, recipe_ingredients(name), recipe_images(role)').eq('id', rid).single();
  check('edit replaced title and ingredients', after.data?.title === 'Integration Soup v2' && after.data.recipe_ingredients.length === 1, after.data);
  check('edit without cover_image_id kept the cover', after.data?.recipe_images?.length === 1, after.data);
  const cyNow = await cy.client.storage.from('recipe-images').createSignedUrl(ownPath, 60);
  check('once public, anyone signed in can get the cover photo', !cyNow.error, cyNow.error?.message);

  const hijack = await cy.client.rpc('save_recipe', { recipe: { id: rid, title: 'hijacked' } });
  check('a stranger cannot edit it', !!hijack.error);
  const cyDel = await cy.client.from('recipes').delete({ count: 'exact' }).eq('id', rid);
  check('a stranger cannot delete it', cyDel.count === 0, cyDel);

  // --- Import from a URL (Edge Function) ---------------------------------
  const imp = await ana.client.functions.invoke('import-recipe', { body: { url: `http://${FIXTURE_HOST}:${FIXTURE_PORT}/recipe` } });
  check('import reads the fixture recipe page', !imp.error && imp.data?.recipe?.title === 'Weeknight Chicken & Pasta', imp.error?.message ?? imp.data);
  if (imp.data) {
    const r = imp.data.recipe;
    check('import maps times', r.prep_minutes === 10 && r.cook_minutes === 20 && r.total_minutes === 30, r);
    check('import picks the longer yield text', r.servings === '4 servings', r.servings);
    check('import cleans HTML from the description', r.description === 'Creamy, one pot, 30 minutes.', r.description);
    check('import lists the steps one per line across sections', r.instructions === 'Boil the penne.\nBrown the chicken.\nStir in the cream and garlic.', r.instructions);
    check('import reads the recipe plugin\'s notes box', r.notes === 'Use thighs for juicier meat.\n• Swap cream for milk & butter.', r.notes);
    check('import keeps nutrition', r.nutrition?.calories === '610 kcal' && r.nutrition?.protein === '38 g', r.nutrition);
    const ings = imp.data.ingredients;
    check('import splits ingredient lines', ings[0].quantity === 1 && ings[0].unit === 'lb' && ings[0].name === 'chicken breast' && ings[0].note === 'cubed', ings[0]);
    check('"For the sauce:" becomes a subheading', ings[2].section === 'Sauce' && ings[2].quantity === 1.5 && ings[2].unit === 'cup', ings[2]);
    check('import resolves the photo URL', r.image_url === `http://${FIXTURE_HOST}:${FIXTURE_PORT}/tiny.png`, r.image_url);

    const photo = await ana.client.functions.invoke('import-recipe', { body: { action: 'image', url: r.image_url } });
    check('import copies the photo into Storage', !photo.error && photo.data?.image_id, photo.error?.message);
    const saved = await ana.client.rpc('save_recipe', {
      recipe: { ...r, image_url: undefined, cover_image_id: photo.data?.image_id },
      ingredients: ings,
    });
    check('an imported recipe saves with its cover', !saved.error, saved.error?.message);
    const copy = await ana.client.from('recipes').select('source_url, recipe_ingredients(section)').eq('id', saved.data).single();
    check('saved import keeps source URL and subheadings', copy.data?.source_url?.endsWith('/recipe') && copy.data.recipe_ingredients.some((i) => i.section === 'Sauce'), copy.data);
  }
  const none = await ana.client.functions.invoke('import-recipe', { body: { url: `http://${FIXTURE_HOST}:${FIXTURE_PORT}/blog` } });
  check('a page with no recipe data gives a clear error', !!none.error && (await none.error.context.json()).error.startsWith('Couldn’t read a recipe'));
  const local = await ana.client.functions.invoke('import-recipe', { body: { url: 'http://127.0.0.1:54321/rest/v1/' } });
  check('private addresses are refused', !!local.error);

  // --- Delete ------------------------------------------------------------
  const del = await ana.client.from('recipes').delete({ count: 'exact' }).eq('id', rid);
  check('owner can delete', del.count === 1, del);
  const gone = await ana.client.from('recipe_metadata').select('recipe_id').eq('recipe_id', rid);
  check('delete removed it from the home page', gone.data?.length === 0, gone.data);
} catch (e) {
  failed++;
  console.log('FAIL unexpected error:', e);
} finally {
  server.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
