# StackNord content reshape → material-handling equipment company (Rotoriko-style) + admin simplification

Date: 2026-07-14 · Status: approved (content) / pending-one-confirm (admin UI)

## Locked decisions (Mehul)
- NO invented facts: copy carries no founding year / counts; counters keep editable placeholders.
- FULL product range (~10 categories, Rotoriko-like catalog), photos mapped by vision classification.
- ORIGINAL copy in Rotoriko's tone/structure — zero copied sentences (competitor + copyright).
- Adapt ALL theme sections (Projects→product showcase, Blog→3 original articles, Testimonials/FAQ→industry content, Team/Branches kept for client editing).
- Keep name "StackNord". Structure/layout/nav/pages UNCHANGED — content + images only, via the CMS's own D1 content/collections (templates untouched).

## Workstream 1 — content reshape (approved, in progress)
1. Photo pipeline: 30 client photos (192MB, `Assets/STACKNORD/ALL PRODUCT/...`) → ffmpeg thumbnails → vision classify per product → best-shot per slot → web-ready (webp/jpg ≤ ~250KB) → R2 upload → image keys.
2. Tone scout: rotoriko.com pages (home/products/industries/why/blog) → tone + structure notes (NOT text to copy).
3. Copywriting (subagents, per page group): hero ×3, about/company, advantages, industries, products (10 cats: card blurb + detail page), projects/showcase, FAQ, testimonials, 3 original blog articles, contact/topbar/footer. All keyed to EXISTING content keys / collection rows.
4. Apply: SQL → remote D1 (content + collection_items + blog_posts + images).
5. Verify: audit-editability + scan-tag-leaks (0 leaks), browser walk of every page incl. mobile, edit-mode still works.

Product catalog (categories): Manual Pallet Truck · Manual Stacker · Self-Loading Stacker · Semi-Automatic Electric Stacker · Walkie Full-Electric Stacker · Stand-On Full-Electric Stacker · Hydraulic Drum Lifter · Scissor Lifter · Full-Electric Hand Pallet Truck · Semi-Electric Hand Pallet Truck. (Trim to what photos support; no fake product photos.)

## Workstream 2 — form email removal (approved: "please remove that")
- Remove Resend send-on-form-submit (leads/quote/subscribe). Leads STILL stored in D1 → admin inbox (no data loss).
- Keep code re-addable: email call sites commented/flag-gated (`EMAIL_ENABLED`-style), Resend module kept, doc comment explains re-enable steps. Client needs NO Resend account.
- Password-reset email: flag off too (admin changes pw while logged in; document recovery = Mehul resets hash via wrangler).

## Workstream 3 — admin panel redesign (ASK MEHUL ONCE before implementing)
Goals: professional (not AI-generated feel), proper SVG icons (no emoji), non-technical-client-first.
- Primary nav (client-facing): Dashboard (recent leads + "Edit your website" CTA card), Leads, Blog, Media, Change password.
- Advanced (collapsed section): Content keys editor, Collections CRUD, Pages show/hide, Comments, Subscribers, Settings.
- Toggle switches (proper UI toggles) for show/hide pages + boolean settings.
- Visual: clean SaaS style (Shopify/WordPress-calibre), consistent spacing/typography, inline SVG icon set (lucide-style, self-contained, no CDN), light professional theme.

## Non-goals
- No new routes/features, no template restructuring, no paid services, no renaming.
