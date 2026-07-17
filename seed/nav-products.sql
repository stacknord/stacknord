-- Client requirement: the word "project" must not appear anywhere
-- user-visible on the site (StackNord sells material-handling equipment,
-- not "projects"). Templates already renamed nav/hrefs Projects -> Products.
-- This migrates the two DB-driven home-page strings that still carry the
-- word, plus the page-visibility row key if the old-named page was ever
-- hidden by an admin.
--
-- REPLACE() (not a literal value overwrite) because local and remote
-- content.home.projects.eyebrow have drifted slightly (remote is missing a
-- data-cms-img attribute local has) -- REPLACE only touches the word itself
-- and is safe/idempotent to re-run in either environment.

UPDATE content
SET value = REPLACE(value, 'Discover Our Projects!', 'Discover Our Products!')
WHERE key = 'home.projects.eyebrow';

UPDATE content
SET value = REPLACE(value, 'View All Projects', 'View All Products')
WHERE key = 'home.projects.viewAllLabel';

-- No-op today on both local and remote (row doesn't exist yet) -- kept so a
-- future "hide the products page" admin action keys off the new slug.
UPDATE content
SET key = 'page.products.hidden'
WHERE key = 'page.projects.hidden';
