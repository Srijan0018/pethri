# Pethri.com

Karavali hyperlocal news and community application built with Next.js App Router, TypeScript, and Supabase.

## Local development

1. Use Node.js 22.6 or newer and install dependencies with `npm ci`.
2. Copy `env.example` to `.env.local` and set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Run `npm run dev`.

Supabase configuration is required for authentication and newsroom data. Demo mode must remain disabled in this repository.

## Checks

- `npm run test` runs the dependency-free unit tests with Node's test runner.
- `npx tsc --noEmit` checks TypeScript.
- `npm run lint` runs ESLint.
- `npm run build` creates the production build.

## Supabase

Review and apply migrations in `supabase/migrations` in order using the intended Supabase project. Back up the database before applying production migrations. Do not run `supabase/seed.sql` against production.

### One-time local real-news import

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`.
For an authorized local run only, also set `SUPABASE_SECRET_KEY` in `.env.local`.
Keep the secret out of Vercel environment variables and every `NEXT_PUBLIC_*` variable.

Run:

```bash
npm run seed:real
```

The script inspects the existing schema, inserts only `REAL` source-attributed articles,
forces imported records to `draft`, skips duplicate or human-reviewed records, and verifies
with the normal publishable-key client that no draft record is exposed publicly.
`REAL` classification and a source URL do not constitute editorial verification; imported
articles remain unpublished until an editor or admin verifies a direct article permalink
and supporting evidence in Studio.

### Editorial verification and publishing

Apply `supabase/migrations/20261128_editorial_research_attribution.sql` first if it has not
already been applied, then apply `supabase/migrations/20261129_two_stage_editorial_workflow.sql`.
Apply and verify them in a non-production project before scheduling production changes.
Do not deploy the application workflow until the required migrations are applied. New articles
start as drafts or pending review and require explicit source verification by an active editor
or admin. Verification records the direct source URL, evidence note, actor, and timestamp
without changing the moderation status. Publishing is a separate action and is blocked if the
source is missing, unverified, stale relative to edited article content, or classified as
`UNVERIFIED`. An additive restrictive SELECT policy also keeps `UNVERIFIED`, `SAMPLE`, and
URL-verification-pending articles out of public reads without changing their stored records
or moderation statuses.
Editorial verification, publishing, rejection, unpublishing, and archiving are written to
the append-only `moderation_logs` table and are visible in Studio's Audit tab.

The browser uses only the Supabase URL and publishable/anon key. Never put a service-role key or private credentials in `NEXT_PUBLIC_*` variables or client code. Private news-tip and civic-report evidence is intended to remain in the private storage bucket and should be tested against the deployed RLS and Storage policies before launch.

## Launch status

The repository does not establish that production hosting, domain/DNS, HTTPS, environment variables, Supabase migrations, backups, alerts, or monitoring are configured. These require verification in the actual deployment and Supabase projects; a successful local build is not a production launch sign-off. Policy pages also require reviewed and approved content before publication.
