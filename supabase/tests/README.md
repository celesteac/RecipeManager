# Tests

All tests run against a **local** Supabase stack in Docker, never the hosted
project, so they can create, edit and delete freely.

```bash
npx supabase start                      # local Postgres, auth, storage, edge runtime
npm run test:db                         # pgTAP: save_recipe, rollback, RLS, cascades
npx supabase functions serve --env-file supabase/tests/integration/functions.env &
npm run test:api                        # supabase-js: storage policies, permissions, URL import
# browser test: build the web app against the local stack, then drive it with Playwright
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
EXPO_PUBLIC_SUPABASE_ANON_KEY=$(npx supabase status -o json | node -pe "JSON.parse(require('fs').readFileSync(0)).ANON_KEY") \
  npx expo export --platform web --output-dir /tmp/weblocal
npm run test:ui -- /tmp/weblocal
node supabase/tests/integration/covers-drag.e2e.mjs /tmp/weblocal
node supabase/tests/integration/friends.e2e.mjs /tmp/weblocal   # friends page and profiles
node supabase/tests/integration/books.e2e.mjs /tmp/weblocal     # smart and collection books, book sharing setting
# @mentions, chips and usernames: no stack needed, Supabase calls are answered with canned data
EXPO_PUBLIC_SUPABASE_URL=https://fake.supabase.co EXPO_PUBLIC_SUPABASE_ANON_KEY=anon npx expo export --platform web --output-dir /tmp/webmock
node supabase/tests/integration/mentions.mock.e2e.mjs /tmp/webmock
```

- `database/recipes_test.sql`: pgTAP tests, each run inside a rolled-back transaction.
- `database/friends_sharing_test.sql`: friend search and requests, copying a friend's recipe,
  shared cover photos and image cleanup.
- `database/books_filters_test.sql`: `search_recipes` with every filter rule, bad filters,
  smart and collection books (`my_book_recipes`), and who can see a book on a profile.
- `integration/recipes.integration.mjs`: API-level test with three throwaway users
  (two friends and a stranger) and a fixture recipe site for the import function.
- `integration/ui.e2e.mjs`: adds, edits and deletes a recipe in the real web build.
- `integration/covers-drag.e2e.mjs`: cover photos on cards and table rows, and dragging
  ingredients into a new order (mouse on desktop, touch on a phone).
- `integration/friends.e2e.mjs`: requests, search, a friend's and a stranger's profile, copying,
  and removing a friend, with five throwaway users.
- `integration/books.e2e.mjs`: book counts and pages from the database, "I made it" moving a
  recipe out of a smart book, and the default book sharing setting.
- `integration/functions.env` lets the import function read the fixture site on the
  Docker host. It is only for local tests; never set it on the hosted project.
