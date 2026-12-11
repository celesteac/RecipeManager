# Happy Recipes

CS 452 (Database Modeling Concepts) final project: a recipe sharing app.

# Project Final Report

### Project Summary

Happy Recipes is a recipe management and sharing system that makes uploading, organizing, searching, and sharing your recipes a smoother experience than ever before (no more slow google docs books full of links!). It is developed for web and Android in React Native and Expo with Supabase for the backend. The app is going out to beta users soon and will eventually be available on Google Play.

Visit the website at https://happyrecipes.click

### Diagrams

#### System architecture

Happy Recipes has no custom backend server. The web app is a static Expo (React Native Web) build served by Vercel's CDN, and the browser talks directly to Supabase. All business rules and permissions live in Postgres (constraints, triggers, RLS policies and SQL functions), so the database is the backend.

```mermaid
flowchart LR
    user(["User<br/>browser or phone"])

    subgraph vercel["Vercel (global CDN)"]
        spa["Static web build<br/>Expo Router + React Native Web<br/>happyrecipes.click"]
    end

    subgraph supabase["Supabase project (us-east-1)"]
        direction TB
        auth["Supabase Auth<br/>email + password, JWTs"]
        rest["PostgREST<br/>auto-generated REST + RPC API"]
        storage["Storage<br/>private buckets:<br/>recipe-images, feedback-images"]
        subgraph fns["Edge Functions (Deno)"]
            imp["import-recipe<br/>reads schema.org JSON-LD"]
            purge["purge-images<br/>empties delete queue"]
        end
        subgraph pg["Postgres 17"]
            tables[("16 tables<br/>RLS on every table")]
            logic["SQL functions + triggers<br/>save_recipe, clone_recipe,<br/>search_recipes, friends RPCs"]
        end
    end

    sites[("Recipe websites")]

    user -->|"HTTPS: load app"| spa
    spa -->|"sign up / sign in<br/>refresh token"| auth
    spa -->|"queries + RPC calls<br/>with user JWT"| rest
    spa -->|"upload photos,<br/>1-hour signed URLs"| storage
    spa -->|"paste a link"| imp
    imp -->|"fetch page / photo"| sites
    imp -->|"save photo as the user"| storage
    rest --> logic --> tables
    auth -. "trigger creates profile" .-> tables
    storage -. "storage policies<br/>check auth.uid()" .-> tables
    purge -->|"service role"| rest
    purge -->|"delete files"| storage
```

#### Entity relationship diagram

Generated from the migrations in `supabase/migrations/`. `AUTH_USERS` is Supabase's built-in `auth.users` table. `notes` and `user_ai_settings` are in the schema for planned features but the app does not use them yet.

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "has (trigger)"
    AUTH_USERS ||--o{ FEEDBACK : sends

    PROFILES ||--o{ RECIPES : owns
    PROFILES ||--o{ FRIENDSHIPS : "requests"
    PROFILES ||--o{ FRIENDSHIPS : "receives"
    PROFILES ||--o{ RECIPE_METADATA : "saves to library"
    PROFILES ||--o{ RECIPE_SHARES : "is shared"
    PROFILES ||--o{ TAGS : "creates (null = built-in)"
    PROFILES ||--o{ RECIPE_BOOKS : owns
    PROFILES |o--o{ IMAGES : uploads
    IMAGES |o--o{ PROFILES : "is avatar of"
    PROFILES ||--o{ NOTES : "writes (planned)"
    PROFILES ||--o| USER_AI_SETTINGS : "has (planned)"

    RECIPES |o--o{ RECIPES : "cloned from"
    RECIPES ||--o{ RECIPE_INGREDIENTS : lists
    RECIPES ||--o{ RECIPE_IMAGES : has
    IMAGES ||--o{ RECIPE_IMAGES : "used as"
    RECIPES ||--o{ RECIPE_SHARES : "shared via"
    RECIPES ||--o{ RECIPE_METADATA : "saved as"
    RECIPE_METADATA ||--o{ RECIPE_TAGS : "tagged with"
    TAGS ||--o{ RECIPE_TAGS : labels
    RECIPE_BOOKS ||--o{ RECIPE_BOOK_RECIPES : contains
    RECIPES ||--o{ RECIPE_BOOK_RECIPES : "is in"
    IMAGES |o--o{ RECIPE_BOOKS : "is cover of"

    PROFILES {
        uuid id PK, FK "= auth.users.id"
        text username UK "3-30 chars a-z 0-9 _"
        text display_name
        uuid avatar_image_id FK
        text bio
        text default_visibility "private | friends | public"
        text default_book_visibility "private | friends | public"
        timestamptz created_at
    }
    FRIENDSHIPS {
        uuid requester_id PK, FK
        uuid addressee_id PK, FK
        text status "pending | accepted"
        timestamptz created_at
        timestamptz responded_at
    }
    RECIPES {
        uuid id PK
        uuid owner_id FK
        uuid cloned_from_id FK "nullable, set null"
        text title
        text description
        text visibility "private | friends | public"
        text source_url
        int prep_minutes
        int cook_minutes
        int total_minutes
        text servings
        text materials
        text instructions "markdown"
        text notes
        jsonb nutrition
        timestamptz created_at
        timestamptz updated_at
    }
    RECIPE_INGREDIENTS {
        uuid id PK
        uuid recipe_id FK
        int position
        text section
        numeric quantity
        text unit
        text name
        text note
    }
    IMAGES {
        uuid id PK
        uuid uploaded_by FK "nullable"
        text storage_path UK
        boolean is_default
        text category "avatar | cover | icon"
        text alt_text
        timestamptz created_at
    }
    RECIPE_IMAGES {
        uuid recipe_id PK, FK
        uuid image_id PK, FK
        text role "cover | source | gallery"
        int position
    }
    RECIPE_SHARES {
        uuid recipe_id PK, FK
        uuid shared_with PK, FK
        timestamptz created_at
    }
    RECIPE_METADATA {
        uuid user_id PK, FK
        uuid recipe_id PK, FK
        boolean is_favorite
        boolean made_it
        text from_kitchen_of "may hold @[profile id]"
        timestamptz saved_at
    }
    TAGS {
        uuid id PK
        uuid owner_id FK "null = built-in tag"
        text name "unique per owner"
    }
    RECIPE_TAGS {
        uuid user_id PK, FK
        uuid recipe_id PK, FK
        uuid tag_id PK, FK
    }
    RECIPE_BOOKS {
        uuid id PK
        uuid owner_id FK
        uuid cover_image_id FK
        text name
        text description
        text kind "collection | smart"
        jsonb filter "only for smart books"
        boolean cover_from_first_recipe
        text visibility "private | friends | public"
        int position
        timestamptz created_at
    }
    RECIPE_BOOK_RECIPES {
        uuid book_id PK, FK
        uuid recipe_id PK, FK
        int position
        timestamptz added_at
    }
    FEEDBACK {
        uuid id PK
        uuid user_id FK
        text kind "bug | feature | idea"
        text message
        text page
        text picture_path
        text user_agent
        timestamptz created_at
    }
    IMAGES_TO_DELETE {
        text storage_path PK
        timestamptz queued_at
    }
    NOTES {
        uuid id PK
        uuid owner_id FK
        text title
        text body
        int position
    }
    USER_AI_SETTINGS {
        uuid user_id PK, FK
        text provider
        text model
        uuid api_key_secret_id
    }
```

Design notes on the schema:

- **Recipe vs. per-user data.** `recipes` holds the content (one owner). `recipe_metadata` holds what belongs to one person's library: favorite, "I made it", "from the kitchen of" credit. Tags hang off `recipe_metadata` through a composite foreign key `(user_id, recipe_id)`, so tags are always personal.
- **Images are shared rows, not copies.** When you copy a friend's recipe, the copy points at the same `images` row, so no file is duplicated. An image file is only deleted when nothing references it anymore (see the image lifecycle diagram).
- **Smart books vs. collections.** A `CHECK` makes sure `filter` is set if and only if `kind = 'smart'`, and a trigger blocks adding recipes by hand to a smart book. Smart book contents are computed from the filter every time, never stored.
- **Mentions survive renames.** Text fields store `@[<profile id>]` instead of a username, and the app shows the person's current name.

### Demo

Watch a 3 min demo of my app here https://youtu.be/MH45DgkioOo


### Key Learnings

I enjoyed this project because I never thought I could turn my own idea into an app this easily. I learned a few things
- Choosing the right services makes all the difference. Supabase, not just a database but a whole backend as a service, combined with Vercel for automatic web deployments, was a game changer for ease of development
- There are a lot of features and little that go into making a production ready app. As I planned features and refined pieces of my app I was amazed at all of the small things that go into making an app user friendly that are easy to overlook at first
- I learned how to create a public link for a web deployment with AWS
- Know when a feature needs AI and when it doesn't. I was planning to use AI to scrape recipe data, but it turns out that recipe websites use a certain recipe data format that makes importing easy

### AI integration and building

A key aspect of my 'perfect' recipe management system will utilize AI for importing and modifying recipes, but it is not yet integrated. In order to keep my service free, I will have instructions for users to generate and bring their own free, lightweight api key. AI will help transcribe recipes from pictures and text descriptions and will also be available to help users search their recipes and answer recipe-related questions.

I used AI to code almost the whole app, which was a strange experience seeing me ideas come to life but realize that I was everything except a developer: product owner, quality control, tester, UI designer, and architect, but not developer. I was amazed at how simple making a production quality app was with AI and supabase and a little bit of external guidance.

### Why this project

I have been on the quest for the perfect recipe management system for a few years, and a recipe sharing platform was the first CS personal project I ever built, which I did three years ago in CS 260 Web Programming. Now, with more knowledge, an AI coding assistant, and a few powerful services, I have been amazed how I can make this idea become a fully fledged app with minimal friction. I developed towards a live app from the beginning and I will continue developing until it is an intuitive, working browser and phone app with a userbase and will maintain it afterwards. I have several friends who are excited to be beta users and I've never been so excited to see a project through to the end.

### Technical explanation

Authentication. Supabase Auth handles email + password sign-up with email confirmation and issues short-lived JWTs that the app refreshes automatically. A trigger creates each user's profiles row at sign-up. The app only holds the public anon key, so security is enforced in the database: Row Level Security is on all 16 tables, and every policy checks auth.uid() from the JWT (for example, can_view_recipe() allows the owner, public recipes, accepted friends, or direct shares). Storage buckets are private, uploads are limited to your own folder, and photos are read through signed URLs that expire after 1 hour.

Concurrency. Multi-step writes (saving or copying a recipe, creating a book, friend requests) are single SQL functions, so each runs as one transaction and rolls back completely on failure. Races are settled by constraints: unique usernames, one friendship per pair of people, one cover per recipe, plus ON CONFLICT DO NOTHING so double-clicks are harmless. Image cleanup uses a deferred trigger that runs at commit, so swapping a cover never deletes a photo that's still in use. Editing the same recipe in two tabs is last-write-wins.

Performance. Search, filters and smart books run in SQL instead of in the app, so only matching rows are sent. Trigram GIN indexes make "contains" searches on titles and ingredients use an index, and composite indexes return lists already in display order. Pages load recipes, covers and tags in one request, and the front end is a static build served from Vercel's CDN.

Scaling. The front end and Supabase's API services are stateless and scale out automatically. The database is one Postgres primary that can scale up (bigger compute) or add read replicas, which suits this read-heavy app. The next bottleneck would be loading a whole library at once, which pagination would fix.

Failover. Vercel serves every deploy from its global edge network and can roll back instantly. The database is a single primary in us-east-1 on Supabase's Free plan, which has no replicas or automatic backups. Recovery relies on the full schema being versioned as migrations in git (supabase db push rebuilds it) and on exporting data with supabase db dump. A production version would add the Pro plan's daily backups, point-in-time recovery, and a replica in a second region.

### Project docs

- [Project Initial Design](PROJECT_INITIAL_DESIGN.md)
- [Time Log](TIME_LOG.md)
- [Planned Features](Features.md)