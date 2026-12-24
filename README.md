# Kotoba

Kotoba is a five-letter daily word game. Everyone gets the same UTC puzzle, with six guesses to solve it. Optional sign-in keeps a player's results and archive progress in sync.

## Features

- Shared daily puzzles with a separate pool of accepted guesses
- A 30-day archive for replaying earlier puzzles
- Daily, archive, and all-time notebook statistics
- Optional Google or email magic-link sign-in to sync progress
- Light and dark themes, sound controls, and a hideable on-screen keyboard
- Server-side answer selection and validation; the answer pool is not sent to the browser

## Run locally

Requirements: Node.js and pnpm.

```sh
pnpm install
cp .env.example .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The `.env.example` contains the browser-safe Supabase URL and publishable key for Kotoba. The normal browser app does not need a service-role key. Keep `.env.local` private; it is ignored by Git.

## Supabase

The browser calls the `daily-wordle` Edge Function. That function checks guesses and reads the answer pool using server-side Supabase access. Schema changes live in `supabase/migrations/`.

To connect a Supabase project with the CLI:

```sh
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --dry-run
npx supabase db push
npx supabase functions deploy daily-wordle
```

Review the dry run and confirm the linked project before applying migrations. Supabase supplies the Edge Function's server credentials. Set `DAILY_PUZZLE_EPOCH` as a function secret only if you need to choose a different cycle start; keep it stable after launch.

### Google sign-in

1. Create a **Web application** OAuth client in Google Cloud.
2. Set its authorized redirect URI to `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. In Supabase, enable Google under **Authentication → Providers** and enter the Google client ID and secret there. Do not expose the secret in browser code or a `NEXT_PUBLIC_` variable.
4. In **Authentication → URL Configuration**, allow the app callback URL for each environment, such as `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback`.

Kotoba handles the app callback at `/auth/callback` and exchanges the returned code for a Supabase session.

## Word data

Downloaded source snapshots and generated word files are excluded from Git. The attribution notes and dataset manifest remain in [`data/wordlists/`](data/wordlists/). To rebuild local files, run:

```sh
python3 scripts/build_wordlists.py --refresh
```

To seed a Supabase project after reviewing the source terms, set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in your local environment and run:

```sh
pnpm supabase:seed
```

The seeding script needs a service-role key; use it only in a trusted local environment and never commit it. The Kaggle dictionary lists its license as unknown, and the Wordle reference list has no SPDX license. Review the notes in [`data/wordlists/SOURCES.md`](data/wordlists/SOURCES.md) before using or redistributing those datasets.

## Stack

- Next.js App Router and TypeScript
- Supabase Postgres and Edge Functions
- Tailwind CSS v4 and shadcn/ui on Base UI
- Framer Motion and Zustand
