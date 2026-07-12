# StackNord — Project Overview

A plain-language explanation of what was built, the technology used, and how it all fits together. Written so it can be explained to a client without a technical background.

---

## 1. What this project is

Mitul had a ready-made website design (a logistics/transport company theme called "StackNord") — static HTML, CSS, and JavaScript files. It looked great, but changing anything meant editing raw code.

**The goal:** turn that static design into a website the client can edit himself — text, images, blog posts, service lists, enquiries — without ever touching code, while keeping the exact same look and feel.

This is a **custom CMS (Content Management System) built around an existing design**, not a generic off-the-shelf site builder.

---

## 2. Technology used, and why

| Piece | What it is | Why it was chosen |
|---|---|---|
| **Cloudflare Workers** | Where the website runs | No servers to rent or manage; runs on Cloudflare's global network (fast everywhere); free at normal traffic |
| **Hono** | Decides which URL shows which page | Lightweight, built for this kind of platform |
| **TypeScript** | The programming language used | Catches mistakes before they go live |
| **Cloudflare D1** | The database — stores all text, blog posts, enquiries | Built into Cloudflare, fast, generous free tier |
| **Cloudflare R2** | Image and file storage | Free storage, no bandwidth charges |
| **Resend** | Sends email notifications | Reliable, simple, free tier covers this site's volume |
| **Vitest** | Automated testing | Proves every feature works before it goes live |
| **Wrangler** | Cloudflare's deployment tool | Used to deploy the site and manage the database |

**In one line:** everything runs on Cloudflare's global network — fast, secure, and free to host at normal traffic.

---

## 3. Is there a "backend"?

Yes. The backend is the Cloudflare Worker itself — there's no separate server to manage. When someone visits the site, Cloudflare runs the project's code on-demand, close to wherever the visitor is, and that code talks to the database, checks logins, builds pages, and handles form submissions.

---

## 4. How a page is built

1. A visitor requests a page (e.g. the homepage).
2. If it's a file (image, style sheet, script) — Cloudflare serves it directly and instantly, for free.
3. If it's a page — the site fetches the matching content from the database.
4. The original page design is filled in with that content, wherever a spot has been marked as editable. If nothing has been customized yet, the original professional design shows through — nothing is ever left blank or broken.
5. The finished page is sent to the visitor.

The website's design never changes — the system simply fills in the current content every time someone visits.

---

## 5. What's stored in the database

| Stored data | What it holds |
|---|---|
| Site content | Every editable heading, paragraph, and image across all pages |
| Blog posts | Every blog article |
| Collections | Services, team members, projects, testimonials, partners, FAQs, branches |
| Form submissions | Every contact and quote-request enquiry |
| Blog comments | Reader comments (held for approval before showing publicly) |
| Newsletter subscribers | Email sign-ups |
| Admin login | The password, stored in a safely scrambled (non-readable) form |

---

## 6. The admin panel

Logging in gives access to a dashboard with:

- **Content** — every text/image field across the site, organized by page.
- **Collections** — add, edit, or hide services, team members, projects, testimonials, etc.
- **Blog** — write, publish, or hide posts; approve or mark comments as spam.
- **Pages** — show or hide entire pages.
- **Media** — upload and manage images, with a one-click upload button wherever an image is needed.
- **Leads** — every contact/quote submission, so nothing is lost even if a notification email is missed.
- **Settings** — change the admin password securely, right from the browser.

**On security:** the password is never stored as readable text. It goes through a one-way scrambling process (hashing) — even the developers can't see the actual password.

---

## 7. Editing the live website directly

Beyond the admin dashboard, the site supports **inline editing** — clicking directly on the live page to make changes:

1. Log in, then click **"Edit Website."**
2. Turn Edit Mode on — every editable text and image is highlighted.
3. Click text to type over it, or click an image to replace it.
4. Click **Save** — the change is live within seconds.

This is designed for a non-technical user: what you see is what you get, no forms to fill in.

---

## 8. The blog

- Posts are written in the admin (title, cover image, content) and set to **Published** or kept as a **Draft**.
- The blog listing page and each individual post page are generated automatically from the database.
- Reader comments are held for approval before they appear publicly, to prevent spam.

---

## 9. Contact and quote forms

1. A visitor submits the contact or quote form.
2. The submission is validated (proper email format, required fields filled).
3. It is saved to the database first — so it's never lost.
4. An email notification is sent to the configured lead email address.
5. It also appears in the admin's **Leads** inbox.

**Lead-notification email:** currently `chovatiyamehul2003@gmail.com`. This can be changed by the development team (see the README for where this is configured).

---

## 10. Safety — nothing can be permanently broken

- Whole pages can only be **shown or hidden**, never deleted.
- Collection items and blog posts, when "deleted," are archived and can be restored — not permanently erased.

---

## 11. Testing

The project includes **161 automated tests** that verify every feature — page loading, form submissions, admin login, content saving, and more — before any change goes live. Every update is also checked manually in a real browser, including mobile devices.

---

## 12. How updates go live

1. Code changes are saved to a GitHub repository (a versioned history of the project).
2. Cloudflare is connected to that repository, so every update automatically rebuilds and redeploys the live site.
3. The site currently runs on a free Cloudflare address; it will be pointed to the client's own domain once that step is completed.

---

## 13. Cost

At normal business traffic, hosting is **free** on Cloudflare's free tier. See the client proposal document for the detailed cost breakdown and the traffic level at which a paid tier would be needed.
