// feedback-csv: all feedback as CSV, for a live Google Sheet.
//
// In a sheet's A1:  =IMPORTDATA("https://<project>.supabase.co/functions/v1/feedback-csv?key=<key>")
// The key comes from public.feedback_sheet_key(), which only the admin can
// call (the Feedback inbox shows it). Replacing the key turns old links off.
// Text only: pictures are not included.
//
// Deploy with JWT verification off (Google can't send a login):
//   supabase functions deploy feedback-csv --no-verify-jwt

const KIND: Record<string, string> = { bug: 'Bug or problem', feature: 'Existing feature', idea: 'Feature idea' };

function cell(v: unknown): string {
  let s = v == null ? '' : String(v);
  // Stop a message like "=HYPERLINK(...)" from running as a formula in the sheet.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function deviceLabel(ua: string | null): string {
  if (!ua) return '';
  if (/^(ios|android) app$/.test(ua)) return ua.startsWith('ios') ? 'iPhone app' : 'Android app';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  return `${browser} on ${os}`;
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const base = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !service) return new Response('Function is missing its Supabase settings', { status: 500 });
  const headers = { apikey: service, Authorization: `Bearer ${service}` };

  const given = new URL(req.url).searchParams.get('key') ?? '';
  const keyRes = await fetch(`${base}/rest/v1/admin_secrets?name=eq.feedback_sheet_key&select=value`, { headers });
  const stored = keyRes.ok ? ((await keyRes.json()) as { value: string }[])[0]?.value : undefined;
  if (!stored || !given || !same(given, stored)) return new Response('Not allowed', { status: 403 });

  const rows = await fetch(
    `${base}/rest/v1/feedback?select=created_at,kind,message,page,user_agent,done_at,picture_path,profiles(display_name,username)&order=created_at.desc&limit=5000`,
    { headers },
  );
  if (!rows.ok) return new Response(`Couldn't load feedback: ${rows.status}`, { status: 500 });
  const data = (await rows.json()) as {
    created_at: string;
    kind: string;
    message: string;
    page: string | null;
    user_agent: string | null;
    done_at: string | null;
    picture_path: string | null;
    profiles: { display_name: string | null; username: string | null } | null;
  }[];

  const lines = [['Date (UTC)', 'Type', 'Message', 'Name', 'Username', 'Page', 'Device', 'Has picture', 'Done'].join(',')];
  for (const r of data) {
    lines.push(
      [
        r.created_at.replace('T', ' ').slice(0, 16),
        KIND[r.kind] ?? r.kind,
        r.message,
        r.profiles?.display_name ?? '',
        r.profiles?.username ? `@${r.profiles.username}` : '',
        r.page ?? '',
        deviceLabel(r.user_agent),
        r.picture_path ? 'Yes' : 'No',
        r.done_at ? 'Yes' : 'No',
      ]
        .map(cell)
        .join(','),
    );
  }
  return new Response(lines.join('\r\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' },
  });
});
