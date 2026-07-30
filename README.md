# StackNord

A custom CMS built around the StackNord logistics theme. The original theme's HTML/CSS/JS is reused as-is; a Cloudflare Worker serves pages at clean URLs and injects editable content from a Cloudflare D1 database, so the whole site is editable without touching code.

**Live:** https://stacknord.stacknord.workers.dev
**Admin:** https://stacknord.stacknord.workers.dev/admin

For a plain-language explanation of the whole project, see [docs/PROJECT-OVERVIEW.md](docs/PROJECT-OVERVIEW.md). For the client-facing "how to use it" guide, see [docs/CLIENT-GUIDE.md](docs/CLIENT-GUIDE.md).

## Develop

```
npm install
npm run import-theme      # first time / after theme changes: pulls the theme from ../new
npm run db:migrate:local
npm run dev                # http://localhost:8787
npm test
```

## Deploy

```
npm run db:migrate:remote
npm run deploy
```

`main` also auto-deploys via Cloudflare Workers Builds — pushing to `main` on GitHub triggers a build + deploy automatically (Cloudflare dashboard → Workers → stacknord → Settings → Builds).

## Configuration

Set in `wrangler.jsonc` under `"vars"` (redeploy after changing):

| Var | Purpose |
|---|---|
| `ADMIN_USERNAME` | Admin login username |
| `LEAD_EMAIL` | Where contact/quote form notifications are emailed |

Set as Wrangler **secrets** (never committed, `wrangler secret put <NAME>`):

| Secret | Purpose |
|---|---|
| `ADMIN_PASSWORD_HASH` | Bootstrap admin password hash (overridden once a password is set via the admin's Settings page, which stores the hash in the database instead) |
| `SESSION_SECRET` | Signs the admin login session cookie |
| `RESEND_API_KEY` | Sends lead-notification emails via Resend |

`.dev.vars.example` documents the local-dev equivalents (copy to `.dev.vars`, which is git-ignored).

## Stack

Cloudflare Workers + Hono (routing) + D1 (database) + R2 (image storage) + TypeScript. Static assets (CSS/JS/images) are served directly from `public/assets` — free and unlimited, never touching the Worker. Tested with Vitest + `@cloudflare/vitest-pool-workers` (161 tests).

Full design spec: `docs/superpowers/specs/2026-07-11-stacknord-cms-design.md`
Phase-by-phase implementation plans: `docs/superpowers/plans/`
QA test sheet: `docs/qa/`

## What's built

- **Every page** renders from the database with the original theme as a fallback (nothing is ever blank).
- **Inline editing** — logged-in admin can click any text/image directly on the live site and save.
- **Admin panel** — Content, Collections (services/team/projects/testimonials/sponsors/FAQs/branches), Blog (with comment moderation), Pages (show/hide), Media (uploads to R2), Leads inbox, Settings (in-app password change).
- **Forms** — contact, quote, newsletter, and blog comments save to the database first, then email a notification.
- **Page visibility** — any page except the homepage can be hidden (404 + removed from the nav) without deleting anything.
- Mobile-friendly across the public site and the admin panel.

## Phases (build history)

1. Foundation — theme on Cloudflare Workers, database schema
2. Content-injection engine
3. Dynamic routes + collections (blog, services, projects, team)
4. Forms + email
5. Admin panel + inline editing + page visibility

All shipped and live. Remaining: pointing the client's own domain (currently at GoDaddy) to Cloudflare, and rotating any secrets that were shared during development.
