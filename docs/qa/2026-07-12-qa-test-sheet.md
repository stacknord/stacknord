# StackNord — QA Test Sheet (2026-07-12)

**Target:** https://stacknord.chovatiyamehul2003.workers.dev · Admin `/admin` (admin / mehul@9978193069)
**Method:** curl/DB = scriptable (subagents); UI = browser click/JS (main thread).
**Result key:** ✅ pass · ❌ fail · ⚠️ partial · — not yet run.

---

## A. Public pages load
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| A1 | GET / | 200, text/html, hero content | | |
| A2 | GET /about | 200, "About Us" header | | |
| A3 | GET /company | 200 | | |
| A4 | GET /contact | 200, contact form | | |
| A5 | GET /faq | 200, faq accordion | | |
| A6 | GET /projects | 200, project cards | | |
| A7 | GET /testimonials | 200 | | |
| A8 | GET /blog | 200, blog cards | | |
| A9 | GET /nonexistent | 404 (not 500) | | |
| A10 | all /assets/* referenced on each page load 200 (no 404 scripts/css/img) | no 404s | | |

## B. Navigation & links
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| B1 | nav links on home resolve (Home/Company/About/Projects/Blog/Contact/FAQ/Testimonials) | all 200 | | |
| B2 | footer links resolve | 200 or intentional # | | |
| B3 | no internal link → 404 (crawl each page's hrefs to /* ) | none 404 | | |
| B4 | "Track Your Order" + logo → / | 200 | | |

## C. Mobile menu & responsive (the fixed bug — test EVERY page type)
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| C1 | mobile /: 3-dot opens menu | menu opens | | |
| C2 | mobile /about: 3-dot opens menu | opens (was broken) | | |
| C3 | mobile /contact: 3-dot opens | opens | | |
| C4 | mobile /projects: 3-dot opens | opens | | |
| C5 | mobile /blog: 3-dot opens | opens | | |
| C6 | mobile a detail page (/blog/:slug): 3-dot opens | opens | | |
| C7 | main.js runs on every page (body.viewport-sm set, no console error) | runs | | |
| C8 | no horizontal overflow on mobile | none | | |

## D. Sliders / animations / widgets
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| D1 | home hero slider renders (3 slides, autoplays/swipes) | works | | |
| D2 | projects carousel renders | works | | |
| D3 | testimonials carousel renders | works | | |
| D4 | sponsors marquee renders | works | | |
| D5 | odometer counters animate (numbers, not "00") | animate | | |
| D6 | faq accordion: click item toggles ONLY that item | toggles one | | |
| D7 | search overlay opens/closes (or hidden) | ok | | |

## E. Collections render from DB
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| E1 | services show DB items on / and /about | 3 items | | |
| E2 | projects show DB items on / and /projects | 6 items | | |
| E3 | team show DB items on / /about /company | 4 items | | |
| E4 | testimonials show DB items | 4 | | |
| E5 | sponsors show | 6 | | |
| E6 | faq items show | 4 | | |
| E7 | branches show on /company | 5 | | |
| E8 | blog cards show on / and /blog | 6 | | |
| E9 | delete all of one collection (temp) → theme fallback (no blank) | fallback | | |

## F. Detail routes
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| F1 | /blog/:slug (real slug) loads, shows post title/body | 200 | | |
| F2 | /blog/bad-slug → 404 | 404 | | |
| F3 | /services/:slug loads | 200 | | |
| F4 | /projects/:slug loads | 200 | | |
| F5 | /team/:slug loads | 200 | | |
| F6 | listing card links → correct detail page | resolve | | |
| F7 | draft/archived item slug → 404 | 404 | | |

## G. Public forms
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| G1 | contact form submit (UI) → success msg + DB row | ok | | |
| G2 | quote form submit → success + DB row (form_type quote) | ok | | |
| G3 | newsletter submit → success + subscriber row | ok | | |
| G4 | comment form submit → pending row | ok | | |
| G5 | invalid email → 400 / error msg | rejected | | |
| G6 | missing required → rejected | rejected | | |
| G7 | forms.js loaded on pages w/ forms | loaded | | |

## H. Admin auth
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| H1 | GET /admin logged-out → redirect login | 302 login | | |
| H2 | login wrong pw → 401 / error | rejected | | |
| H3 | login correct → 302 + cookie | ok | | |
| H4 | GET /admin with cookie → dashboard 200 | 200 | | |
| H5 | logout → cookie cleared, /admin redirects | ok | | |
| H6 | tampered cookie → rejected | rejected | | |
| H7 | all /admin/* require auth | guarded | | |

## I. Admin content editor
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| I1 | /admin/content lists fields grouped by page | lists | | |
| I2 | edit a text field + save → DB updated | updated | | |
| I3 | change reflects on public page (≤30s) | reflects | | |
| I4 | image field = URL input works (paste /media url) | ok | | |
| I5 | values w/ quotes/HTML don't break the form | ok | | |

## J. Admin collections / blog / comments
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| J1 | /admin/collections lists 7 collections + counts | lists | | |
| J2 | add a collection item → appears on site | added | | |
| J3 | edit an item → updated | updated | | |
| J4 | delete (archive) item → gone from site, restorable | archived | | |
| J5 | /admin/blog list posts | lists | | |
| J6 | new blog post (publish) → appears /blog + /blog/:slug | appears | | |
| J7 | blog draft → NOT on public | hidden | | |
| J8 | /admin/comments approve → shows on post; spam → hidden | ok | | |

## K. Admin leads / subscribers / settings
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| K1 | /admin/leads lists submissions newest-first | lists | | |
| K2 | mark-read → status read | ok | | |
| K3 | lead w/ `<script>` in message → escaped (no XSS) | escaped | | |
| K4 | /admin/subscribers lists + CSV download | ok | | |
| K5 | /admin/settings shows username + lead email + pw note | ok | | |

## L. Media (R2)
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| L1 | /admin/media loads (guarded) | 200 | | |
| L2 | upload image → stored, appears in grid | ok | | |
| L3 | /media/:key serves image (correct content-type) | ok | | |
| L4 | copy URL from grid → usable in image field | ok | | |
| L5 | /media/bad-key → 404 | 404 | | |

## M. Security / edge
| ID | Test | Expected | Result | Notes |
|---|---|---|---|---|
| M1 | no secrets in page source / JS | none | | |
| M2 | admin routes not reachable without auth (spot POST /admin/content/save no cookie) | rejected | | |
| M3 | SQL-ish input in forms doesn't break (parameterized) | safe | | |
| M4 | 404 page styled (not raw) | ok/acceptable | | |

---

## Summary
- Total: __ · ✅ __ · ❌ __ · ⚠️ __
- Bugs found: (list)
- Fixed: (list)
