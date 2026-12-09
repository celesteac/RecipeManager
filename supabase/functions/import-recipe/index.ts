// import-recipe: read a recipe from a recipe website.
//
// POST { "url": "https://…" }
//   → { recipe: { title, description, prep_minutes, cook_minutes, total_minutes,
//                 servings, instructions, notes, nutrition, source_url, image_url },
//       ingredients: [{ section, quantity, unit, name, note }] }
//
// POST { "action": "image", "url": "https://…/photo.jpg" }
//   → { image_id, storage_path }
//   Downloads a photo into the recipe-images bucket as the signed-in user
//   (so Storage and table RLS still apply) and adds its images row.
//
// Runs server-side because browsers block reading other sites (CORS).
// Most recipe sites publish schema.org Recipe data as JSON-LD for search
// engines; that is all this reads. No AI and no site-specific scraping.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_PAGE_BYTES = 5_000_000;
const MAX_IMAGE_BYTES = 5_000_000;
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

class UserError extends Error {}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    if (!url) throw new UserError('Paste a link to a recipe page.');

    if (body.action === 'image') return json(await saveImage(req, url));
    return json(await importRecipe(url));
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: 'Something went wrong reading that page.' }, 500);
  }
});

// ---------------------------------------------------------------------
// Fetching other sites safely
// ---------------------------------------------------------------------

/** Only public http(s) addresses: no localhost, private networks or cloud metadata. */
function checkPublicUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new UserError('That doesn’t look like a web address.');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new UserError('Use an http or https link.');
  if (u.username || u.password) throw new UserError('That link isn’t supported.');
  // Local tests only: lets the test suite serve fixture pages from the host.
  // Never set in the deployed project.
  const testHost = Deno.env.get('IMPORT_TEST_ALLOW_HOST');
  if (testHost && u.host === testHost) return u;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const blocked =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(0|10|127)\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
    host === '::1' ||
    /^f[cd]/.test(host) ||
    /^fe80/.test(host) ||
    /^\d+$/.test(host); // decimal-encoded IPs
  if (blocked) throw new UserError('That link isn’t supported.');
  return u;
}

/** fetch() that re-checks every redirect hop and stops at maxBytes. */
async function safeFetch(raw: string, accept: string, maxBytes: number) {
  let url = checkPublicUrl(raw);
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(url, {
      redirect: 'manual',
      headers: {
        Accept: accept,
        'User-Agent': 'Mozilla/5.0 (compatible; HappyRecipesImporter/1.0)',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = checkPublicUrl(new URL(res.headers.get('location')!, url).toString());
      continue;
    }
    if (!res.ok) throw new UserError(`The site answered ${res.status}. Check the link and try again.`);
    if (Number(res.headers.get('content-length') ?? 0) > maxBytes) throw new UserError('That page is too large.');
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new UserError('That page is too large.');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      bytes.set(c, at);
      at += c.length;
    }
    return { bytes, contentType: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), url };
  }
  throw new UserError('Too many redirects.');
}

// ---------------------------------------------------------------------
// Recipe import
// ---------------------------------------------------------------------

async function importRecipe(url: string) {
  const page = await safeFetch(url, 'text/html,application/xhtml+xml', MAX_PAGE_BYTES);
  const html = new TextDecoder().decode(page.bytes);
  const node = findRecipe(html);
  if (!node) {
    throw new UserError(
      'Couldn’t read a recipe on this page. It may not publish recipe data. You can still type it in below.',
    );
  }

  const ingredients = groupIngredients(
    asArray(node.recipeIngredient ?? node.ingredients)
      .map((line) => cleanText(String(line)))
      .filter(Boolean),
  );

  return {
    recipe: {
      title: cleanText(String(node.name ?? '')) || 'Imported recipe',
      description: cleanText(String(node.description ?? '')) || null,
      prep_minutes: durationMinutes(node.prepTime),
      cook_minutes: durationMinutes(node.cookTime),
      total_minutes: durationMinutes(node.totalTime),
      servings: servings(node.recipeYield),
      instructions: instructions(node.recipeInstructions),
      notes: extractNotes(html),
      nutrition: nutrition(node.nutrition),
      source_url: page.url.toString(),
      image_url: imageUrl(node.image, page.url),
    },
    ingredients,
  };
}

type Json = Record<string, unknown>;

function asArray(v: unknown): unknown[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function isRecipe(n: Json) {
  return asArray(n['@type']).some((t) => String(t).toLowerCase() === 'recipe');
}

/** First schema.org Recipe in the page's JSON-LD blocks (top level, arrays, or @graph). */
export function findRecipe(html: string): Json | null {
  const blocks = html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const stack: unknown[] = [data];
    while (stack.length) {
      const cur = stack.shift();
      if (Array.isArray(cur)) stack.push(...cur);
      else if (cur && typeof cur === 'object') {
        const n = cur as Json;
        if (isRecipe(n)) return n;
        if (n['@graph']) stack.push(n['@graph']);
        if (n.mainEntity) stack.push(n.mainEntity);
      }
    }
  }
  return null;
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°',
  frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
};

/** Strip tags, decode entities, collapse whitespace. */
export function cleanText(s: string) {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : all;
      }
      return ENTITIES[e.toLowerCase()] ?? all;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** ISO 8601 duration ("PT1H30M", "P0DT0H20M") → whole minutes. */
export function durationMinutes(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!m) return null;
  const [, d, h, min, s] = m.map((x) => (x ? Number(x) : 0));
  const total = Math.round(d * 1440 + h * 60 + min + s / 60);
  return total > 0 ? total : null;
}

function servings(v: unknown): string | null {
  const items = asArray(v).map((x) => cleanText(String(x))).filter(Boolean);
  if (!items.length) return null;
  // Sites often send ["4", "4 servings"]: prefer the more descriptive one.
  return items.reduce((a, b) => (b.length > a.length ? b : a));
}

/** Steps, one per line (HowToSection groups are flattened). The app numbers them. */
function instructions(v: unknown): string | null {
  const lines: string[] = [];
  const walk = (x: unknown) => {
    if (x == null) return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x === 'string') {
      // One big string: split into sentences-per-line if it has newlines.
      for (const part of x.split(/\r?\n|<br\s*\/?>|<\/p>/i)) {
        const t = cleanText(part).replace(/^\d+[.)]\s*/, '');
        if (t) lines.push(t);
      }
      return;
    }
    if (typeof x === 'object') {
      const o = x as Json;
      if (asArray(o['@type']).includes('HowToSection')) {
        return walk(o.itemListElement);
      }
      if (o.itemListElement) return walk(o.itemListElement);
      const t = cleanText(String(o.text ?? o.name ?? ''));
      if (t) lines.push(t);
    }
  };
  walk(v);
  return lines.length ? lines.join('\n') : null;
}

/**
 * schema.org has no field for recipe notes, so this reads the notes box
 * of the common WordPress recipe plugins (WP Recipe Maker, Tasty Recipes,
 * Create by Mediavine) from the page HTML. Returns plain text, one line
 * per paragraph or list item, or null.
 */
export function extractNotes(html: string): string | null {
  const m = html.match(
    /<(div|section)\b[^>]*class\s*=\s*["'][^"']*\b(wprm-recipe-notes(?!-)|tasty-recipes-notes(?!-)|mv-create-notes(?!-))[^"']*["'][^>]*>/i,
  );
  if (!m || m.index == null) return null;
  // Walk to the matching closing tag, counting nested tags of the same name.
  const tag = m[1].toLowerCase();
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = m.index + m[0].length;
  let depth = 1;
  let end = html.length;
  for (let t = re.exec(html); t; t = re.exec(html)) {
    depth += t[1] ? -1 : 1;
    if (depth === 0) {
      end = t.index;
      break;
    }
  }
  const inner = html
    .slice(m.index + m[0].length, end)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6][^>]*>\s*notes?\s*:?\s*<\/h[1-6]>/i, '') // the box's own "Notes" heading
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<(br|\/p|\/div|\/h[1-6])\s*\/?>/gi, '\n');
  const text = inner
    .split('\n')
    .map((l) => cleanText(l))
    .filter((l) => l && l !== '•' && !/^notes?:?$/i.test(l))
    .join('\n');
  return text ? text.slice(0, 4000) : null;
}

function nutrition(v: unknown): Record<string, string> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Json)) {
    if (k.startsWith('@') || val == null || typeof val === 'object') continue;
    const key = k.replace(/Content$/, '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
    out[key] = cleanText(String(val));
  }
  return Object.keys(out).length ? out : null;
}

function imageUrl(v: unknown, base: URL): string | null {
  for (const x of asArray(v)) {
    const raw = typeof x === 'string' ? x : x && typeof x === 'object' ? (x as Json).url ?? (x as Json).contentUrl : null;
    if (typeof raw === 'string' && raw) {
      try {
        return new URL(raw, base).toString();
      } catch {
        /* try the next one */
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------
// Ingredient lines → quantity, unit, name, note
// ---------------------------------------------------------------------

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8,
  '⅙': 1 / 6, '⅚': 5 / 6, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
};

const UNITS: Record<string, string> = {
  cup: 'cup', cups: 'cup', c: 'cup',
  tablespoon: 'tbsp', tablespoons: 'tbsp', tbsp: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', T: 'tbsp',
  teaspoon: 'tsp', teaspoons: 'tsp', tsp: 'tsp', t: 'tsp',
  ounce: 'oz', ounces: 'oz', oz: 'oz',
  pound: 'lb', pounds: 'lb', lb: 'lb', lbs: 'lb',
  gram: 'g', grams: 'g', g: 'g', kilogram: 'kg', kilograms: 'kg', kg: 'kg',
  milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', ml: 'ml',
  liter: 'l', liters: 'l', litre: 'l', litres: 'l', l: 'l',
  quart: 'quart', quarts: 'quart', qt: 'quart', pint: 'pint', pints: 'pint', pt: 'pint',
  clove: 'clove', cloves: 'cloves', can: 'can', cans: 'cans', package: 'package', packages: 'packages',
  pkg: 'package', stick: 'stick', sticks: 'sticks', slice: 'slice', slices: 'slices', pinch: 'pinch',
  dash: 'dash', sprig: 'sprig', sprigs: 'sprigs', bunch: 'bunch', handful: 'handful', head: 'head',
  inch: 'inch', inches: 'inch', piece: 'piece', pieces: 'pieces',
};

export type ParsedIngredient = { quantity: number | null; unit: string | null; name: string; note: string | null };

/**
 * schema.org has no ingredient groups, but many sites put a heading line in
 * the list, like "For the sauce:" or "SAUCE". Those become the section for
 * the lines after them.
 */
export function groupIngredients(lines: string[]) {
  const out: (ParsedIngredient & { section: string | null })[] = [];
  let section: string | null = null;
  for (const line of lines) {
    const heading = line.match(/^(?:for\s+(?:the\s+)?)?([^\d½⅓⅔¼¾⅛][^:]{0,40}):$/i);
    const shouty = line.length <= 30 && /^[A-Z][A-Z &/-]+$/.test(line);
    if (heading || shouty) {
      const text = (heading ? heading[1] : line.toLowerCase()).trim();
      section = text.charAt(0).toUpperCase() + text.slice(1);
      continue;
    }
    out.push({ section, ...parseIngredient(line) });
  }
  return out;
}

function readNumber(s: string): { value: number; rest: string } | null {
  s = s.replace(/⁄/g, '/');
  const fr = '[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]';
  let m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)/); // 1 1/2
  if (m) return { value: Number(m[1]) + Number(m[2]) / Number(m[3]), rest: s.slice(m[0].length) };
  m = s.match(/^(\d+)\s*\/\s*(\d+)/); // 1/2
  if (m) return { value: Number(m[1]) / Number(m[2]), rest: s.slice(m[0].length) };
  m = s.match(new RegExp(`^(\\d+(?:\\.\\d+)?)?\\s*(${fr})`)); // 1½, ½
  if (m) return { value: (m[1] ? Number(m[1]) : 0) + UNICODE_FRACTIONS[m[2]], rest: s.slice(m[0].length) };
  m = s.match(/^(\d+(?:\.\d+)?)/); // 2, 1.5
  if (m) return { value: Number(m[1]), rest: s.slice(m[0].length) };
  return null;
}

/** "1 ½ cups flour, sifted" → { quantity: 1.5, unit: "cup", name: "flour", note: "sifted" }. */
export function parseIngredient(line: string): ParsedIngredient {
  const original = line.trim();
  let rest = original;
  let quantity: number | null = null;
  let unit: string | null = null;

  const num = readNumber(rest);
  if (num) {
    // Ranges like "2-3" or "2 to 3" don't fit one number: keep the line as the name.
    if (/^\s*(?:-|–|to\s)\s*\d/.test(num.rest)) return { quantity: null, unit: null, name: original, note: null };
    quantity = Math.round(num.value * 1000) / 1000;
    rest = num.rest.trim();
    const u = rest.match(/^([A-Za-z]+)\.?(?=\s|$|,)/);
    if (u && (UNITS[u[1]] || UNITS[u[1].toLowerCase()])) {
      unit = UNITS[u[1]] ?? UNITS[u[1].toLowerCase()];
      rest = rest.slice(u[0].length).trim();
      rest = rest.replace(/^of\s+/i, '');
    }
  }

  let name = rest;
  let note: string | null = null;
  const comma = rest.indexOf(',');
  if (comma > 0) {
    name = rest.slice(0, comma).trim();
    note = rest.slice(comma + 1).trim() || null;
  }
  if (!name) return { quantity: null, unit: null, name: original, note: null };
  return { quantity, unit, name, note };
}

// ---------------------------------------------------------------------
// Save a remote photo into Storage, as the signed-in user
// ---------------------------------------------------------------------

async function saveImage(req: Request, url: string) {
  // Plain REST calls with the caller's own token, so Storage and table RLS
  // apply exactly as they would in the app. (No supabase-js import keeps
  // the function free of remote dependencies.)
  const base = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const auth = req.headers.get('Authorization') ?? '';
  const headers = { Authorization: auth, apikey: anon };

  const who = await fetch(`${base}/auth/v1/user`, { headers });
  const user = who.ok ? ((await who.json()) as { id?: string }) : null;
  if (!user?.id) throw new UserError('Sign in first.');

  const img = await safeFetch(url, 'image/*', MAX_IMAGE_BYTES);
  const ext = IMAGE_TYPES[img.contentType];
  if (!ext) throw new UserError('That photo isn’t a JPEG, PNG, WebP or GIF.');

  const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
  const up = await fetch(`${base}/storage/v1/object/recipe-images/${path}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': img.contentType },
    body: img.bytes,
  });
  if (!up.ok) throw new Error(`upload failed: ${up.status} ${await up.text()}`);

  // The id is picked here: asking for the new row back would need it to
  // pass the images SELECT policy (can_view_image), which can't see it yet.
  const id = crypto.randomUUID();
  const row = await fetch(`${base}/rest/v1/images`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ id, uploaded_by: user.id, storage_path: path, category: 'cover' }),
  });
  if (!row.ok) {
    await fetch(`${base}/storage/v1/object/recipe-images`, {
      method: 'DELETE',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [path] }),
    });
    throw new Error(`images insert failed: ${row.status} ${await row.text()}`);
  }
  return { image_id: id, storage_path: path };
}
