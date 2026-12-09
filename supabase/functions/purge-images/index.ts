// purge-images: delete photo files that no recipe, avatar or book uses.
//
// The database does the bookkeeping: when the last thing pointing at an
// image goes away, a trigger deletes its images row and queues the file in
// public.images_to_delete. Files have to be deleted through the Storage
// API (deleting storage.objects rows in SQL leaves the file behind), so
// this function empties that queue.
//
// It also sweeps photos that were uploaded but never attached to anything
// for a day (someone picked a cover, then cancelled the form).
//
// Safe for anyone to call: it only deletes what the database queued.
// Run it on a schedule (Supabase Dashboard > Integrations > Cron, every
// hour) or call it by hand with:  supabase functions invoke purge-images

const BUCKET = 'recipe-images';
const BATCH = 500;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const base = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !key) return json({ error: 'Function is missing its Supabase settings' }, 500);
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

  try {
    // 1. Queue uploads that were never used.
    const sweep = await fetch(`${base}/rest/v1/rpc/queue_unused_images`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    if (!sweep.ok) throw new Error(`queue_unused_images: ${sweep.status} ${await sweep.text()}`);
    const swept = (await sweep.json()) as number;

    // 2. Delete queued files in batches.
    let deleted = 0;
    for (;;) {
      const res = await fetch(
        `${base}/rest/v1/images_to_delete?select=storage_path&order=queued_at&limit=${BATCH}`,
        { headers },
      );
      if (!res.ok) throw new Error(`read queue: ${res.status} ${await res.text()}`);
      const paths = ((await res.json()) as { storage_path: string }[]).map((r) => r.storage_path);
      if (!paths.length) break;

      // Storage ignores paths that don't exist, so a retry is harmless.
      const rm = await fetch(`${base}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ prefixes: paths }),
      });
      if (!rm.ok) throw new Error(`storage delete: ${rm.status} ${await rm.text()}`);

      const list = paths.map((p) => `"${p.replaceAll('"', '\\"')}"`).join(',');
      const done = await fetch(`${base}/rest/v1/images_to_delete?storage_path=in.(${encodeURIComponent(list)})`, {
        method: 'DELETE',
        headers,
      });
      if (!done.ok) throw new Error(`clear queue: ${done.status} ${await done.text()}`);
      deleted += paths.length;
      if (paths.length < BATCH) break;
    }

    return json({ swept, deleted });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
