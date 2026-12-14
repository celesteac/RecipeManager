# Setup: Expo app + Supabase (cloud) + Vercel

Dev setup: the app runs locally on your computer and talks to the **live cloud
Supabase project**. Vercel hosts the web build. The schema lives in
`supabase/migrations/*.sql` so it is versioned in git.

```
phone / browser ──> Expo app (React Native + web) ──> Supabase (Postgres, Auth, Storage, Edge Functions)
                         │
                         └── web build hosted on Vercel
```

## 1. Run the app locally

```powershell
npm install
copy .env.example .env      # then fill in the two values (see step 2)
npm run web                 # opens the site in your browser
npm start                   # QR code for Expo Go on your Android phone
```

The home screen shows "Supabase: connected" when the URL and key are right.

## 2. Get your Supabase keys

Supabase dashboard > your project > **Connect** (or Project Settings > API):

- `EXPO_PUBLIC_SUPABASE_URL` = Project URL
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` = the **anon** / **publishable** key

Never use the `service_role` / secret key in the app. Anything starting with
`EXPO_PUBLIC_` is bundled into the app and visible to every user. Data is
protected by Row Level Security (RLS) policies instead, so enable RLS on every
table.

## 3. Link the Supabase CLI (for migrations)

```powershell
npx supabase login
npx supabase init            # creates supabase/config.toml (say no to the editor prompts)
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase migration new create_recipes   # writes supabase/migrations/<timestamp>_create_recipes.sql
npx supabase db push --remote   # applies new migrations to the cloud DB
```

Always pass `--remote` (older CLI versions call it `--linked`). Without it,
newer CLI versions target a local Docker database and fail with
`ECONNREFUSED 127.0.0.1:54322`.

The project ref is the `xxxx` in `https://xxxx.supabase.co`. `db push --remote`
does not need Docker. (Commands like `supabase start` and `db diff` do, which is why we
skip them for now.)

If you already made tables in the dashboard, pull them into a migration first:
`npx supabase db pull --remote` (this one needs Docker; otherwise copy the SQL by hand
from the dashboard's table definitions).

## 4. Connect Vercel

1. vercel.com > **Add New > Project** > import `celesteac/RecipeManager`.
2. Framework preset: **Other**. `vercel.json` already sets the build command
   (`npx expo export --platform web`) and output folder (`dist`).
3. **Environment Variables**: add `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` (same values as `.env`) for Production and
   Preview.
4. Deploy. Every push to `main` redeploys; every other branch gets a preview URL.

Skip the "Supabase" integration in the Vercel marketplace: it creates
`NEXT_PUBLIC_*` variables for Next.js, which Expo won't read.

## 5. Tell Supabase about the site URL (before adding login)

Supabase > Authentication > URL Configuration:

- Site URL: `https://happyrecipes.click` (the production domain)
- Redirect URLs: add `https://happyrecipes.click/**`, `http://localhost:8081/**`
  and `https://*.vercel.app/**`

Sign-up confirmation emails link back to whichever of these the person signed
up on. A URL missing from the list falls back to the Site URL.

Supabase's built-in email sender only delivers to your Supabase team members'
addresses and only a few emails an hour. For anyone else to sign up while
**Confirm email** is on, set up custom SMTP (Authentication > Emails > SMTP
Settings), for example with Resend's free tier.

## Where server-side code goes

There is no separate backend server. Anything that needs a secret (OpenRouter
API calls, recipe URL scraping) goes in Supabase Edge Functions
(`npx supabase functions new <name>`, TypeScript), and secrets are set with
`npx supabase secrets set NAME=value`.
